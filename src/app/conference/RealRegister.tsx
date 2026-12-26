/**
 * Register for a conference on real data (12 Dec 2026), for a signed-in person: the edition's live categories
 * (GET /api/conferences/:slug/registration-options) and production's registration route (POST …/registrations,
 * ported). It creates the registration "awaiting payment", tells the person and the organizers, and logs the
 * attempt to the funnel, so a delegate who stops at payment shows in Unpaid registrations.
 */
import type { ComboboxOption } from "@/components/hairline/combobox";
import { RegistrationBillingCountry } from "./RegistrationBillingCountry";
import { billingForCountry, ledgerForBilling, initialBillingCountry } from "./registration-billing-country";
import { trackCompleted } from "@/lib/analytics";
import { useEffect, useState } from "react";
import { Link, useParams } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useTokenGetter } from "@/app/api";
import { burst } from "@/components/fx/festive";

type Category = { id: string; name: string; participant_type: string; participation_mode: string; amount: number; currency: string; registration_open: boolean };

function attemptId(slug: string) {
  const key = `sv:conference-attempt:${slug}:registration`;
  let v = sessionStorage.getItem(key);
  if (!v) {
    v = crypto.randomUUID();
    sessionStorage.setItem(key, v);
  }
  return v;
}
const money = (n: number, c: string) => new Intl.NumberFormat(c === "INR" ? "en-IN" : "en-US", { style: "currency", currency: c, maximumFractionDigits: 0 }).format(n);

export function RealRegister() {
  const { slug = "" } = useParams({ strict: false }) as { slug?: string };
  const token = useTokenGetter();
  const qc = useQueryClient();
  const call = async <T,>(path: string, init: RequestInit = {}): Promise<T> => {
    const t = await token();
    const res = await fetch(`/api${path}`, { ...init, headers: { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) } });
    const json = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok) throw new Error(json.error ?? `The server answered ${res.status}`);
    return json;
  };
  const opts = useQuery({ queryKey: ["reg-options", slug], queryFn: () => call<{ registrationOpen: boolean; categories: Category[] }>(`/conferences/${encodeURIComponent(slug)}/registration-options`) });
  const [billingCountry,setBillingCountry] = useState<ComboboxOption|null>(initialBillingCountry);
  const billingCurrency=billingForCountry(billingCountry?.value);
  const currency=ledgerForBilling(billingCurrency);
  const [pick, setPick] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ number: string; amount: number; currency: string; payment: string } | null>(null);
  const funnel = (event_type: string) =>
    void call(`/conferences/${encodeURIComponent(slug)}/funnel`, { method: "POST", body: JSON.stringify({ attempt_id: attemptId(slug), flow_type: "registration", event_type }), keepalive: true }).catch(() => undefined);
  useEffect(() => {
    if (opts.data) funnel("registration_started");
  }, [Boolean(opts.data)]); // eslint-disable-line react-hooks/exhaustive-deps

  const cats = billingCountry ? (opts.data?.categories ?? []).filter((c) => c.currency === currency && c.registration_open) : [];
  const register = async () => {
    setError(null);
    funnel("registration_submit_attempt");
    setBusy(true);
    try {
      const r = await call<{ registration: { registration_number: string; amount_due: number; currency: string; payment_status: string }; requiresPayment: boolean }>(`/conferences/${encodeURIComponent(slug)}/registrations`, {
        method: "POST",
        body: JSON.stringify({ category_id: pick, participation_mode: "virtual", attempt_id: attemptId(slug), custom_answers: { submitted_from: "dashboard",billing_currency:billingCurrency,billing_country:billingCountry?.value } }),
      });
      burst("confetti");
      if(r.registration.registration_number)void trackCompleted("registration_created",r.registration.registration_number);
      setDone({ number: r.registration.registration_number, amount: Number(r.registration.amount_due), currency: r.registration.currency, payment: r.registration.payment_status });
      void qc.invalidateQueries({ queryKey: ["my-submissions"] });
      void qc.invalidateQueries({ queryKey: ["me-notifications"] });
    } catch (e) {
      setError(e instanceof Error ? e.message : "The registration wasn't created.");
    } finally {
      setBusy(false);
    }
  };

  if (opts.isLoading) return <div className="mx-auto mt-16 h-64 max-w-2xl animate-pulse rounded-2xl bg-sunken" />;
  if (opts.error) return <p className="mx-auto mt-16 max-w-md text-center text-[13px] text-bad">{(opts.error as Error).message}</p>;
  if (!opts.data?.registrationOpen) return <p className="mx-auto mt-16 max-w-md text-center text-[13px] text-ink-2">Registration isn't open for this conference.</p>;

  if (done)
    return (
      <div className="mx-auto mt-16 flex max-w-md flex-col items-center gap-3 px-6 text-center">
        <span className="grid size-12 place-items-center rounded-2xl bg-ok-wash text-ok">
          <Check className="size-6" />
        </span>
        <h1 className="text-xl font-semibold tracking-tight">{done.payment === "waived" ? "You're registered" : "Registration started"}</h1>
        <p className="font-mono text-[13px]">{done.number}</p>
        <p className="text-[13px] text-ink-2">{done.payment === "waived" ? "Nothing to pay. Your confirmation is on its way." : `${money(done.amount, done.currency)}${billingCurrency==="MYR"?" USD base fee; Dodo shows the final billing currency and amount":" to pay"}. The payment link is in your email and your inbox; your seat is held while it's pending.`}</p>
        <Button variant="outline" render={<Link to="/c/$slug" params={{ slug }} />}>
          Back to the conference
        </Button>
      </div>
    );

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5 px-4 py-8">
      <h1 className="text-2xl font-semibold tracking-tight">Register</h1>
      <RegistrationBillingCountry value={billingCountry} onChange={next=>{if(ledgerForBilling(billingForCountry(next?.value))!==currency||!next)setPick("");setBillingCountry(next);}}/>
      {billingCountry && !cats.length && <p role="status" className="text-xs text-ink-3">No available passes for this payment route. Contact the organizer for help.</p>}
      <ul className="grid gap-2 sm:grid-cols-2">
        {cats.map((c) => (
          <li key={c.id}>
            <button type="button" onClick={() => setPick(c.id)} className={cn("flex w-full flex-col items-start rounded-xl border p-3.5 text-left", pick === c.id ? "border-ink bg-sunken" : "border-line hover:bg-sunken/60")}>
              <span className="text-[13px] font-medium">{c.name.replace(/\s*\((INR|USD)\)\s*$/, "")}</span>
              <span className="num mt-1 text-lg font-semibold">{money(c.amount, c.currency)}</span>
            </button>
          </li>
        ))}
      </ul>
      {error && <p className="rounded-xl bg-bad-wash px-3 py-2 text-[13px] text-bad">{error}</p>}
      <Button size="lg" disabled={!billingCountry || !pick || busy} onClick={() => void register()}>
        {busy ? <Loader2 className="animate-spin" /> : null} Continue to payment <ArrowRight />
      </Button>
    </div>
  );
}
