/**
 * QuickPay links: the organizer's payment desk.
 *
 * A link is a row in `quickpay_links` with an amount, a purpose and a short
 * code; the code opens the public pay page (`/q/<code>`).
 *
 * Everything here reads and writes the live table through the Worker.
 *
 * Look (11 Dec 2026): each link is a ticket (amount on a perforated stub, a
 * time-left meter), the hero rolls the collected total (Hairline `number-roll`)
 * over a 30-day `sparkline`. On phones a row swipes (`fx/swipe-row`): right
 * copies the link, left starts "mark paid". Money actions are held, not
 * clicked (Hairline `hold-to-confirm`), and a paid link carries a `stamp`.
 */
import { Hint } from "@/components/hint";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  Ban,
  Check,
  CircleAlert,
  Clock,
  ExternalLink,
  Link2,
  Loader2,
  Mail,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Wallet,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/hairline/input";
import { Textarea } from "@/components/hairline/textarea";
import { CurrencyInput } from "@/components/hairline/currency-input";
import { LiveQR } from "@/components/hairline/live-qr";
import { CopyButton } from "@/components/hairline/copy-button";
import { StatusButton, type ActionStatus } from "@/components/hairline/status-button";
import { HoldToConfirm } from "@/components/hairline/hold-to-confirm";
import { NumberRoll } from "@/components/hairline/number-roll";
import { Sparkline } from "@/components/hairline/sparkline";
import { Stamp } from "@/components/hairline/stamp";
import { SwipeRow } from "@/components/fx/swipe-row";
import { haptic } from "@/lib/haptics";
import { Sheet, SheetClose, SheetPopup } from "@/components/ui/sheet";
import { Seg } from "@/widgets/kit";
import { toast } from "@/components/hairline/toast-stack";
import { cn } from "@/lib/utils";

export type QuickPayLink = {
  id: string;
  title: string;
  description: string | null;
  amount: number;
  amountLocked: boolean;
  purpose: string | null;
  recipientName: string | null;
  recipientEmail: string | null;
  recipientPhone: string | null;
  status: "active" | "paid" | "deactivated" | "expired" | "cancelled";
  orderId: string | null;
  utr: string | null;
  expiresAt: string | null;
  paidAt: string | null;
  createdAt: string;
  createdBy: string | null;
  url: string;
  invoicePolicy?: {mode:"receipt_only"|"tax_invoice_inclusive"};
  bankState?: "processing"|"verification"|"cancelled"|"failed"|"confirmed";
  checkoutStarted?: boolean;
  billingDetails?: Record<string,unknown>;
  documents?: {kind:string;status:string;receiptNumber:string|null;invoiceId:string|null}[];
  emailDelivery?:string;
};

type Summary = { links: number; active: number; paid: number; awaiting: number; collected: number; pending: number; currency: string };

const PURPOSES = [
  { value: "registration", label: "Registration fee" },
  { value: "publication", label: "Publication or APC" },
  { value: "membership", label: "Membership" },
  { value: "research", label: "Research or grant" },
  { value: "other", label: "Something else" },
];

const QUICK_AMOUNTS = [2500, 5000, 10000, 25000, 50000];

const money = (n: number) => `₹${n.toLocaleString("en-IN",{maximumFractionDigits:2})}`;
const shortDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—";

function isExpired(l: QuickPayLink) {
  return l.status === "expired" || (l.status === "active" && Boolean(l.expiresAt) && (!Number.isFinite(Date.parse(l.expiresAt!)) || Date.parse(l.expiresAt!) <= Date.now()));
}

function statusOf(l: QuickPayLink): { label: string; tone: string } {
  if (l.status === "paid") return { label: "Paid", tone: "bg-brand-wash text-brand-ink" };
  if (l.status === "deactivated" || l.status==="cancelled") return { label: "Cancelled", tone: "bg-sunken text-ink-3" };
  if (isExpired(l)) return { label: "Expired", tone: "bg-warn-wash text-warn" };
  if(l.bankState==="verification") return {label:"Verifying payment",tone:"bg-warn-wash text-warn"};
  if(l.bankState==="processing") return {label:"Bank processing",tone:"bg-warn-wash text-warn"};
  if(l.bankState==="failed"||l.bankState==="cancelled") return {label:"Checkout "+l.bankState,tone:"bg-warn-wash text-warn"};
  return { label: "Active", tone: "bg-ok-wash text-ok" };
}

async function readJson(res: Response) {
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(String(body.error ?? `The server answered ${res.status}.`));
  return body;
}

