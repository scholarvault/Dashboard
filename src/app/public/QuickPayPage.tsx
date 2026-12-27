/**
 * The public pay page a QuickPay link opens: /q/<code>.
 *
 * No sign-in. It shows what the link is for, how much, and whether it is
 * already paid. A payer who has transferred the money enters the bank
 * reference here; that lands as a pending payment the organizer matches to a
 * registration in the ledger.
 */
import { useCallback, useEffect, useState } from "react";
import { useParams } from "@tanstack/react-router";
import { BadgeCheck, Building2, CircleAlert, Clock, Copy, Loader2, Receipt, ShieldCheck, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/hairline/input";
import { LiveQR } from "@/components/hairline/live-qr";
import { CopyButton } from "@/components/hairline/copy-button";
import { PublicFrame } from "./PublicFrame";
import { cn } from "@/lib/utils";

type PayTo = { upi: string | null; bank: string | null; accountName: string | null; accountNumber: string | null; ifsc: string | null };

type Link = {
  id: string;
  title: string;
  description: string | null;
  amount: number;
  amountLocked: boolean;
  purpose: string | null;
  status: "active" | "paid" | "deactivated";
  expired: boolean;
  recipientName: string | null;
  expiresAt: string | null;
  paidAt: string | null;
  utr: string | null;
  orderId: string | null;
  createdAt: string;
};

const money = (n: number) => new Intl.NumberFormat("en-IN", {style:"currency",currency:"INR", minimumFractionDigits: Number.isInteger(n)?0:2, maximumFractionDigits:2}).format(n);
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) : "—");

const PURPOSE: Record<string, string> = {
  registration: "Registration fee",
  publication: "Publication or APC",
  membership: "Membership",
  research: "Research or grant",
  other: "Payment",
};

