/**
 * Register for a hosted conference, with or without an account
 * (/c/:slug/register, and /p/:reference/register from a paper's page).
 *
 * Same choices as production's guest checkout: currency, category, the
 * accepted paper for presenters, a waiver or discount code, and three ways to
 * pay: Federal Omniware (UPI or card, rupees), Dodo (card, dollars), or a
 * bank transfer confirmed by its UTR. New here: an optional GST invoice.
 *
 * Nothing is charged in this build. The pay step is a simulation on this
 * device; no gateway is called.
 */
import { rememberAnalyticsCheckout } from "@/lib/analytics";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams, useLocation } from "@tanstack/react-router";
import { BadgeCheck, Banknote, Crown, Clock3, CreditCard, Landmark, Lock, ReceiptText, RotateCcw, Smartphone, TicketPercent, TriangleAlert } from "lucide-react";
import type { ComboboxOption } from "@/components/hairline/combobox";
import { PayButton } from "@/components/hairline/pay-button";
import { cue } from "@/app/flow/sound";
import { StepsForm, type FormStep } from "@/components/hairline/steps-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { useDemo } from "@/app/demo";
import { EmailWithCode, InstitutionField, PhoneField, phoneProblem, type PhoneState } from "@/app/public/fields";
import { normalizeIndianPaymentPhone } from "@/lib/conference-payment-phone";
import type { PreviewStates } from "@/app/public/PublicFrame";
import { usePageState } from "@/app/public/preview";
import { findPaper, papersFor } from "@/app/public/records";
import { GSTIN, IN_STATES, inr, usd, type Edition } from "./edition";
import { useEdition } from "./ConferencePage";
import { useTokenGetter, useAccountScope } from "@/app/api";
import { realPaperId } from "@/app/flow/store";
import { burst } from "@/components/fx/festive";
import { Field, FlowFrame, Summary } from "./SubmitFlow";
import { RegistrationBillingCountry } from "./RegistrationBillingCountry";
import { useLocalRegistrationPrice, formatLocalQuote } from "./use-local-registration-price";
import { billingForCountry, ledgerForBilling, initialBillingCountry } from "./registration-billing-country";
import { useViewer } from "./viewer";
import { useConferenceOrigin, withConferenceOrigin, conferenceSearch } from "./navigation";

/** Categories that present a paper need an accepted one to register against. */
const PRESENTS = new Set(["student_scholar", "faculty_researcher", "industry_professional", "co_author"]);
type Method = "omniware" | "bank" | "dodo";
type Outcome = "paid" | "failed" | "verifying";
type OwnedRegistration = { id: string; submission_id?: string | null; participant_type?: string; registration_number: string; amount_due: number; currency: string; payment_status: string; registration_status?: string; category?: { name?: string }; attendee_snapshot?: { phone?: string }; custom_answers?: { phone?: string; billing_currency?: string } };
const REGISTRATION_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const STATES: PreviewStates = {
  page: "pay",
  label: "Payment result",
  options: [
    { value: "paid", label: "Paid" },
    { value: "failed", label: "Declined by the bank" },
  ],
};
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** UTR: 12 characters for IMPS and UPI, 16 for NEFT, 22 for RTGS. */
const UTR = /^(?:[A-Z0-9]{12}|[A-Z0-9]{16}|[A-Z0-9]{22})$/;

/** Sample codes, shaped like production's: WAIVE100-… is a full waiver, HALF50-… half. */
function readCode(code: string): { off: number; label: string } | { error: string } | null {
  const c = code.trim().toUpperCase();
  if (!c) return null;
  if (c.startsWith("WAIVE100-")) return { off: 1, label: "Full student grant" };
  if (c.startsWith("HALF50-")) return { off: 0.5, label: "Half student grant" };
  if (c === "USED-0001") return { error: "This code was already used on 2 Dec." };
  return { error: "We don't recognise that code. Check it against the email it came in." };
}

/** A paper's real grant (production's waiver on the submission), as the code box reads it with Demo data off. */
type Grant = { kind: "full" | "half"; code: string; redeemed: boolean };
function readRealCode(code: string, grant: Grant | undefined): { off: number; label: string } | { error: string } | null {
  const c = code.trim().toUpperCase();
  if (!c) return null;
  if (!grant || grant.code.trim().toUpperCase() !== c) return { error: "That code isn't on the paper you chose. Check it against the email it came in." };
  if (grant.redeemed) return { error: "This code was already used for a registration." };
  return grant.kind === "full" ? { off: 1, label: "Full fee waiver" } : { off: 0.5, label: "50% fee concession" };
}

/** Production's registration options: Gold member price per category, or the optional Gold bundle (Demo data off). */
type GoldOption = { gold_available: boolean; gold_amount: number | null; gold_savings: number | null };
function useRegistrationOptions(slug: string, on: boolean) {
  const token = useTokenGetter();
  return useQuery({
    queryKey: ["registration-options", slug],
    enabled: on,
    staleTime: 60_000,
    queryFn: async () => {
      const t = await token();
      const res = await fetch(`/api/conferences/${encodeURIComponent(slug)}/registration-options`, { headers: t ? { Authorization: `Bearer ${t}` } : {} });
      if (!res.ok) return { goldMember: false, byId: {} as Record<string, GoldOption> };
      const j = (await res.json()) as { goldMember?: boolean; categories?: (GoldOption & { id: string })[] };
      return { goldMember: Boolean(j.goldMember), byId: Object.fromEntries((j.categories ?? []).map((c) => [c.id, c])) as Record<string, GoldOption> };
    },
  });
}