export function QuickPayLinks() {
  const [links, setLinks] = useState<QuickPayLink[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [syncStatus, setSyncStatus] = useState<ActionStatus>("idle");
  const [syncNote, setSyncNote] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "active" | "paid" | "deactivated">("all");
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<QuickPayLink | null>(null);
  /** Opened by a left swipe: the sheet starts on "mark paid". */
  const [askPaid, setAskPaid] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [a, b] = await Promise.all([
        fetch("/api/organizer/quickpay/links?limit=200").then(readJson),
        fetch("/api/organizer/quickpay/summary").then(readJson),
      ]);
      setLinks((a.links as QuickPayLink[]) ?? []);
      setSummary((b.summary as Summary) ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read the links.");
    } finally {
      setLoading(false);
    }
  }, []);

  // Federal Bank Omniware is the record of what was paid: bring QuickPay in line with it, then reload.
  const runSync = useCallback(
    async (loud: boolean) => {
      setSyncStatus("pending");
      try {
        const r = await fetch("/api/organizer/quickpay/sync", { method: "POST" }).then(readJson);
        const added = Number(r.added ?? 0), confirmed = Number(r.confirmed ?? 0), failed = Number(r.failed ?? 0);
        const changed = added + confirmed + failed;
        setSyncStatus("success");
        setSyncNote(changed ? `Updated from the bank: ${[added && `${added} added`, confirmed && `${confirmed} confirmed`, failed && `${failed} failed`].filter(Boolean).join(", ")}` : `Matches the bank · checked ${new Date().toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}`);
        if (changed) await load();
        if (loud) toast.success(changed ? "QuickPay updated from Federal Bank" : "QuickPay matches Federal Bank");
      } catch (e) {
        setSyncStatus("error");
        if (loud) toast.error("Couldn't reach Federal Bank", { description: e instanceof Error ? e.message : undefined });
      } finally {
        window.setTimeout(() => setSyncStatus("idle"), 2200);
      }
    },
    [load],
  );
  useEffect(() => {
    void runSync(false);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const sync: BankSync = { status: syncStatus, note: syncNote, run: runSync };

  useEffect(() => {
    void load();
  }, [load]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return links.filter((l) => {
      if (filter === "active" && (l.status !== "active" || isExpired(l))) return false;
      if (filter === "paid" && l.status !== "paid") return false;
      if (filter === "deactivated" && l.status !== "deactivated") return false;
      if (!needle) return true;
      return [l.title, l.id, l.recipientName, l.recipientEmail, l.recipientPhone, l.orderId]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(needle));
    });
  }, [links, filter, q]);

  const counts = useMemo(
    () => ({
      all: links.length,
      active: links.filter((l) => l.status === "active" && !isExpired(l)).length,
      paid: links.filter((l) => l.status === "paid").length,
      deactivated: links.filter((l) => l.status === "deactivated").length,
    }),
    [links],
  );

  const onCreated = (link: QuickPayLink) => {
    setLinks((l) => [link, ...l]);
    setCreating(false);
    setSelected(link);
    void load();
  };

  const onChanged = (link: QuickPayLink) => {
    setLinks((l) => l.map((x) => (x.id === link.id ? link : x)));
    setSelected(link);
    void load();
  };

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <MoneyHero links={links} summary={summary} counts={counts} loading={loading} sync={sync} />

      <div className="flex flex-wrap items-center gap-2">
        <Seg
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: `All ${counts.all}` },
            { value: "active", label: `Active ${counts.active}` },
            { value: "paid", label: `Paid ${counts.paid}` },
            { value: "deactivated", label: `Cancelled ${counts.deactivated}` },
          ]}
        />
        <div className="relative min-w-0 basis-full sm:basis-auto sm:flex-1 sm:max-w-64">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 z-10 size-3.5 -translate-y-1/2 text-ink-3" />
          <Input value={q} onValueChange={setQ} placeholder="Search title, code or person" className="pl-8" size="sm" />
        </div>
        <div className="ml-auto flex items-center gap-1">
          <Hint label="Read the links again">
            <Button size="sm" variant="ghost" onClick={() => void load()} aria-label="Refresh">
              <RefreshCw />
            </Button>
          </Hint>
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus /> New link
          </Button>
        </div>
      </div>

      {error ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-bad/30 bg-bad-wash/50 p-3 text-[13px] text-bad">
          <CircleAlert className="mt-0.5 size-4 shrink-0" />
          <div>
            <p className="font-medium">Could not read the links</p>
            <p className="text-xs text-bad/80">{error}</p>
          </div>
        </div>
      ) : loading ? (
        <div className="grid gap-2" aria-label="Reading your links" aria-busy>
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-[84px] animate-pulse rounded-2xl border border-line bg-surface" style={{ animationDelay: `${i * 120}ms` }} />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <div className="rounded-xl border border-line bg-surface p-8 text-center">
          <QrCode className="mx-auto size-6 text-ink-3" />
          <p className="mt-2 text-[14px] font-semibold text-ink">{links.length ? "Nothing matches" : "No links yet"}</p>
          <p className="text-xs text-ink-3">
            {links.length ? "Try another filter or search." : "Create one and send it on WhatsApp in a single step."}
          </p>
          {!links.length && (
            <Button size="sm" className="mt-3" onClick={() => setCreating(true)}>
              <Plus /> New link
            </Button>
          )}
        </div>
      ) : (
        <ul className="grid gap-2">
          {shown.map((l, i) => (
            <li key={l.id} className="sv-ticket-in" style={{ animationDelay: `${Math.min(i, 8) * 35}ms` }}>
              <SwipeRow
                className="rounded-2xl"
                start={{
                  label: "Copy link",
                  icon: <Link2 />,
                  tone: "bg-ink text-paper",
                  onRun: () => {
                    void navigator.clipboard?.writeText(l.url);
                    toast.success("Link copied", { description: l.id });
                  },
                }}
                end={
                  l.status === "active"
                    ? {
                        label: "Mark paid",
                        icon: <Check />,
                        tone: "bg-ok text-white",
                        onRun: () => {
                          setAskPaid(true);
                          setSelected(l);
                        },
                      }
                    : undefined
                }
              >
                <Ticket
                  link={l}
                  onOpen={() => {
                    haptic("tap");
                    setAskPaid(false);
                    setSelected(l);
                  }}
                />
              </SwipeRow>
            </li>
          ))}
        </ul>
      )}

      <p className="text-[11px] leading-relaxed text-ink-3">
        A link opens <span className="font-mono">pay.scholarvault.in/q/&lt;code&gt;</span>, where the payer sees the amount, pays, and gets a receipt.
        <span className="pointer-fine:hidden"> Swipe a ticket right to copy its link, left to mark it paid.</span>
      </p>

      <CreateSheet open={creating} onOpenChange={setCreating} onCreated={onCreated} />
      <DetailSheet link={selected} askFirst={askPaid} onOpenChange={(o) => !o && setSelected(null)} onChanged={onChanged} />
    </div>
  );
}