export function QuickPayPage() {
  const { code } = useParams({ from: "/q/$code" });
  const [link, setLink] = useState<Link | null>(null);
  const [payTo, setPayTo] = useState<PayTo | null>(null);
  const [gatewayAvailable,setGatewayAvailable]=useState(false);
  const [state, setState] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setState("loading");
    try {
      const res = await fetch(`/api/quickpay/public/${encodeURIComponent(code)}`,{cache:"no-store"});
      const body = (await res.json().catch(() => ({}))) as { link?: Link; payTo?: PayTo; gatewayAvailable?: boolean; error?: string };
      if (res.status === 404) {
        setState("missing");
        setError(body.error ?? "That payment link does not exist.");
        return;
      }
      if (!res.ok) throw new Error(body.error ?? `The server answered ${res.status}.`);
      if (!body.link || body.link.id!==code || !Number.isFinite(body.link.amount) || body.link.amount<10 || !["active","paid","deactivated"].includes(body.link.status)) throw new Error("This payment link is unavailable.");
      setLink(body.link);
      setPayTo(body.payTo ?? null);
      setGatewayAvailable(body.gatewayAvailable===true);
      setState("ready");
    } catch (e) {
      setState("error");
      setError(e instanceof Error ? e.message : "Could not open this link.");
    }
  }, [code]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <PublicFrame width="sm">
      {state === "loading" ? (
        <div className="flex items-center gap-2 rounded-xl border border-line bg-surface p-6 text-sm text-ink-3">
          <Loader2 className="size-4 animate-spin" /> Opening the payment link…
        </div>
      ) : state === "missing" || state === "error" || !link ? (
        <div className="rounded-xl border border-line bg-surface p-8 text-center">
          <CircleAlert className="mx-auto size-6 text-warn" />
          <p className="mt-2 text-[15px] font-semibold text-ink">This link does not open</p>
          <p className="mt-1 text-xs leading-relaxed text-ink-3">{error ?? "Check the address, or ask the organizer for a new link."}</p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <header className="rounded-xl border border-line bg-surface p-5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-3">{PURPOSE[link.purpose ?? "other"] ?? "Payment"}</p>
            <h1 className="mt-1 text-[19px] font-semibold leading-snug tracking-tight text-ink">{link.title}</h1>
            {link.description && <p className="mt-1 text-[13px] leading-relaxed text-ink-2">{link.description}</p>}
            <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-[11px] text-ink-3">{link.amountLocked ? "Amount" : "Amount due"}</p>
                <p className="num text-3xl font-semibold leading-none text-ink">{money(link.amount)}</p>
              </div>
              <Status link={link} />
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-line pt-3 text-[11px]">
              <div>
                <dt className="text-ink-3">Reference</dt>
                <dd className="font-mono text-ink-2">{link.id}</dd>
              </div>
              <div>
                <dt className="text-ink-3">Order</dt>
                <dd className="truncate font-mono text-ink-2">{link.orderId ?? "—"}</dd>
              </div>
              {link.recipientName && (
                <div>
                  <dt className="text-ink-3">For</dt>
                  <dd className="truncate text-ink-2">{link.recipientName}</dd>
                </div>
              )}
              <div>
                <dt className="text-ink-3">{link.paidAt ? "Paid" : "Expires"}</dt>
                <dd className="text-ink-2">{link.paidAt ? day(link.paidAt) : link.expiresAt ? day(link.expiresAt) : "No expiry"}</dd>
              </div>
            </dl>
          </header>

          {link.status === "paid" ? (
            <ReceiptCard link={link} />
          ) : link.status !== "active" || link.expired ? (
            <div className="rounded-xl border border-line bg-surface p-5">
              <p className="text-[14px] font-semibold text-ink">{link.status !== "active" ? "This link was cancelled" : "This link has expired"}</p>
              <p className="mt-1 text-xs leading-relaxed text-ink-3">Ask the organizer for a fresh link. This page cannot accept a new payment.</p>
            </div>
          ) : (
            <>
              <GatewayCard link={link} available={gatewayAvailable} />
              {!gatewayAvailable && (payTo?.upi || (payTo?.accountNumber && payTo?.ifsc)) ? <><PayCard link={link} payTo={payTo} /><ClaimCard link={link} onClaimed={() => void load()} /></> : null}
            </>
          )}

          <p className="flex items-start gap-2 px-1 text-[11px] leading-relaxed text-ink-3">
            <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
            ScholarVault never asks for a card number, PIN or OTP on this page. Online payment details are entered only on the Federal Bank hosted payment page.
          </p>
        </div>
      )}
    </PublicFrame>
  );
}

function Status({ link }: { link: Link }) {
  if (link.status === "paid") return <span className="inline-flex items-center gap-1.5 rounded-full bg-ok-wash px-2.5 py-1 text-[11px] font-medium text-ok"><BadgeCheck className="size-3.5" /> Paid</span>;
  if (link.status === "deactivated") return <span className="rounded-full bg-sunken px-2.5 py-1 text-[11px] font-medium text-ink-3">Cancelled</span>;
  if (link.expired) return <span className="inline-flex items-center gap-1.5 rounded-full bg-warn-wash px-2.5 py-1 text-[11px] font-medium text-warn"><Clock className="size-3.5" /> Expired</span>;
  return <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-wash px-2.5 py-1 text-[11px] font-medium text-brand-ink"><Clock className="size-3.5" /> Awaiting payment</span>;
}

function ReceiptCard({ link }: { link: Link }) {
  return (
    <div className="rounded-xl border border-ok/30 bg-ok-wash/40 p-5">
      <p className="flex items-center gap-2 text-[14px] font-semibold text-ok"><BadgeCheck className="size-4" /> Payment received</p>
      <p className="mt-1 text-xs leading-relaxed text-ink-2">
        {money(link.amount)} was recorded on {day(link.paidAt)}. Keep this page as your receipt.
      </p>
      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-ok/20 pt-3 text-[11px]">
        <div>
          <dt className="text-ink-3">Reference</dt>
          <dd className="font-mono text-ink-2">{link.id}</dd>
        </div>
        <div>
          <dt className="text-ink-3">UTR</dt>
          <dd className="truncate font-mono text-ink-2">{link.utr ?? "—"}</dd>
        </div>
      </dl>
    </div>
  );
}