export function RegisterFlow() {
  const from = useConferenceOrigin();
  const e = useEdition();
  const v = useViewer();
  const [demo] = useDemo();
  const { reference: pathReference } = useParams({ strict: false }) as { reference?: string };
  const searchStr = useLocation({ select: l => l.searchStr });
  const reference = pathReference ?? new URLSearchParams(searchStr).get("paper");
  const candidate = reference ? findPaper(reference, demo) : null;
  const fromPaper = candidate?.edition.slug === e.slug ? candidate : null;
  const [previewOutcome] = usePageState<"paid" | "failed">("pay", "paid");

  // Accepted papers this person can register against: theirs by email, or the one they came from.
  const mine = papersFor(v.email, demo).filter((p) => p.decision === "accepted");
  const accepted = [...new Map([...(fromPaper?.decision === "accepted" ? [fromPaper] : []), ...mine].map((p) => [p.reference, p])).values()];

  const [billingCountry,setBillingCountry] = useState<ComboboxOption | null>(initialBillingCountry);
  const [preferUsd, setPreferUsd] = useState(false);
  const billingCurrency = billingForCountry(billingCountry?.value, preferUsd);
  const localPrice = useLocalRegistrationPrice(e.slug, billingCurrency, !demo);
  const currency = ledgerForBilling(billingCurrency);
  const [cat, setCat] = useState("");
  const [paper, setPaper] = useState(fromPaper?.decision === "accepted" ? fromPaper.reference : "");
  // You (guests)
  const [guestEmail, setGuestEmail] = useState("");
  const [emailOk, setEmailOk] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState<PhoneState | null>(null);
  const [institution, setInstitution] = useState<ComboboxOption | null>(null);
  // Invoice
  const [invoice, setInvoice] = useState(false);
  const [gstin, setGstin] = useState("");
  const [billName, setBillName] = useState("");
  const [state, setState] = useState("");
  // Pay
  const [code, setCode] = useState(fromPaper?.grant && !fromPaper.grant.redeemed ? fromPaper.grant.code : "");
  const [applied, setApplied] = useState<{ off: number; label: string } | null>(() => {
    const r = fromPaper?.grant && !fromPaper.grant.redeemed ? (demo ? readCode(fromPaper.grant.code) : readRealCode(fromPaper.grant.code, fromPaper.grant)) : null;
    return r && "off" in r ? r : null;
  });
  const [codeError, setCodeError] = useState("");
  const [method, setMethod] = useState<Method>("omniware");
  const token = useTokenGetter();
  const [real, setReal] = useState<OwnedRegistration | null>(null);
  const [conflict, setConflict] = useState<OwnedRegistration | null>(null);
  const account = useAccountScope();
  const resumeId = new URLSearchParams(searchStr).get("registration");
  const validResume = !!resumeId && REGISTRATION_UUID.test(resumeId);
  const paperId = paper ? realPaperId(paper) : null;
  const owned = useQuery({
    queryKey: ["conference-registration-resume", account, e.slug],
    enabled: !demo && v.signedIn && account !== "signed-out" && (validResume || !!paperId),
    retry: false, staleTime: 0,
    queryFn: async () => {
      const t = await token(); if (!t) throw new Error("Sign in to open your registration.");
      const response = await fetch(`/api/conferences/${encodeURIComponent(e.slug)}/registrations`, { headers: { Authorization: `Bearer ${t}` }, cache: "no-store" });
      if (!response.ok) throw new Error("Could not open the registration.");
      const data = await response.json() as { registrations?: OwnedRegistration[] };
      return data.registrations ?? [];
    },
  });
  const matched = owned.data?.filter(r => r.submission_id === paperId && r.participant_type === "presenter" && r.registration_status !== "cancelled") ?? [];
  const explicit = owned.data?.find(r => r.id === resumeId && r.registration_status !== "cancelled");
  const existingUrl = (r: OwnedRegistration) => withConferenceOrigin(`/c/${encodeURIComponent(e.slug)}/register?registration=${encodeURIComponent(r.id)}`, from);
  function existingCard(r: OwnedRegistration) {
    const savedBilling = r.custom_answers?.billing_currency === "MYR" ? "MYR" : r.currency === "USD" ? "USD" : "INR";
    const savedAmount = new Intl.NumberFormat(r.currency === "INR" ? "en-IN" : "en-US", { style: "currency", currency: r.currency }).format(Number(r.amount_due));
    return <div key={r.id} className="space-y-3 rounded-xl border border-line bg-surface p-4">
      <p className="text-sm font-semibold text-ink">{r.category?.name ?? "Presenter"} · {r.registration_number}</p>
      <p className="text-sm text-ink-2">{savedAmount}{savedBilling === "MYR" ? " USD base fee" : ""} · {["paid","waived"].includes(r.payment_status) ? "Confirmed" : "Payment pending"}</p>
      <Button render={<a href={existingUrl(r)}/>}>Open existing registration</Button>
    </div>;
  }

  const availableFees = billingCountry ? e.fees.filter(f => demo || Boolean(f.ids?.[currency])) : [];
  const fee = availableFees.find((f) => f.id === cat);
  const standard = fee ? (currency === "INR" ? fee.inr : fee.usd) : 0;
  // Gold (Demo data off, as production): a Gold member gets the category's Gold price automatically; anyone else may
  // add the Gold bundle. The server checks the plan again and charges the same; a waiver applies after it.
  const options = useRegistrationOptions(e.slug, !demo);
  const goldMember = Boolean(options.data?.goldMember);
  const [goldAddon, setGoldAddon] = useState(false);
  const goldOf = (f: typeof fee, cur: "INR" | "USD") => {
    const id = f?.ids?.[cur];
    const o = id ? options.data?.byId[id] : undefined;
    return o?.gold_available && o.gold_amount ? { amount: Number(o.gold_amount), savings: Number(o.gold_savings ?? 0) } : null;
  };
  const gold = demo ? null : goldOf(fee, currency);
  const goldActive = Boolean(gold && (goldMember || goldAddon));
  const base = goldActive && gold ? gold.amount : standard;
  const amount = Math.round(base * (1 - (applied?.off ?? 0)));
  const money = (n: number) => (currency === "INR" ? inr(n) : usd(n));
  const email = v.signedIn ? v.email : guestEmail;
  const payMethod: Method = currency === "USD" ? "dodo" : method;

  const steps: FormStep[] = [
    {
      id: "category",
      label: "Ticket",
      title: v.signedIn ? `Registering as ${v.first}` : "Choose your ticket",
      description: "Pick how you take part. Prices are per person.",
      content: (
        <div className="flex flex-col gap-3">
          {fromPaper && (
            <p className="rounded-lg bg-brand-wash/50 px-3 py-2 text-xs text-ink-2">
              For <span className="font-medium text-ink">{fromPaper.title}</span> ({fromPaper.reference})
            </p>
          )}
          <RegistrationBillingCountry value={billingCountry} preferUsd={preferUsd} onCurrencyChange={setPreferUsd} onChange={(next) => {
            if (ledgerForBilling(billingForCountry(next?.value)) !== currency || !next) {
              setCat(""); setGoldAddon(false); setInvoice(false);
            }
            setBillingCountry(next); setPreferUsd(false); setMethod("omniware"); setPhone(null);
          }} />
          {billingCountry && !availableFees.length && <p role="status" className="rounded-lg bg-sunken px-3 py-2 text-xs text-ink-2">No conference passes are available for this payment route. Contact the conference organizer for help.</p>}
          {billingCurrency === "MYR" && <p className="text-xs leading-relaxed text-ink-3" role="status">{localPrice.loading ? "Checking today's ringgit prices…" : localPrice.hasQuotes ? "Ringgit estimates from Dodo. USD is the base fee; confirm the final total at checkout." : "Ringgit estimate unavailable. USD base fees are shown; Dodo confirms the MYR total before you pay."}</p>}
          <div role="radiogroup" aria-label="Category" className="flex flex-col gap-1.5">
            {availableFees.map((f) => (
              <button key={f.id} type="button" role="radio" aria-checked={cat === f.id} onClick={() => setCat(f.id)} className={cn("flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left", cat === f.id ? "border-brand bg-brand-wash/50" : "border-line hover:bg-sunken/60")}>
                <span className={cn("grid size-4 shrink-0 place-items-center rounded-full border", cat === f.id ? "border-brand" : "border-line-strong")}>{cat === f.id && <span className="size-2 rounded-full bg-brand" />}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-medium text-ink">{f.label}</span>
                  <span className="block truncate text-[11px] text-ink-3">{f.who}</span>
                </span>
                {(() => {
                  const g = goldMember || (goldAddon && f.id === cat) ? goldOf(f, currency) : null;
                  const list = currency === "INR" ? f.inr : f.usd;
                  const fmt = currency === "INR" ? inr : usd;
                  const quote = localPrice.quote(f.ids?.USD, g?.amount ?? list, !!g);
                  if (quote) return <span className="flex shrink-0 flex-col items-end text-right leading-tight"><span className="num text-[14px] font-semibold text-ink">≈ {formatLocalQuote(quote)}</span><span className="num text-[11px] text-ink-3">{usd(g?.amount ?? list)} base</span></span>;
                  return g ? (
                    <span className="flex shrink-0 flex-col items-end leading-tight">
                      <span className="num text-[11px] text-ink-3 line-through">{fmt(list)}</span>
                      <span className="num text-[14px] font-semibold text-ink">{fmt(g.amount)}</span>
                    </span>
                  ) : (
                    <span className="num text-[14px] font-semibold text-ink">{fmt(list)}</span>
                  );
                })()}
              </button>
            ))}
          </div>
          {gold && goldMember && (
            <p className="flex items-center gap-2 rounded-lg bg-brand-wash/50 px-3 py-2 text-xs text-ink-2">
              <Crown className="size-4 shrink-0 text-brand" /> ScholarVault Gold is active: the Gold member price is applied, you save {money(gold.savings)}.
            </p>
          )}
          {gold && !goldMember && (
            <label className={cn("flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5", goldAddon ? "border-brand bg-brand-wash/50" : "border-line hover:bg-sunken/60")}>
              <Switch checked={goldAddon} onCheckedChange={setGoldAddon} aria-label="Add ScholarVault Gold" className="mt-0.5" />
              <span className="min-w-0 flex-1 text-xs text-ink-2">
                <span className="flex items-center gap-1.5 text-[13px] font-medium text-ink">
                  <Crown className="size-3.5 text-brand" /> Add ScholarVault Gold
                </span>
                Register with the Gold bundle for {(() => { const quote = localPrice.quote(fee?.ids?.USD, gold.amount, true); return quote ? `≈ ${formatLocalQuote(quote)} (${usd(gold.amount)} base)` : money(gold.amount); })()} instead of {money(standard)}{billingCurrency === "MYR" ? " USD base" : ""}. Optional: register without it.
              </span>
            </label>
          )}
          {fee && PRESENTS.has(fee.id) && (
            <Field label="Your accepted paper" hint="Presenters register against an accepted paper.">
              {accepted.length ? (
                <select value={paper} onChange={(x) => setPaper(x.target.value)} className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm text-ink">
                  <option value="">Choose a paper</option>
                  {accepted.map((p) => (
                    <option key={p.reference} value={p.reference}>
                      {p.reference} · {p.title}
                    </option>
                  ))}
                </select>
              ) : (
                <p className="rounded-lg bg-sunken px-3 py-2 text-xs text-ink-2">
                  {v.signedIn ? `You have no accepted paper in ${e.name} yet.` : "Open this from your paper's page to register against it."} Register as a listener, or come back after the decision.
                </p>
              )}
            </Field>
          )}
          <Field label="How you attend">
            <p className="rounded-lg bg-sunken px-3 py-2 text-xs text-ink-2">{e.mode === "Virtual" ? "Online. The stage link arrives by email the day before." : e.mode}</p>
          </Field>
        </div>
      ),
      validate: () => {
        if (!billingCountry) return "Choose your billing country.";
        if (!fee) return "Choose a category.";
        if (PRESENTS.has(fee.id) && !paper) return accepted.length ? "Choose the accepted paper you are presenting." : "This category needs an accepted paper.";
      },
    },
    {
      id: "you",
      label: "You",
      title: "Your details",
      description: v.signedIn ? "From your account." : "No account needed. Your ticket and receipt go to this email.",
      content: (
        <div className="flex flex-col gap-3">
          {v.signedIn ? (
            <>
              <Summary edition={e} rows={[["Name", v.name || "-"], ["Email", v.email || "-"]]} />
              <p className="-mt-1 flex items-center gap-1 text-[11px] text-ink-3">
                <Lock className="size-3" /> Ticket and receipt go to your account email.
              </p>
              {currency === "INR" && amount > 0 && <Field label="Mobile number" hint="Federal Bank requires your actual Indian mobile number for online payment.">
                <PhoneField value={phone} onChange={setPhone} country="IN" />
              </Field>}
            </>
          ) : (
            <>
              <Field label="Your email">
                <EmailWithCode email={guestEmail} onEmail={setGuestEmail} verified={emailOk} onVerified={setEmailOk} />
              </Field>
              <Field label="Name on the ticket">
                <Input value={name} onChange={(x) => setName(x.target.value)} autoComplete="name" placeholder="Full name" />
              </Field>
              <Field label="WhatsApp" hint="Only for conference-day updates.">
                <PhoneField value={phone} onChange={setPhone} country={billingCountry?.value ?? "US"} />
              </Field>
              <Field label="Institution">
                <InstitutionField value={institution} onChange={setInstitution} />
              </Field>
            </>
          )}
          {currency === "INR" && (
            <label className="flex items-center gap-3 rounded-xl border border-line p-3">
              <ReceiptText className="size-4 text-ink-3" />
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-medium text-ink">I need a GST invoice</span>
                <span className="block text-[11px] text-ink-3">For institution or company reimbursement</span>
              </span>
              <Switch checked={invoice} onCheckedChange={setInvoice} />
            </label>
          )}
          {invoice && currency === "INR" && (
            <div className="flex flex-col gap-3">
              <Field label="GSTIN" hint="15 characters, e.g. 33ABCDE1234F1Z5">
                <Input value={gstin} onChange={(x) => setGstin(x.target.value.toUpperCase().replace(/\s/g, ""))} maxLength={15} className="num uppercase" />
              </Field>
              <Field label="Name on the invoice">
                <Input value={billName} onChange={(x) => setBillName(x.target.value)} placeholder="Institution or company" />
              </Field>
              <Field label="State" hint="The place of supply on the invoice.">
                <select value={state} onChange={(x) => setState(x.target.value)} className="h-9 w-full rounded-lg border border-input bg-background px-2.5 text-sm text-ink">
                  <option value="">Choose a state</option>
                  {IN_STATES.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </Field>
            </div>
          )}
        </div>
      ),
      validate: () => {
        if (!v.signedIn) {
          if (!EMAIL.test(guestEmail)) return "Add your email, then confirm it with the code.";
          if (!emailOk) return "Confirm your email with the 6-digit code first.";
          if (name.trim().length < 2) return "Add the name for the ticket.";
          const bad = phoneProblem(phone);
          if (bad) return bad;
          if (!institution) return "Add your institution.";
        }
        if (v.signedIn && currency === "INR" && amount > 0 && !normalizeIndianPaymentPhone(phone?.e164)) return "Enter a valid Indian mobile number for Federal Bank payment.";
        if (!invoice || currency !== "INR") return;
        if (!GSTIN.test(gstin)) return "That GSTIN doesn't look right. It has 15 characters: state code, PAN, then three more.";
        if (billName.trim().length < 2) return "Add the name for the invoice.";
        if (!state) return "Choose the state.";
      },
    },
    {
      id: "pay",
      label: "Pay",
      title: amount === 0 ? "Nothing to pay" : "How you'll pay",
      description: amount === 0 ? "Your code covers the whole fee." : "Have a waiver or discount code? Add it first.",
      content: (
        <div className="flex flex-col gap-3">
          {!demo && fee && (
            <dl className="flex flex-col gap-1.5 rounded-xl border border-line bg-surface p-3 text-[13px]">
              <Row k={`${fee.label} · standard fee`} v={money(standard)} muted={goldActive || Boolean(applied)} />
              {goldActive && gold && !goldMember && <Row k="ScholarVault Gold bundle" v="Included" muted />}
              {goldActive && gold && gold.savings > 0 && <Row k={goldMember ? "Gold member price" : "Gold bundle price"} v={`− ${money(gold.savings)}`} muted />}
              {applied && <Row k={applied.label} v={`− ${money(base - amount)}`} muted />}
              <div className="my-0.5 border-t border-line" />
              <Row k={billingCurrency === "MYR" && amount > 0 ? "USD base fee due" : "Total"} v={amount > 0 ? money(amount) : "Nothing to pay"} strong />
              {billingCurrency === "MYR" && amount > 0 && !applied && (() => {
                const quote = localPrice.quote(fee.ids?.USD, amount, goldActive);
                return quote ? <><div className="my-0.5 border-t border-line"/><Row k="Estimated MYR total" v={formatLocalQuote(quote)} strong/><p className="text-xs text-ink-3">Dodo calculates the final exchange rate and applicable tax when you pay.</p></> : <p className="text-xs text-ink-3">Your final ringgit total will appear at secure checkout.</p>;
              })()}
              {billingCurrency === "MYR" && amount > 0 && applied && <p className="text-xs text-ink-3">Dodo confirms the final ringgit price after your code is applied.</p>}
            </dl>
          )}
          <div className="rounded-xl border border-line bg-surface p-3">
            <p className="flex items-center gap-1.5 text-[13px] font-medium text-ink">
              <TicketPercent className="size-4 text-ink-3" /> Waiver or discount code
            </p>
            {applied ? (
              <div className="mt-2 flex items-center gap-2 rounded-lg bg-ok-wash/60 px-3 py-2 text-xs text-ok">
                <BadgeCheck className="size-4" /> {applied.label} applied · {code}
                <button type="button" className="ml-auto text-ink-3 hover:text-ink" onClick={() => (setApplied(null), setCode(""))}>
                  Remove
                </button>
              </div>
            ) : (
              <div className="mt-2 flex gap-2">
                <Input value={code} onChange={(x) => (setCode(x.target.value.toUpperCase()), setCodeError(""))} placeholder="e.g. WAIVE100-…" className="num uppercase" aria-label="Code" />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    const r = demo ? readCode(code) : readRealCode(code, accepted.find((p) => p.reference === paper)?.grant);
                    if (!r) return;
                    if ("error" in r) setCodeError(r.error);
                    else setApplied(r);
                  }}
                >
                  Apply
                </Button>
              </div>
            )}
            {codeError && <p className="mt-1.5 text-[11px] text-bad">{codeError}</p>}
            {!applied && demo && <p className="mt-1.5 text-[11px] text-ink-3">Sample codes: WAIVE100-ICDS, HALF50-ICDS, USED-0001.</p>}
          </div>
          {amount > 0 && currency === "INR" && (
            <div role="radiogroup" aria-label="How you'll pay" className="grid gap-1.5">
              <MethodCard on={method === "omniware"} onClick={() => setMethod("omniware")} icon={<Smartphone />} title="UPI or card" line="Federal Bank Omniware. Paid in a minute." />
              <MethodCard on={method === "bank"} onClick={() => setMethod("bank")} icon={<Landmark />} title="Bank transfer" line="NEFT, RTGS or IMPS from your institution. We check it in 1 to 2 working days." />
            </div>
          )}
          {amount > 0 && currency === "USD" && <MethodCard on onClick={() => {}} icon={<CreditCard />} title="Card" line={billingCurrency==="MYR"?"Dodo confirms the final MYR amount before payment.":"Through Dodo Payments, in dollars."} />}
        </div>
      ),
    },
  ];

  if (!demo && resumeId) {
    return <FlowFrame edition={e} title="Register" states={STATES}>
      {validResume && v.signedIn && owned.isLoading ? <p role="status" className="p-4 text-sm text-ink-2">Opening your existing registration…</p> :
        explicit ? <div className="rounded-2xl border border-line bg-surface p-5">
          <RealCheckout key={explicit.id} registration={explicit} label={explicit.category?.name ?? "Conference pass"} billingCurrency={explicit.custom_answers?.billing_currency === "MYR" ? "MYR" : explicit.currency === "USD" ? "USD" : "INR"} paymentPhone={explicit.attendee_snapshot?.phone ?? explicit.custom_answers?.phone ?? ""}/>
        </div> :
        <div className="space-y-3 rounded-xl border border-line bg-surface p-5">
          <p role="alert" className="text-sm text-ink-2">{!v.signedIn ? "Sign in to open this registration." : owned.isError ? "We couldn't load your registration. Please try again." : "This registration couldn't be found for your account."}</p>
          {owned.isError && <Button variant="outline" onClick={() => void owned.refetch()}>Try again</Button>}
          <Button variant="outline" render={<a href="/research/conferences"/>}>My conferences</Button>
        </div>}
    </FlowFrame>;
  }
  if (!demo && v.signedIn && (conflict || (paperId && (owned.isLoading || owned.isError || matched.length)))) {
    return <FlowFrame edition={e} title="Register" states={STATES}>
      {owned.isLoading && !conflict ? <p role="status" className="p-4 text-sm text-ink-2">Checking your existing registrations…</p> :
        owned.isError && !conflict ? <div className="space-y-3 rounded-xl border border-line p-4"><p role="alert" className="text-sm text-ink-2">We couldn't verify your registration history. Please try again.</p><Button onClick={() => void owned.refetch()}>Retry</Button></div> :
        <div className="space-y-3">
          <p className="text-sm text-ink-2">This paper already has a registration. Continue with the existing category and fee below.</p>
          {(conflict ? [conflict] : matched).map(existingCard)}
          <Button variant="ghost" render={<a href="/research/conferences"/>}>My conferences</Button>
        </div>}
    </FlowFrame>;
  }

  return (
    <FlowFrame edition={e} title="Register" states={STATES}>
      <StepsForm
        steps={steps}
        submitLabels={{ idle: amount === 0 ? "Confirm my seat" : payMethod === "bank" ? "Show bank details" : "Continue to payment", pending: "Holding your seat", success: "Seat held" }}
        onSubmit={
          demo
            ? () => new Promise((r) => setTimeout(r, 700))
            : async () => {
                // Real: the registration on the server, linked to the accepted paper (ported production route).
                const categoryId = fee?.ids?.[currency];
                if (!categoryId) throw new Error("This category isn't open in that currency.");
                const t = await token();
                const res = await fetch(`/api/conferences/${encodeURIComponent(e.slug)}/registrations`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) },
                  body: JSON.stringify({
                    category_id: categoryId,
                    participation_mode: e.mode === "In person" ? "physical" : "virtual",
                    submission_id: paper ? realPaperId(paper) : null,
                    gold_addon: !goldMember && goldAddon,
                    custom_answers: { submitted_from: "dashboard", billing_currency:billingCurrency, billing_country:billingCountry?.value, institution: institution?.label ?? null, phone: phone?.e164 ?? null, ...(invoice ? { gst: { gstin, billing_name: billName, state } } : {}) },
                  }),
                });
                const j = (await res.json().catch(() => ({}))) as { error?: string; code?: string; registration?: OwnedRegistration };
                if (res.status === 409 && j.code === "OWNED_REGISTRATION_EXISTS" && j.registration && REGISTRATION_UUID.test(j.registration.id)) {
                  setConflict(j.registration);
                  return;
                }
                if (!res.ok || !j.registration) throw new Error(j.error ?? `The server answered ${res.status}`);
                setReal(j.registration);
                if (j.registration.payment_status === "waived") burst("confetti");
              }
        }
        done={demo ? <Checkout edition={e} label={fee?.label ?? ""} base={base} amount={amount} discount={applied?.label} money={money} demo={demo} paper={paper} gst={invoice && currency === "INR" ? gstin : ""} method={payMethod} email={email} outcome={previewOutcome} /> : <RealCheckout key={real?.id ?? "new"} registration={real} label={real?.category?.name ?? fee?.label ?? ""} billingCurrency={real?.custom_answers?.billing_currency === "MYR" ? "MYR" : real?.currency === "INR" ? "INR" : real?.currency === "USD" ? "USD" : billingCurrency} paymentPhone={real?.attendee_snapshot?.phone ?? real?.custom_answers?.phone ?? phone?.e164 ?? ""} />}
      />
    </FlowFrame>
  );
}