/* ── hero ─────────────────────────────────────────────────── */

/** Paid links per day for the last 30 days, from `paidAt`. Real rows only; an empty month is a flat line. */
function paidByDay(links: QuickPayLink[]) {
  const days = 30;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (days - 1));
  const out = Array.from({ length: days }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return { value: 0, date: d.toISOString(), label: d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }) };
  });
  for (const l of links) {
    if (l.status !== "paid" || !l.paidAt) continue;
    const i = Math.floor((new Date(l.paidAt).getTime() - start.getTime()) / 86_400_000);
    if (i >= 0 && i < days) out[i].value += l.amount;
  }
  return out;
}

/** The bank sync's state for the hero. */
type BankSync = { status: ActionStatus; note: string | null; run: (loud: boolean) => Promise<void> };

function MoneyHero({ links, summary, counts, loading, sync }: { links: QuickPayLink[]; summary: Summary | null; counts: { all: number; active: number; paid: number }; loading: boolean; sync: BankSync }) {
  const series = useMemo(() => paidByDay(links), [links]);
  const month = series.reduce((s, d) => s + d.value, 0);
  return (
    <section className="@container grid min-w-0 gap-2 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
      <div className="relative overflow-hidden rounded-2xl border border-line bg-surface p-4 shadow-card">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-ink-3">
              <Wallet className="size-3.5" /> Collected
            </p>
            <p className={cn("mt-1 font-semibold leading-none tracking-tight text-ink", (summary?.collected ?? 0) >= 1000000 ? "text-[clamp(18px,7.5cqi,32px)]" : "text-[32px]")}>
              {loading ? <span className="num text-ink-3">₹—</span> : <NumberRoll value={Math.round(summary?.collected ?? 0)} prefix="₹" locales="en-IN" className="num" />}
            </p>
            <p className="mt-1.5 text-[11px] text-ink-3">QuickPay payments confirmed by Federal Bank, all time</p>
            {/* The bank is the source of truth (16 Dec 2026): synced on open, and on demand. */}
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <StatusButton size="sm" variant="outline" status={sync.status} onClick={() => void sync.run(true)} labels={{ idle: "Sync with Federal Bank", pending: "Checking the bank", success: "Up to date", error: "Couldn't reach the bank" }} />
              {sync.note && <span className="text-[11px] text-ink-3">{sync.note}</span>}
            </div>
          </div>
          <div className="min-w-14 max-w-[34%] text-right [overflow-wrap:anywhere]">
            <p className="num text-[13px] font-semibold text-ok">{money(month)}</p>
            <p className="text-[10.5px] text-ink-3">paid links, 30 days</p>
          </div>
        </div>
        {month > 0 ? (
          <Sparkline data={series} variant="area" height={52} showScrubber prefix="₹" label="Paid links per day, last 30 days" className="mt-3 w-full" />
        ) : (
          <p className="mt-4 flex items-center gap-2 border-t border-dashed border-line pt-3 text-[11px] text-ink-3">
            <span className="size-1.5 rounded-full bg-line-strong" /> No link was paid in the last 30 days. The chart fills in as they are.
          </p>
        )}
      </div>
      {/* Keep equal columns until the amount needs a little more room than the two counts. */}
      <div className="grid grid-cols-[minmax(max-content,1fr)_repeat(2,minmax(0,1fr))] gap-2 lg:grid-cols-1 lg:grid-rows-3">
        <MiniStat icon={<Clock />} label="Awaiting" value={money(summary?.awaiting ?? 0)} note={`${counts.active} active link${counts.active === 1 ? "" : "s"}`} tone="text-warn" />
        <MiniStat icon={<Check />} label="Settled" value={String(summary?.paid ?? counts.paid)} note="links paid" tone="text-ok" />
        <MiniStat icon={<Link2 />} label="Links" value={String(summary?.links ?? counts.all)} note="ever made" tone="text-ink-2" />
      </div>
    </section>
  );
}