function GatewayCard({link,available}: {link:Link;available:boolean}) {
  const [name,setName]=useState(link.recipientName??"");
  const [email,setEmail]=useState("");
  const [phone,setPhone]=useState("");
  const [amount,setAmount]=useState(String(link.amount));
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState<string|null>(null);
  const pay=async()=>{
    if(busy || !available) return;
    setError(null);
    setBusy(true);
    try {
      const res=await fetch(`/api/quickpay/public/${encodeURIComponent(link.id)}/checkout`,{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({amount:link.amountLocked?link.amount:amount,name,email,phone})
      });
      const result=await res.json().catch(()=>({})) as {ok?:boolean;form_action?:string;form_fields?:Record<string,string>;error?:string};
      if(!res.ok || result.ok!==true || !result.form_fields || result.form_action!=="https://pgbiz.omniware.in/v2/paymentrequest")
        throw new Error(result.error || "Secure checkout could not be opened. Please contact the organizer.");
      const form=document.createElement("form");
      form.method="POST";form.action=result.form_action;form.style.display="none";
      for(const [k,v] of Object.entries(result.form_fields)){
        if(typeof v!=="string") throw new Error("Invalid payment response.");
        const input=document.createElement("input");input.type="hidden";input.name=k;input.value=v;form.appendChild(input);
      }
      document.body.appendChild(form);form.submit();
    } catch(e){setError(e instanceof Error?e.message:"Could not open checkout.");setBusy(false);}
  };
  return <div className="rounded-xl border border-line bg-surface p-5">
    <p className="flex items-center gap-2 text-[14px] font-semibold text-ink"><ShieldCheck className="size-4 text-ok"/> Federal Bank secure payment</p>
    <p className="mt-1 text-xs leading-relaxed text-ink-3">Pay by UPI, card or net banking on the hosted payment page. The organizer sees the bank-confirmed status.</p>
    {!available ? <p className="mt-3 text-xs text-ink-3">Online payment is not available here. Contact the organizer for an approved payment route.</p> :
      <div className="mt-4 flex flex-col gap-3">
        {!link.amountLocked && <Input label="Amount (INR)" value={amount} onValueChange={setAmount}/>}
        <Input label="Your name" value={name} onValueChange={setName}/>
        <Input label="Email" value={email} onValueChange={setEmail}/>
        <Input label="Indian mobile number" value={phone} onValueChange={setPhone} placeholder="10 digits"/>
        {error && <p className="text-xs text-bad" role="alert">{error}</p>}
        <Button onClick={()=>void pay()} disabled={busy || !name.trim() || !email.trim() || !phone.trim()}>
          {busy ? <Loader2 className="animate-spin"/> : <ShieldCheck/>} {busy?"Opening Federal Bank…":link.amountLocked?`Pay ${money(link.amount)} securely`:"Continue securely"}
        </Button>
      </div>}
  </div>;
}