function MethodCard({ on, onClick, icon, title, line }: { on: boolean; onClick: () => void; icon: React.ReactNode; title: string; line: string }) {
  return (
    <button type="button" role="radio" aria-checked={on} onClick={onClick} className={cn("flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left", on ? "border-brand bg-brand-wash/50" : "border-line hover:bg-sunken/60")}>
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface text-ink-2 shadow-card [&_svg]:size-4">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-medium text-ink">{title}</span>
        <span className="block text-[11px] text-ink-3">{line}</span>
      </span>
    </button>
  );
}

function Checkout(props: { edition: Edition; label: string; base: number; amount: number; discount?: string; money: (n: number) => string; demo: boolean; paper: string; gst: string; method: Method; email: string; outcome: "paid" | "failed" }) {
  const from = useConferenceOrigin();
  const { edition, label, base, amount, discount, money, demo, paper, gst, method, email, outcome } = props;
  const [result, setResult] = useState<Outcome | null>(null);
  return (
    <div className="flex flex-col gap-4 p-1">
      <div>
        <p className="text-[13px] font-semibold text-ink">Order</p>
        <dl className="mt-2 flex flex-col gap-1.5 text-[13px]">
          <Row k={`${edition.name} · ${label}`} v={money(base)} />
          {discount && <Row k={discount} v={`− ${money(base - amount)}`} muted />}
          {paper && <Row k="For paper" v={paper} muted />}
          {gst && <Row k="GST invoice to" v={gst} muted />}
          <div className="mt-1 border-t border-line pt-2">
            <Row k="Total" v={money(amount)} strong />
          </div>
        </dl>
        {amount > 0 && <p className="mt-2 text-[11px] text-ink-3">Total before disclosed taxes or payment charges. The final amount is confirmed on the payment page.</p>}
      </div>

      {amount === 0 ? (
        <FreeSeat email={email} />
      ) : method === "bank" ? (
        <BankTransfer amount={money(amount)} reference={paper || "REG-ICDS-27"} onDone={() => setResult("verifying")} done={result === "verifying"} />
      ) : result === "failed" ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-bad/30 bg-bad-wash/50 p-4 text-center">
          <TriangleAlert className="size-5 text-bad" />
          <p className="text-[13px] font-semibold">The bank declined the payment</p>
          <p className="text-xs text-ink-2">Nothing was taken. Try again, use another card or UPI app, or pay by bank transfer.</p>
          <Button size="sm" onClick={() => setResult(null)}>
            <RotateCcw /> Try again
          </Button>
        </div>
      ) : (
        <PayButton
          className="w-full"
          amount={amount}
          format={{ style: "currency", currency: method === "dodo" ? "USD" : "INR", maximumFractionDigits: 0 }}
          locales={method === "dodo" ? "en-US" : "en-IN"}
          method={{ brand: method === "dodo" ? "Card via Dodo" : "UPI or card" }}
          onPay={async () => {
            await new Promise((r) => setTimeout(r, 1600));
            if (!demo) throw new Error("Payments open when this page goes live. Nothing was charged.");
            if (outcome === "failed") {
              setTimeout(() => setResult("failed"), 900);
              cue("error");
              throw new Error("Declined by the bank. Nothing was taken.");
            }
            setTimeout(() => cue("paid"), 300);
            return { reference: `SAMPLE-${edition.mark}-${Date.now().toString(36).toUpperCase()}` };
          }}
        />
      )}
      <Link to="/c/$slug" params={{ slug: edition.slug }} search={conferenceSearch(from) as never} className="self-center text-xs text-ink-3 hover:text-ink">
        Back to {edition.name}
      </Link>
    </div>
  );
}