function MiniStat({ icon, label, value, note, tone }: { icon: React.ReactNode; label: string; value: string; note: string; tone: string }) {
  return (
    <div className="flex min-w-0 flex-col justify-center rounded-2xl border border-line bg-surface px-2 py-2.5 shadow-card @[360px]:px-3 lg:flex-row lg:items-center lg:justify-start lg:gap-3">
      <span className={cn("hidden size-8 shrink-0 place-items-center rounded-lg bg-sunken lg:grid [&_svg]:size-4", tone)}>{icon}</span>
      <div className="min-w-0 lg:flex-1">
        <p className="text-[10.5px] text-ink-3 [overflow-wrap:anywhere]">{label}</p>
        <p className="num max-w-[39cqi] text-[clamp(12px,4.3cqi,15px)] font-semibold leading-tight text-ink [overflow-wrap:anywhere] lg:max-w-none">{value}</p>
      </div>
      <p className="text-[10px] text-ink-3 [overflow-wrap:anywhere] lg:text-right">{note}</p>
    </div>
  );
}

/* ── a link as a ticket ───────────────────────────────────── */

function timeLeft(l: QuickPayLink): { pct: number; text: string } | null {
  if (!l.expiresAt || l.status !== "active") return null;
  const end = new Date(l.expiresAt).getTime();
  const start = new Date(l.createdAt).getTime();
  const left = end - Date.now();
  if (left <= 0) return { pct: 0, text: "Expired" };
  const pct = Math.max(0, Math.min(1, left / Math.max(1, end - start)));
  const days = Math.floor(left / 86_400_000);
  const hours = Math.floor(left / 3_600_000);
  return { pct, text: days >= 1 ? `${days} day${days === 1 ? "" : "s"} left` : hours >= 1 ? `${hours} h left` : "Under an hour" };
}

function Ticket({ link: l, onOpen }: { link: QuickPayLink; onOpen: () => void }) {
  const st = statusOf(l);
  const tl = timeLeft(l);
  const dim = l.status === "deactivated" || isExpired(l);
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "group relative grid w-full grid-cols-[96px_1fr] overflow-hidden rounded-2xl border border-line bg-surface text-left shadow-card transition-[transform,box-shadow,border-color] duration-200 sm:grid-cols-[128px_1fr]",
        "hover:-translate-y-px hover:border-line-strong hover:shadow-md active:translate-y-0 active:scale-[0.995]",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
      )}
    >
      {/* Stub: the amount, as the thing being paid. */}
      <span className={cn("flex flex-col justify-between bg-paper px-3 py-3", dim && "opacity-60")}>
        <span className="num text-[17px] font-semibold leading-none tracking-tight text-ink sm:text-[19px]">{money(l.amount)}</span>
        <span className="mt-2 text-[10px] text-ink-3">{l.amountLocked ? "Fixed" : "Payer sets"}</span>
      </span>
      {/* Perforation: two punched notches and a dashed tear line. */}
      <span aria-hidden className="pointer-events-none absolute top-0 bottom-0 left-[96px] w-px -translate-x-1/2 border-l border-dashed border-line-strong sm:left-[128px]" />
      <span aria-hidden className="pointer-events-none absolute -top-[7px] left-[96px] size-3.5 -translate-x-1/2 rounded-full border border-line bg-paper sm:left-[128px]" />
      <span aria-hidden className="pointer-events-none absolute -bottom-[7px] left-[96px] size-3.5 -translate-x-1/2 rounded-full border border-line bg-paper sm:left-[128px]" />

      <span className="flex min-w-0 flex-col gap-1 px-3.5 py-3">
        <span className="flex items-center gap-2">
          <span className={cn("truncate text-[13.5px] font-medium text-ink", dim && "text-ink-2")}>{l.title}</span>
          <span className={cn("ml-auto inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium", st.tone)}>
            {st.label === "Active" && (
              <span className="relative flex size-1.5">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-current opacity-50 motion-reduce:animate-none" />
                <span className="relative inline-flex size-1.5 rounded-full bg-current" />
              </span>
            )}
            {st.label}
          </span>
        </span>
        <span className="flex min-w-0 items-center gap-1.5 text-[11px] text-ink-3">
          <span className="shrink-0 font-mono text-ink-2">{l.id}</span>
          {l.recipientName && <span className="truncate">· {l.recipientName}</span>}
        </span>
        {tl ? (
          <span className="mt-0.5 flex items-center gap-2">
            <span className="h-1 flex-1 overflow-hidden rounded-full bg-sunken">
              <span className={cn("block h-full rounded-full", tl.pct < 0.25 ? "bg-warn" : "bg-ok")} style={{ width: `${Math.round(tl.pct * 100)}%` }} />
            </span>
            <span className="shrink-0 text-[10.5px] text-ink-3">{tl.text}</span>
          </span>
        ) : (
          <span className="mt-0.5 text-[10.5px] text-ink-3">
            {l.status === "paid" ? `Paid ${shortDate(l.paidAt)}${l.utr ? ` · UTR ${l.utr}` : ""}` : `Made ${shortDate(l.createdAt)}`}
          </span>
        )}
      </span>
      <ArrowUpRight className="absolute right-2.5 bottom-2.5 size-3.5 text-ink-3 opacity-0 transition-opacity group-hover:opacity-100 pointer-coarse:hidden" />
    </button>
  );
}