function PayCard({ link, payTo }: { link: Link; payTo: PayTo | null }) {
  const upi = payTo?.upi ?? null;
  const hasBank = Boolean(payTo?.accountNumber && payTo?.ifsc);
  const upiUri = upi ? `upi://pay?pa=${encodeURIComponent(upi)}&pn=${encodeURIComponent("ScholarVault")}&am=${link.amount}&cu=INR&tn=${encodeURIComponent(link.id)}` : null;

  if (!upi && !hasBank) {
    return (
      <div className="rounded-xl border border-line bg-surface p-5">
        <p className="flex items-center gap-2 text-[14px] font-semibold text-ink"><Building2 className="size-4 text-ink-3" /> How to pay</p>
        <p className="mt-1 text-xs leading-relaxed text-ink-3">
          The organizer has not published an account for this link yet. Ask them for the bank or UPI details, then enter your reference below.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-line bg-surface p-5">
      <p className="flex items-center gap-2 text-[14px] font-semibold text-ink"><Smartphone className="size-4 text-ink-3" /> Pay {money(link.amount)}</p>
      <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-start">
        {upiUri && (
          <div className="flex shrink-0 flex-col items-center gap-1">
            <LiveQR value={upiUri} size={132} label="Scan with any UPI app" />
          </div>
        )}
        <div className="min-w-0 flex-1">
          {upi && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-line bg-paper px-3 py-2">
              <div className="min-w-0">
                <p className="text-[10px] uppercase tracking-wide text-ink-3">UPI ID</p>
                <p className="truncate font-mono text-[12px] text-ink">{upi}</p>
              </div>
              <CopyButton text={upi} size="xs" variant="ghost" />
            </div>
          )}
          {hasBank && (
            <dl className="mt-2 divide-y divide-line rounded-lg border border-line bg-paper px-3 py-2 text-[11px]">
              {payTo?.accountName && <Row k="Account name" v={payTo.accountName} />}
              {payTo?.accountNumber && <Row k="Account number" v={payTo.accountNumber} mono />}
              {payTo?.ifsc && <Row k="IFSC" v={payTo.ifsc} mono />}
              {payTo?.bank && <Row k="Bank" v={payTo.bank} />}
              <Row k="Amount" v={money(link.amount)} />
              <Row k="Reference" v={link.id} mono />
            </dl>
          )}
          <p className="mt-2 text-[11px] leading-relaxed text-ink-3">
            Pay exactly {money(link.amount)} and quote <span className="font-mono text-ink-2">{link.id}</span> in the remark.
          </p>
        </div>
      </div>
    </div>
  );
}

function Row({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <dt className="shrink-0 text-ink-3">{k}</dt>
      <dd className={cn("truncate text-right text-ink", mono && "font-mono text-[11px]")}>{v}</dd>
    </div>
  );
}

function ClaimCard({ link, onClaimed }: { link: Link; onClaimed: () => void }) {
  const [utr, setUtr] = useState("");
  const [name, setName] = useState(link.recipientName ?? "");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    if (utr.trim().length < 6) return setError("Enter the UTR or reference from your bank, at least 6 characters.");
    setBusy(true);
    try {
      const res = await fetch(`/api/quickpay/public/${encodeURIComponent(link.id)}/claim`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ utr, payerName: name, payerEmail: email }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? `The server answered ${res.status}.`);
      setDone(true);
      onClaimed();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not record that reference.");
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div className="rounded-xl border border-line bg-surface p-5">
        <p className="flex items-center gap-2 text-[14px] font-semibold text-ink"><Receipt className="size-4 text-ok" /> Reference received</p>
        <p className="mt-1 text-xs leading-relaxed text-ink-3">
          The organizer will check it against the bank and mark this link paid. You can close this page.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-line bg-surface p-5">
      <p className="text-[14px] font-semibold text-ink">Already paid?</p>
      <p className="mt-0.5 text-xs leading-relaxed text-ink-3">Enter the reference from your bank or UPI app so the organizer can match it.</p>
      <div className="mt-3 flex flex-col gap-3">
        <Input label="UTR or reference" placeholder="e.g. 402177812345" value={utr} onValueChange={setUtr} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Your name" placeholder="Priya Iyer" value={name} onValueChange={setName} />
          <Input label="Email" placeholder="priya@university.ac.in" value={email} onValueChange={setEmail} />
        </div>
        {error && (
          <p className="flex items-start gap-1.5 rounded-lg bg-bad-wash px-2.5 py-2 text-xs text-bad">
            <CircleAlert className="mt-0.5 size-3.5 shrink-0" /> {error}
          </p>
        )}
        <Button onClick={() => void submit()} disabled={busy}>
          {busy ? <Loader2 className="animate-spin" /> : <Copy />} Send the reference
        </Button>
      </div>
    </div>
  );
}