function FreeSeat({ email }: { email: string }) {
  const [done, setDone] = useState(false);
  return done ? (
    <p className="flex items-center justify-center gap-2 rounded-xl bg-ok-wash/60 p-3 text-[13px] font-medium text-ok">
      <BadgeCheck className="size-4" /> Seat confirmed. The ticket goes to {email || "your email"} (sample).
    </p>
  ) : (
    <Button
      className="w-full"
      onClick={async () => {
        await new Promise((r) => setTimeout(r, 700));
        setDone(true);
      }}
    >
      <BadgeCheck /> Confirm my free seat
    </Button>
  );
}

function BankTransfer({ amount, reference, onDone, done }: { amount: string; reference: string; onDone: () => void; done: boolean }) {
  const [utr, setUtr] = useState("");
  const [bank, setBank] = useState("");
  const [error, setError] = useState("");
  if (done)
    return (
      <div className="flex flex-col items-center gap-2 rounded-xl border border-warn/30 bg-warn-wash/50 p-4 text-center">
        <Clock3 className="size-5 text-warn" />
        <p className="text-[13px] font-semibold">We're checking your transfer</p>
        <p className="text-xs leading-relaxed text-ink-2">Your seat is held. Once the money shows in our account (usually 1 to 2 working days) the ticket is emailed. Your paper's page shows “Checking your transfer” until then.</p>
        <p className="num rounded-md bg-surface px-2 py-1 text-[11px] text-ink-2">UTR {utr}</p>
      </div>
    );
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-3">
      <p className="flex items-center gap-1.5 text-[13px] font-semibold">
        <Banknote className="size-4 text-ink-3" /> Transfer {amount} to
      </p>
      <dl className="grid grid-cols-[110px_1fr] gap-y-1 text-xs">
        <dt className="text-ink-3">Account name</dt>
        <dd>ScholarVault (sample)</dd>
        <dt className="text-ink-3">Account no.</dt>
        <dd className="num">Shown when live</dd>
        <dt className="text-ink-3">IFSC</dt>
        <dd className="num">Shown when live</dd>
        <dt className="text-ink-3">Remark</dt>
        <dd className="num">{reference}</dd>
      </dl>
      <p className="text-[11px] text-ink-3">Then tell us the transfer's UTR, so we can match it.</p>
      <Input value={utr} onChange={(x) => (setUtr(x.target.value.toUpperCase().replace(/\s/g, "")), setError(""))} placeholder="UTR (12, 16 or 22 characters)" className="num uppercase" aria-label="UTR" />
      <Input value={bank} onChange={(x) => setBank(x.target.value)} placeholder="Your bank" aria-label="Your bank" />
      {error && <p className="text-[11px] text-bad">{error}</p>}
      <Button
        onClick={() => {
          if (!UTR.test(utr)) return setError("A UTR has 12 characters (IMPS, UPI), 16 (NEFT) or 22 (RTGS). It's on your bank's confirmation.");
          if (bank.trim().length < 2) return setError("Add the bank you sent it from.");
          onDone();
        }}
      >
        I've made the transfer
      </Button>
    </div>
  );
}

