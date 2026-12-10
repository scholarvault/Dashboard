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
import { useState } from "react";
import { Link, useParams } from "@tanstack/react-router";
import { BadgeCheck, Banknote, Clock3, CreditCard, Landmark, Lock, ReceiptText, RotateCcw, Smartphone, TicketPercent, TriangleAlert } from "lucide-react";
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
import type { PreviewStates } from "@/app/public/PublicFrame";
import { usePageState } from "@/app/public/preview";
import { findPaper, papersFor } from "@/app/public/records";
import { GSTIN, IN_STATES, inr, usd, type Edition } from "./edition";
import { useEdition } from "./ConferencePage";
import { Choice, Field, FlowFrame, Summary } from "./SubmitFlow";
import { useViewer } from "./viewer";

/** Categories that present a paper need an accepted one to register against. */
const PRESENTS = new Set(["student_scholar", "faculty_researcher", "industry_professional", "co_author"]);
type Method = "omniware" | "bank" | "dodo";
type Outcome = "paid" | "failed" | "verifying";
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

export function RegisterFlow() {
  const e = useEdition();
  const v = useViewer();
  const [demo] = useDemo();
  const { reference } = useParams({ strict: false }) as { reference?: string };
  const fromPaper = reference ? findPaper(reference, demo) : null;
  const [previewOutcome] = usePageState<"paid" | "failed">("pay", "paid");

  // Accepted papers this person can register against: theirs by email, or the one they came from.
  const mine = papersFor(v.email, demo).filter((p) => p.decision === "accepted");
  const accepted = [...new Map([...(fromPaper?.decision === "accepted" ? [fromPaper] : []), ...mine].map((p) => [p.reference, p])).values()];

  const [currency, setCurrency] = useState<"INR" | "USD">("INR");
  const [cat, setCat] = useState(fromPaper ? "faculty_researcher" : "");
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
    const r = fromPaper?.grant && !fromPaper.grant.redeemed ? readCode(fromPaper.grant.code) : null;
    return r && "off" in r ? r : null;
  });
  const [codeError, setCodeError] = useState("");
  const [method, setMethod] = useState<Method>("omniware");

  const fee = e.fees.find((f) => f.id === cat);
  const base = fee ? (currency === "INR" ? fee.inr : fee.usd) : 0;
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
          <Field label="Pay in">
            <Choice value={currency} options={["INR", "USD"]} onChange={(c) => setCurrency(c as "INR" | "USD")} labels={{ INR: "₹ Rupees (India)", USD: "$ Dollars (outside India)" }} />
          </Field>
          <div role="radiogroup" aria-label="Category" className="flex flex-col gap-1.5">
            {e.fees.map((f) => (
              <button key={f.id} type="button" role="radio" aria-checked={cat === f.id} onClick={() => setCat(f.id)} className={cn("flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left", cat === f.id ? "border-brand bg-brand-wash/50" : "border-line hover:bg-sunken/60")}>
                <span className={cn("grid size-4 shrink-0 place-items-center rounded-full border", cat === f.id ? "border-brand" : "border-line-strong")}>{cat === f.id && <span className="size-2 rounded-full bg-brand" />}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-medium text-ink">{f.label}</span>
                  <span className="block truncate text-[11px] text-ink-3">{f.who}</span>
                </span>
                <span className="num text-[14px] font-semibold text-ink">{currency === "INR" ? inr(f.inr) : usd(f.usd)}</span>
              </button>
            ))}
          </div>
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
                <PhoneField value={phone} onChange={setPhone} country={currency === "INR" ? "IN" : "US"} />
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
                    const r = readCode(code);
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
            {!applied && <p className="mt-1.5 text-[11px] text-ink-3">Sample codes: WAIVE100-ICDS, HALF50-ICDS, USED-0001.</p>}
          </div>
          {amount > 0 && currency === "INR" && (
            <div role="radiogroup" aria-label="How you'll pay" className="grid gap-1.5">
              <MethodCard on={method === "omniware"} onClick={() => setMethod("omniware")} icon={<Smartphone />} title="UPI or card" line="Federal Bank Omniware. Paid in a minute." />
              <MethodCard on={method === "bank"} onClick={() => setMethod("bank")} icon={<Landmark />} title="Bank transfer" line="NEFT, RTGS or IMPS from your institution. We check it in 1 to 2 working days." />
            </div>
          )}
          {amount > 0 && currency === "USD" && <MethodCard on onClick={() => {}} icon={<CreditCard />} title="Card" line="Through Dodo Payments, in dollars." />}
        </div>
      ),
    },
  ];

  return (
    <FlowFrame edition={e} title="Register" states={STATES}>
      <StepsForm
        steps={steps}
        submitLabels={{ idle: amount === 0 ? "Confirm my seat" : payMethod === "bank" ? "Show bank details" : "Continue to payment", pending: "Holding your seat", success: "Seat held" }}
        onSubmit={() => new Promise((r) => setTimeout(r, 700))}
        done={<Checkout edition={e} label={fee?.label ?? ""} base={base} amount={amount} discount={applied?.label} money={money} demo={demo} paper={paper} gst={invoice && currency === "INR" ? gstin : ""} method={payMethod} email={email} outcome={previewOutcome} />}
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
      <Link to="/c/$slug" params={{ slug: edition.slug }} className="self-center text-xs text-ink-3 hover:text-ink">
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