/* ── create ───────────────────────────────────────────────── */

function CreateSheet({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (o: boolean) => void; onCreated: (l: QuickPayLink) => void }) {
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState<number | null>(null);
  const invalidAmount = amount === null || !Number.isFinite(amount) || amount < 10 || amount > 10_000_000;
  const [locked, setLocked] = useState(true);
  const [purpose, setPurpose] = useState("registration");
  const [invoiceMode,setInvoiceMode]=useState<"receipt_only"|"tax_invoice_inclusive">("receipt_only");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [description, setDescription] = useState("");
  const [days, setDays] = useState<number | null>(7);
  const [status, setStatus] = useState<ActionStatus>("idle");
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setTitle("");
    setAmount(null);
    setLocked(true);
    setPurpose("registration");
    setInvoiceMode("receipt_only");
    setName("");
    setEmail("");
    setPhone("");
    setDescription("");
    setDays(7);
    setStatus("idle");
    setError(null);

  };

  const create = async (andEmail: boolean) => {
    setError(null);
    if (!title.trim()) return setError("Give the link a title.");
    if (invalidAmount || status==="pending") return;
    if(andEmail && !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email.trim())) return setError("Enter the payer’s email before sending.");
    setStatus("pending");
    try {
      const res = await fetch("/api/organizer/quickpay/links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          amount,
          amountLocked: locked,
          purpose,
          recipientName: name,
          recipientEmail: email,
          recipientPhone: phone,
          description,
          expiresInDays: days,
          invoicePolicy:{mode:invoiceMode},
        }),
      });
      const body = await readJson(res);
      const link = body.link as QuickPayLink;
      setStatus("success");
      onCreated(link);
      setTimeout(reset, 400);
      if (andEmail) void emailLink(link);
      else toast.success("Link created", {description:link.title});
    } catch (e) {
      setStatus("error");
      setError(e instanceof Error ? e.message : "Could not create the link.");
    }
  };

  const previewAmount = amount && amount > 0 ? amount : 0;

  return (
    <>
      <Sheet
        open={open}
        onOpenChange={(o) => {
          onOpenChange(o);
          if (!o) setTimeout(reset, 300);
        }}
      >
        <SheetPopup showCloseButton={false} className="max-w-[880px] bg-surface">
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
            <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
              <div>
                <h2 className="text-[15px] font-semibold tracking-tight text-ink">New payment link</h2>
                <p className="mt-0.5 text-xs text-ink-3">One amount, one purpose, one short code the payer can read aloud.</p>
              </div>
              <SheetClose render={<button type="button" aria-label="Close" className="grid size-8 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-sunken" />}>
                <X className="size-4" />
              </SheetClose>
            </div>

            <div className="grid gap-5 px-5 py-4 lg:grid-cols-[1fr_300px]">
              <div className="flex min-w-0 flex-col gap-4">
                <Input label="What is it for" placeholder="ICDS 2027 registration · student" value={title} onValueChange={setTitle} autoFocus />
                <div className="flex flex-col gap-2">
                  <CurrencyInput label="Amount" currency="INR" locale="en-IN" value={amount} onValueChange={v=>{setAmount(v);setError(null);if(status==="error")setStatus("idle")}} placeholder="2,499" />
                  <p aria-live="polite" className={invalidAmount && amount !== null ? "text-xs text-bad" : "text-xs text-ink-3"}>{amount !== null && amount > 10_000_000 ? "Maximum amount is ₹1,00,00,000." : "Minimum amount is ₹10."}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_AMOUNTS.map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setAmount(v)}
                        className={cn(
                          "tap relative h-7 rounded-full border px-2.5 text-[11px] transition-colors pointer-coarse:h-9",
                          amount === v ? "border-brand bg-brand-wash text-brand-ink" : "border-line text-ink-2 hover:bg-sunken",
                        )}
                      >
                        {money(v)}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-col gap-1.5">
                  <span className="text-[13px] font-medium text-ink">Payer can change it</span>
                  <Seg
                    value={locked ? "locked" : "open"}
                    onChange={(v) => setLocked(v === "locked")}
                    options={[
                      { value: "locked", label: "Fixed" },
                      { value: "open", label: "Open" },
                    ]}
                  />
                  <span className="text-[11px] text-ink-3">{locked ? "The payer pays exactly this." : "The payer types their own amount."}</span>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-[13px] font-medium text-ink">Purpose</span>
                  <div className="flex flex-wrap gap-1.5">
                    {PURPOSES.map((p) => (
                      <button
                        key={p.value}
                        type="button"
                        aria-pressed={purpose === p.value}
                        onClick={() => setPurpose(p.value)}
                        className={cn(
                          "tap relative h-7 rounded-full border px-3 text-xs transition-colors pointer-coarse:h-9",
                          purpose === p.value ? "border-brand bg-brand-wash text-brand-ink" : "border-line text-ink-2 hover:bg-sunken",
                        )}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-[13px] font-medium text-ink">Payment document</span>
                  <Seg value={invoiceMode} onChange={(v)=>setInvoiceMode(v==="tax_invoice_inclusive"?v:"receipt_only")} options={[{value:"receipt_only",label:"Receipt"},{value:"tax_invoice_inclusive",label:"GST invoice option"}]}/>
                  <span className="text-[11px] text-ink-3">{invoiceMode==="receipt_only"?"Receipt for a confirmed payment.":"Payer may request a GST invoice. The amount includes GST; complete Money invoice settings are required."}</span>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input label="Who pays" placeholder="Priya Iyer" value={name} onValueChange={setName} />
                  <Input label="Phone for WhatsApp" placeholder="+91 98765 43210" value={phone} onValueChange={setPhone} />
                </div>
                <Input label="Email" placeholder="priya@university.ac.in" value={email} onValueChange={setEmail} />
                <Textarea label="Note on the pay page" placeholder="Includes lunch and the certificate." minRows={2} value={description} onValueChange={setDescription} />

                <div className="flex flex-col gap-1.5">
                  <span className="text-[13px] font-medium text-ink">Expires</span>
                  <Seg
                    value={String(days ?? "never")}
                    onChange={(v) => setDays(v === "never" ? null : Number(v))}
                    options={[
                      { value: "1", label: "1 day" },
                      { value: "3", label: "3 days" },
                      { value: "7", label: "7 days" },
                      { value: "30", label: "30 days" },
                      { value: "never", label: "Never" },
                    ]}
                  />
                </div>

                {error && (
                  <p className="flex items-start gap-1.5 rounded-lg bg-bad-wash px-2.5 py-2 text-xs text-bad">
                    <CircleAlert className="mt-0.5 size-3.5 shrink-0" /> {error}
                  </p>
                )}
              </div>

              <div className="lg:sticky lg:top-0 lg:self-start">
                <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-ink-3">Payer view</p>
                <div className="rounded-xl border border-line bg-paper p-3">
                  <div className="flex items-center gap-2">
                    <img src="/icons/favicon-180.png" alt="" className="size-6 rounded-[22%] object-cover" />
                    <div className="min-w-0">
                      <p className="truncate text-[12px] font-semibold text-ink">ScholarVault</p>
                      <p className="text-[10px] text-ink-3">Secure payment</p>
                    </div>
                  </div>
                  <p className="mt-3 truncate text-[13px] font-medium text-ink">{title || "Payment title"}</p>
                  {description && <p className="mt-0.5 line-clamp-2 text-[11px] text-ink-3">{description}</p>}
                  <div className="mt-3 rounded-lg border border-line bg-surface p-3 text-center">
                    <p className="text-[10px] uppercase tracking-wide text-ink-3">Total payable</p>
                    <p className="num mt-1 text-2xl font-semibold text-ink">{money(previewAmount)}</p>
                    <p className="text-[10px] text-ink-3">INR</p>
                  </div>
                  <p className="mt-2 text-center text-[10px] text-ink-3">Payer: {name || "General contributor"}</p>
                  <div className="mt-2 grid h-9 place-items-center rounded-lg bg-brand text-[12px] font-medium text-white">Pay {money(previewAmount)}</div>
                  <p className="mt-2 text-center text-[9px] text-ink-3">RBI secured · UPI and cards · Receipt after verification</p>
                </div>
                <p className="mt-2 text-[10px] leading-relaxed text-ink-3">This is how the payer sees the link. Nothing is sent until you create it.</p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-line bg-paper/70 px-5 py-3">
            <span className="mr-auto text-[11px] text-ink-3">Saved to your account, not this browser.</span>
            <SheetClose render={<Button variant="ghost" size="sm" />}>Cancel</SheetClose>
            <Button size="sm" variant="outline" onClick={() => void create(true)} disabled={invalidAmount || status === "pending"}>
              <Mail /> Create and email
            </Button>
            <StatusButton disabled={invalidAmount} status={status} onClick={() => void create(false)} labels={{ idle: "Create link", pending: "Creating", success: "Created", error: "Try again" }} />
          </div>
        </SheetPopup>
      </Sheet>


    </>
  );
}

async function emailLink(link: QuickPayLink) {
  const toastId=toast.loading("Sending payment link…");
  try {
    await readJson(await fetch("/api/organizer/quickpay/links/"+encodeURIComponent(link.id)+"/email",{method:"POST"}));
    toast.success("Email accepted for delivery",{id:toastId,description:link.recipientEmail??""});
  } catch (error) {
    toast.error("Link saved. Email not confirmed.",{id:toastId,description:error instanceof Error ? error.message : "Retry from this link."});
  }
}

function EmailLinkButton({link}:{link:QuickPayLink}){
  const [sending,setSending]=useState(false);
  return <Button size="sm" variant="outline" disabled={sending} onClick={async()=>{setSending(true);try{await emailLink(link)}finally{setSending(false)}}}><Mail/>{sending?"Sending…":"Email payment link"}</Button>;
}

/* ── one link ─────────────────────────────────────────────── */

function DetailSheet({ link, askFirst = false, onOpenChange, onChanged }: { link: QuickPayLink | null; askFirst?: boolean; onOpenChange: (o: boolean) => void; onChanged: (l: QuickPayLink) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [utr, setUtr] = useState("");
  const [askUtr, setAskUtr] = useState(false);
  const [phone, setPhone] = useState("");

  useEffect(() => {
    setUtr(link?.utr ?? "");
    setAskUtr(Boolean(link && askFirst && link.status === "active" && !link.checkoutStarted && !isExpired(link)));
    setPhone(link?.recipientPhone ?? "");
  }, [link, askFirst]);

  if (!link) return null;
  const st = statusOf(link);

  const patch = async (body: Record<string, unknown>, done: string) => {
    setBusy(done);
    try {
      const res = await fetch(`/api/organizer/quickpay/links/${encodeURIComponent(link.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const out = await readJson(res);
      onChanged(out.link as QuickPayLink);
      toast.success(done);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "That did not work.");
      // Rethrown so a held button shows its error state, not "Paid".
      throw e;
    } finally {
      setBusy(null);
    }
  };

  const send = async () => {
    if (!phone.trim()) return toast.error("Add a phone number first.");
    setBusy("send");
    try {
      const res = await fetch(`/api/organizer/quickpay/links/${encodeURIComponent(link.id)}/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone }),
      });
      await readJson(res);
      toast.success("Sent on WhatsApp", { description: phone });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "WhatsApp refused the message.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Sheet open={Boolean(link)} onOpenChange={onOpenChange}>
      <SheetPopup showCloseButton={false} className="max-w-[520px] bg-surface">
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate text-[15px] font-semibold tracking-tight text-ink">{link.title}</h2>
                <span className={cn("shrink-0 rounded px-1.5 py-px text-[10px] font-medium", st.tone)}>{st.label}</span>
              </div>
              <p className="mt-0.5 font-mono text-[11px] text-ink-3">{link.id}</p>
            </div>
            <SheetClose render={<button type="button" aria-label="Close" className="grid size-8 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-sunken" />}>
              <X className="size-4" />
            </SheetClose>
          </div>

          <div className="flex flex-col gap-4 px-5 py-4">
            <Stamp
              on={link.status === "paid"}
              mark="Paid"
              detail={link.utr ? `UTR ${link.utr}` : shortDate(link.paidAt)}
              tone="success"
              shape="seal"
              position="top-right"
              size={0.42}
              seed={link.id}
            >
            <div className="flex items-center gap-4 rounded-xl border border-line bg-paper p-3">
              <LiveQR value={link.url} size={104} label="Scan to pay" />
              <div className="min-w-0 flex-1">
                <p className="num text-2xl font-semibold leading-none text-ink">{money(link.amount)}</p>
                <p className="mt-1 text-[11px] text-ink-3">{link.amountLocked ? "Fixed amount" : "Payer chooses the amount"}</p>
                <p className="mt-2 truncate font-mono text-[11px] text-ink-2">{link.url}</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <CopyButton text={link.url} label="Copy link" size="xs" variant="outline" showLabel />
                  <Button size="xs" variant="ghost" onClick={() => window.open(link.url, "_blank", "noreferrer")}>
                    <ExternalLink /> Open
                  </Button>
                </div>
              </div>
            </div>
            </Stamp>

            <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-[12px]">
              <Field k="Purpose" v={PURPOSES.find((p) => p.value === link.purpose)?.label ?? link.purpose ?? "—"} />
              <Field k="Order" v={link.orderId ?? "—"} mono />
              <Field k="Created" v={shortDate(link.createdAt)} />
              <Field k="Expires" v={link.expiresAt ? shortDate(link.expiresAt) : "Never"} />
              <Field k="Payer" v={link.recipientName || "—"} />
              <Field k="Phone" v={link.recipientPhone || "—"} />
              {link.recipientEmail && <Field k="Email" v={link.recipientEmail} />}
              {link.utr && <Field k="UTR" v={link.utr} mono />}
              {link.paidAt && <Field k="Paid" v={shortDate(link.paidAt)} />}
              <Field k="Payment document" v={link.invoicePolicy?.mode==="tax_invoice_inclusive"?"GST invoice option":"Receipt"} />
              {link.emailDelivery && <Field k="Link email" v={link.emailDelivery} />}
              {link.billingDetails?.requestedInvoice===true && <Field k="Billing request" v={String(link.billingDetails?.billingName||"GST invoice requested")} />}
              {!!link.billingDetails?.gstin && <Field k="GSTIN" v={String(link.billingDetails.gstin)} mono />}
              {!!link.billingDetails?.placeOfSupplyCode && <Field k="Place of supply code" v={String(link.billingDetails.placeOfSupplyCode)} />}
              {link.documents?.map((d,i)=><Field key={i} k={d.kind==="tax_invoice"?"Tax invoice":"Receipt"} v={[d.receiptNumber,d.status].filter(Boolean).join(" · ")} />)}
            </dl>

            {link.recipientEmail && link.status==="active" && !isExpired(link) && <EmailLinkButton link={link}/>}
            {link.description && <p className="rounded-lg bg-sunken/60 px-3 py-2 text-xs leading-relaxed text-ink-2">{link.description}</p>}

            <div className="flex flex-col gap-2 rounded-xl border border-line p-3">
              <p className="text-[13px] font-medium text-ink">Send it on WhatsApp</p>
              <div className="flex min-w-0 gap-2">
                <Input value={phone} onValueChange={setPhone} placeholder="+91 98765 43210" size="sm" className="min-w-0 flex-1" />
                <Button size="sm" variant="outline" onClick={() => void send()} disabled={busy === "send"}>
                  {busy === "send" ? <Loader2 className="animate-spin" /> : <Send />} Send
                </Button>
              </div>
              <p className="text-[11px] text-ink-3">Goes out from your connected WhatsApp session, as a normal message.</p>
            </div>

            {askUtr ? (
              <div className="flex flex-col gap-2 rounded-xl border border-brand/40 bg-brand-wash/40 p-3">
                <p className="text-[13px] font-medium text-ink">Mark as paid</p>
                <Input value={utr} onValueChange={setUtr} placeholder="UTR or reference from the bank" size="sm" autoFocus={askFirst} />
                <p className="text-[11px] text-ink-3">Money is marked by holding, so a stray tap cannot settle a link.</p>
                <div className="flex items-center justify-end gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setAskUtr(false)}>
                    Not now
                  </Button>
                  <HoldToConfirm
                    duration={900}
                    icon={<Check />}
                    labels={{ idle: "Hold to mark paid", holding: "Keep holding", pending: "Saving", success: "Paid" }}
                    onConfirm={() => patch({ status: "paid", utr }, "Marked paid")}
                  />
                </div>
              </div>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-line bg-paper/70 px-5 py-3">
          {link.status === "active" && !link.checkoutStarted && !isExpired(link) && !askUtr && (
            <Button size="sm" variant="outline" onClick={() => setAskUtr(true)}>
              <Check /> Mark paid
            </Button>
          )}
          {link.status === "paid" && !link.checkoutStarted && (
            <Button size="sm" variant="ghost" onClick={() => void patch({ status: "active", utr: "" }, "Reopened").catch(() => {})} disabled={busy === "reopen"}>
              <RotateCcw /> Reopen
            </Button>
          )}
          {link.status === "active" && (!link.checkoutStarted || link.bankState==="processing") ? (
            <HoldToConfirm
              duration={1000}
              icon={<Ban />}
              className="h-9! border-bad/30! bg-transparent! text-bad! hover:bg-bad-wash!"
              labels={{ idle: "Hold to cancel", holding: "Keep holding", pending: "Cancelling", success: "Cancelled" }}
              onConfirm={() => patch({ status: "deactivated" }, "Link cancelled")}
            />
          ) : link.status === "deactivated" && !link.checkoutStarted ? (
            <Button size="sm" variant="ghost" onClick={() => void patch({ status: "active" }, "Link reactivated").catch(() => {})} disabled={busy === "reactivate"}>
              <RotateCcw /> Reactivate
            </Button>
          ) : null}
          <SheetClose render={<Button size="sm" className="ml-auto" />}>Done</SheetClose>
        </div>
      </SheetPopup>
    </Sheet>
  );
}

function Field({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10px] uppercase tracking-wide text-ink-3">{k}</dt>
      <dd className={cn("truncate text-ink-2", mono && "font-mono text-[11px]")}>{v}</dd>
    </div>
  );
}