function Row({ k, v, muted, strong }: { k: string; v: string; muted?: boolean; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className={cn("min-w-0 truncate", muted ? "text-ink-3" : "text-ink-2", strong && "font-semibold text-ink")}>{k}</dt>
      <dd className={cn("num shrink-0", strong ? "text-[15px] font-semibold text-ink" : "text-ink")}>{v}</dd>
    </div>
  );
}

/**
 * After a real registration: the payment page from the gateway (POST /api/conferences/registrations/:id/checkout,
 * ported): Federal Bank Omniware for rupees, Dodo for dollars. Nothing to pay: the seat is confirmed.
 */
function RealCheckout({ registration: r, label, billingCurrency, paymentPhone }: { registration: { id: string; registration_number: string; amount_due: number; currency: string; payment_status: string; attendee_snapshot?: { phone?: string }; custom_answers?: { phone?: string } } | null; label: string; billingCurrency: "INR"|"USD"|"MYR"; paymentPhone: string }) {
  const token = useTokenGetter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enteredPhone, setEnteredPhone] = useState<string | null>(null);
  if (!r) return null;
  const checkoutPhone = enteredPhone ?? (paymentPhone || r.attendee_snapshot?.phone || r.custom_answers?.phone || "");
  const money = new Intl.NumberFormat(r.currency === "USD" ? "en-US" : "en-IN", { style: "currency", currency: r.currency, maximumFractionDigits: 0 }).format(Number(r.amount_due));
  if (r.payment_status === "waived" || r.payment_status === "paid")
    return (
      <div className="flex flex-col gap-2 p-1">
        <p className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-ok">
          <BadgeCheck className="size-4" /> Your seat is confirmed
        </p>
        <p className="text-[13px] text-ink-2">{r.registration_number} · {label}. {r.payment_status==="paid"?"Payment confirmed. Your confirmation and receipt are on their way by email.":"Nothing to pay. Your confirmation is on its way by email."}</p>
      </div>
    );
  const pay = async () => {
    setBusy(true);
    setError(null);
    try {
      const phone = r.currency === "INR" ? normalizeIndianPaymentPhone(checkoutPhone) : null;
      if (r.currency === "INR" && !phone) throw new Error("Enter a valid Indian mobile number to pay your existing registration.");
      const t = await token();
      const res = await fetch(`/api/conferences/registrations/${r.id}/checkout`, { method: "POST", headers: { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) }, body: JSON.stringify(phone ? { phone } : {}) });
      const j = (await res.json().catch(() => ({}))) as { url?: string; sessionId?:string; error?: string };
      if (!res.ok || !j.url) throw new Error(j.error ?? "The payment page didn't open");
      rememberAnalyticsCheckout(j.sessionId);
      window.location.href = j.url;
    } catch (e) {
      setError(e instanceof Error ? e.message : "The payment page didn't open");
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-3 p-1">
      <div>
        <p className="text-[13px] font-semibold text-ink">Seat held · {r.registration_number}</p>
        <p className="text-[13px] text-ink-2">
          {label}: <b className="num">{money}</b>{billingCurrency==="MYR"?" USD base fee; final billing currency and amount shown by Dodo.":"."} Pay now to confirm; the link is also in your email and inbox.
        </p>
      </div>
      {r.currency === "INR" && <Field label="Mobile number for payment" hint="Use your actual number (10 digits, optional +91). This is sent to Federal Bank for checkout."><Input type="tel" inputMode="tel" autoComplete="tel" value={checkoutPhone} onChange={e=>{setEnteredPhone(e.target.value);setError(null);}} placeholder="+91 98765 43210" aria-invalid={!!checkoutPhone&&!normalizeIndianPaymentPhone(checkoutPhone)}/></Field>}
      {error && <p role="alert" className="rounded-lg bg-bad-wash px-3 py-2 text-xs text-bad">{error}</p>}
      <Button className="self-start" disabled={busy} onClick={() => void pay()}>
        {r.currency === "USD" ? <CreditCard /> : <Smartphone />} {busy ? "Opening the payment page" : billingCurrency==="MYR" ? "Continue to MYR checkout" : `Pay ${money}`}
      </Button>
      <p className="text-[11px] text-ink-3">{r.currency === "USD" ? "International card payment through Dodo Payments. Confirm the final currency and total at checkout." : "UPI, cards and net banking through Federal Bank Omniware."}</p>
    </div>
  );
}
