/**
 * The money ledger: every payment that moved, from QuickPay links and from
 * the conference gateway, newest first.
 *
 * A pending QuickPay payment can be matched to a registration: that writes a
 * paid row in `conference_payments`, marks the registration paid and confirms
 * the transaction, in that order.
 */
import { Hint } from "@/components/hint";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, CircleAlert, Download, Landmark, Link2, Loader2, RefreshCw, Search, Wallet, X } from "lucide-react";
import { SwipeRow } from "@/components/fx/swipe-row";
import { NumberRoll } from "@/components/hairline/number-roll";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/hairline/input";
import { Sheet, SheetClose, SheetPopup } from "@/components/ui/sheet";
import { Seg } from "@/widgets/kit";
import { toast } from "@/components/hairline/toast-stack";
import { cn } from "@/lib/utils";

type Entry = {
  id: string;
  kind: "quickpay" | "conference";
  title: string;
  payer: string | null;
  amount: number;
  currency: string;
  status: string;
  channel: string | null;
  reference: string | null;
  utr: string | null;
  at: string;
  bankState?:string;
  matched?:boolean;
};

type Unpaid = {
  id: string;
  number: string;
  name: string | null;
  email: string | null;
  amountDue: number;
  currency: string;
  paymentStatus: string;
  createdAt: string;
};

const money = (n: number, currency="INR") => { try{return new Intl.NumberFormat("en-IN",{style:"currency",currency,maximumFractionDigits:2}).format(n);}catch{return `${currency} ${n.toLocaleString("en-IN",{maximumFractionDigits:2})}`;} };
const when = (iso: string) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
};

const DOT: Record<string, string> = { confirmed: "bg-ok", paid: "bg-ok", pending: "bg-warn", cancelled: "bg-ink-3", failed: "bg-bad" };

/** Entries grouped by calendar day, newest day first, with the day's settled total. */
function byDay(list: Entry[]) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const groups = new Map<string, { key: string; label: string; total: Record<string,number>; rows: Entry[] }>();
  for (const e of list) {
    const d = new Date(e.at);
    const valid = !Number.isNaN(d.getTime());
    const day = valid ? new Date(d.getFullYear(), d.getMonth(), d.getDate()) : null;
    const key = day ? day.toISOString() : "unknown";
    const diff = day ? Math.round((today.getTime() - day.getTime()) / 86_400_000) : -1;
    const label = !day ? "No date" : diff === 0 ? "Today" : diff === 1 ? "Yesterday" : when(e.at);
    const g = groups.get(key) ?? { key, label, total: {} as Record<string,number>, rows: [] };
    g.rows.push(e);
    if (e.status === "confirmed" || e.status === "paid") g.total[e.currency]=(g.total[e.currency]??0)+e.amount;
    groups.set(key, g);
  }
  return [...groups.values()];
}

/** Settled against pending as one split bar, so the share waiting on people reads at a glance. */
function LedgerTotals({ settled, pending, count, loading, other }: { settled: number; pending: number; count: number; loading: boolean; other:Record<string,{settled:number;pending:number}> }) {
  const all = settled + pending;
  const share = all > 0 ? settled / all : 0;
  return (
    <section className="rounded-2xl border border-line bg-surface p-4 shadow-card">
      <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
        <div>
          <p className="flex items-center gap-1.5 text-[11px] text-ink-3"><span className="size-2 rounded-full bg-ok" /> Settled</p>
          <p className="text-[24px] font-semibold leading-tight tracking-tight text-ink">
            {loading ? <span className="num text-ink-3">₹—</span> : <NumberRoll value={Math.round(settled)} prefix="₹" locales="en-IN" className="num" />}
          </p>
        </div>
        <div>
          <p className="flex items-center gap-1.5 text-[11px] text-ink-3"><span className="size-2 rounded-full bg-warn" /> Pending</p>
          <p className="num text-[17px] font-semibold leading-tight text-warn">{loading ? "₹—" : money(pending)}</p>
        </div>
        <p className="ml-auto text-[11px] text-ink-3">
          <span className="num font-medium text-ink-2">{count}</span> entries
        </p>
      </div>
      {Object.entries(other).map(([currency,o])=><p key={currency} className="mt-2 text-xs text-ink-2">{money(o.settled,currency)} settled · {money(o.pending,currency)} pending</p>)}
      <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-sunken" role="img" aria-label={`${Math.round(share * 100)}% settled`}>
        <span className="h-full bg-ok transition-[width] duration-700 ease-out" style={{ width: `${share * 100}%` }} />
        <span className="h-full bg-warn/70 transition-[width] duration-700 ease-out" style={{ width: `${all > 0 ? (1 - share) * 100 : 0}%` }} />
      </div>
    </section>
  );
}

async function readJson(res: Response) {
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(String(body.error ?? `The server answered ${res.status}.`));
  return body;
}

export function MoneyLedger() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "quickpay" | "conference">("all");
  const [q, setQ] = useState("");
  const [matching, setMatching] = useState<Entry | null>(null);
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch("/api/organizer/quickpay/ledger?limit=120");
      const body = (await res.json().catch(() => ({}))) as { entries?: Entry[]; error?: string };
      if (!res.ok) throw new Error(body.error ?? `The server answered ${res.status}.`);
      setEntries(body.entries ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read the ledger.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return entries.filter((e) => {
      if (filter !== "all" && e.kind !== filter) return false;
      if (!needle) return true;
      return [e.title, e.payer, e.reference, e.utr, e.channel].filter(Boolean).some((v) => String(v).toLowerCase().includes(needle));
    });
  }, [entries, filter, q]);

  const totals = useMemo(() => {
    const settled = entries.filter((e) => e.status === "confirmed" || e.status === "paid");
    const pending = entries.filter((e) => e.status === "pending" && e.bankState!=="cancelled" && e.bankState!=="failed");
    const other:Record<string,{settled:number;pending:number}>={};
    for(const e of settled.filter(e=>e.currency!=="INR")) (other[e.currency]??={settled:0,pending:0}).settled+=e.amount;
    for(const e of pending.filter(e=>e.currency!=="INR")) (other[e.currency]??={settled:0,pending:0}).pending+=e.amount;
    return {
      other,
      settled: settled.filter(e=>e.currency==="INR").reduce((n, e) => n + e.amount, 0),
      pending: pending.filter(e=>e.currency==="INR").reduce((n, e) => n + e.amount, 0),
      count: entries.length,
    };
  }, [entries]);

  const exportCsv = async () => {
    setExporting(true);
    try {
      const res = await fetch("/api/organizer/quickpay/ledger.csv");
      if (!res.ok) throw new Error(`The server answered ${res.status}.`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `scholarvault-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success("Ledger exported", { description: `${entries.length} rows` });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not build the file.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <LedgerTotals settled={totals.settled} pending={totals.pending} count={totals.count} loading={loading} other={totals.other} />

      <div className="flex flex-wrap items-center gap-2">
        <Seg
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: "Everything" },
            { value: "quickpay", label: "QuickPay" },
            { value: "conference", label: "Conference" },
          ]}
        />
        <div className="relative min-w-0 basis-full sm:basis-auto sm:flex-1 sm:max-w-64">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 z-10 size-3.5 -translate-y-1/2 text-ink-3" />
          <Input value={q} onValueChange={setQ} placeholder="Search person, UTR or reference" className="pl-8" size="sm" />
        </div>
        <div className="ml-auto flex items-center gap-1">
          <Hint label="Read the payments again">
            <Button size="sm" variant="ghost" onClick={() => void load()} aria-label="Refresh">
              <RefreshCw />
            </Button>
          </Hint>
          <Button size="sm" variant="outline" onClick={() => void exportCsv()} disabled={exporting}>
            {exporting ? <Loader2 className="animate-spin" /> : <Download />} CSV
          </Button>
        </div>
      </div>

      {error ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-bad/30 bg-bad-wash/50 p-3 text-[13px] text-bad">
          <CircleAlert className="mt-0.5 size-4 shrink-0" />
          <div>
            <p className="font-medium">Could not read the ledger</p>
            <p className="text-xs text-bad/80">{error}</p>
          </div>
        </div>
      ) : loading ? (
        <div className="grid gap-2" aria-label="Reading payments" aria-busy>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-14 animate-pulse rounded-xl border border-line bg-surface" style={{ animationDelay: `${i * 110}ms` }} />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <div className="rounded-xl border border-line bg-surface p-8 text-center">
          <Wallet className="mx-auto size-6 text-ink-3" />
          <p className="mt-2 text-[14px] font-semibold text-ink">Nothing here yet</p>
          <p className="text-xs text-ink-3">Payments appear as soon as a link is paid or a registration is settled.</p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {byDay(shown).map((day) => (
            <section key={day.key} aria-label={day.label}>
              <div className="sticky top-14 z-10 mb-1.5 flex items-center justify-between gap-2 bg-paper/85 py-1 backdrop-blur-sm">
                <span className="rounded-full border border-line bg-surface px-2.5 py-0.5 text-[11px] font-medium text-ink-2 shadow-card">{day.label}</span>
                <span className="num text-[11px] text-ink-3">
                  {Object.entries(day.total).map(([c,n])=>money(n,c)).join(" + ") || "—"} · {day.rows.length} {day.rows.length === 1 ? "payment" : "payments"}
                </span>
              </div>
              <ul className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
                {day.rows.map((e) => {
                  const canMatch = e.kind === "quickpay" && !e.matched && (e.bankState ? e.bankState==="confirmed" : e.status==="pending");
                  const settled = e.status === "confirmed" || e.status === "paid";
                  return (
                    <li key={`${e.kind}-${e.id}`} className="border-b border-line last:border-0">
                      <SwipeRow
                        end={canMatch ? { label: "Match", icon: <Link2 />, tone: "bg-brand text-white", onRun: () => setMatching(e) } : undefined}
                      >
                        <div className="flex items-center gap-3 px-3 py-2.5">
                          <span
                            className={cn(
                              "grid size-9 shrink-0 place-items-center rounded-full [&_svg]:size-4",
                              e.kind === "quickpay" ? "bg-brand-wash text-brand-ink" : "bg-sunken text-ink-2",
                            )}
                            aria-label={e.kind === "quickpay" ? "QuickPay" : "Gateway"}
                          >
                            {e.kind === "quickpay" ? <Link2 /> : <Landmark />}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[13px] font-medium text-ink">{e.title}</p>
                            <p className="truncate text-[11px] text-ink-3">
                              {[e.payer, e.channel, e.utr ? `UTR ${e.utr}` : e.reference].filter(Boolean).join(" · ") || "—"}
                            </p>
                          </div>
                          <div className="shrink-0 text-right">
                            <p className={cn("num text-[13.5px] font-semibold", settled ? "text-ink" : "text-ink-2")}>
                              {settled ? "+" : ""}
                              {money(e.amount,e.currency)}
                            </p>
                            <p className="flex items-center justify-end gap-1 text-[10.5px] capitalize text-ink-3">
                              <span className={cn("size-1.5 rounded-full", DOT[e.status] ?? "bg-ink-3")} />
                              {e.matched?"Matched":e.bankState==="verification"?"Verifying":e.bankState??e.status}
                            </p>
                          </div>
                          {canMatch && (
                            <Button size="xs" variant="outline" className="pointer-coarse:hidden" onClick={() => setMatching(e)}>
                              <Link2 /> Match
                            </Button>
                          )}
                        </div>
                      </SwipeRow>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      <p className="text-[11px] leading-relaxed text-ink-3">
        QuickPay payments and conference gateway payments, newest first. Matching a pending payment marks the registration paid and confirms the
        payment.<span className="pointer-fine:hidden"> Swipe a pending payment left to match it.</span>
      </p>

      <MatchSheet entry={matching} onOpenChange={(o) => !o && setMatching(null)} onMatched={() => void load()} />
    </div>
  );
}

/* ── match a payment to a registration ────────────────────── */

function MatchSheet({ entry, onOpenChange, onMatched }: { entry: Entry | null; onOpenChange: (o: boolean) => void; onMatched: () => void }) {
  const [rows, setRows] = useState<Unpaid[]>([]);
  const [loading, setLoading] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [utr, setUtr] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!entry) return;
    setPicked(null);
    setUtr(entry.utr ?? "");
    setError(null);
    setLoading(true);
    fetch("/api/organizer/quickpay/unpaid?limit=60")
      .then(readJson)
      .then((b) => setRows((b.rows as Unpaid[]) ?? []))
      .catch((e) => setError(e instanceof Error ? e.message : "Could not read registrations."))
      .finally(() => setLoading(false));
  }, [entry]);

  if (!entry) return null;

  const confirm = async () => {
    if (!picked) return setError("Pick the registration this payment settles.");
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/organizer/quickpay/ledger/match", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transactionId: entry.id, registrationId: picked, utr }),
      });
      const out = await readJson(res);
      toast.success("Matched", { description: `${out.registrationNumber ?? "Registration"} marked paid` });
      onMatched();
      onOpenChange(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "That did not work.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={Boolean(entry)} onOpenChange={onOpenChange}>
      <SheetPopup showCloseButton={false} className="max-w-[540px] bg-surface">
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
            <div className="min-w-0">
              <h2 className="text-[15px] font-semibold tracking-tight text-ink">Match this payment</h2>
              <p className="mt-0.5 truncate text-xs text-ink-3">
                {money(entry.amount,entry.currency)} · {entry.payer ?? "unknown payer"} · {entry.utr ? `UTR ${entry.utr}` : entry.reference ?? "no reference"}
              </p>
            </div>
            <SheetClose render={<button type="button" aria-label="Close" className="grid size-8 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-sunken" />}>
              <X className="size-4" />
            </SheetClose>
          </div>

          <div className="flex flex-col gap-3 px-5 py-4">
            <Input label="UTR or reference" value={utr} onValueChange={setUtr} placeholder="From the bank statement" size="sm" />

            <p className="text-[13px] font-medium text-ink">Which registration does it settle?</p>
            {loading ? (
              <div className="flex items-center gap-2 rounded-lg border border-line p-4 text-sm text-ink-3">
                <Loader2 className="size-4 animate-spin" /> Reading registrations…
              </div>
            ) : rows.length === 0 ? (
              <p className="rounded-lg border border-line bg-paper p-4 text-xs text-ink-3">
                No registration is waiting for money. Everyone is either paid or waived.
              </p>
            ) : (
              <ul className="max-h-72 overflow-y-auto rounded-lg border border-line">
                {rows.map((r) => (
                  <li key={r.id} className="border-b border-line last:border-0">
                    <button
                      type="button"
                      onClick={() => setPicked(r.id)}
                      aria-pressed={picked === r.id}
                      className={cn("flex w-full items-center gap-3 px-3 py-2.5 text-left", picked === r.id ? "bg-brand-wash/60" : "hover:bg-sunken/50")}
                    >
                      <span className={cn("grid size-4 shrink-0 place-items-center rounded-full border", picked === r.id ? "border-brand bg-brand text-paper" : "border-line-strong")}>
                        {picked === r.id && <Check className="size-3" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12px] font-medium text-ink">{r.name ?? r.number}</span>
                        <span className="block truncate font-mono text-[10px] text-ink-3">{r.number}</span>
                      </span>
                      <span className="num shrink-0 text-[12px] font-semibold text-ink">{money(r.amountDue,r.currency)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {error && (
              <p className="flex items-start gap-1.5 rounded-lg bg-bad-wash px-2.5 py-2 text-xs text-bad">
                <CircleAlert className="mt-0.5 size-3.5 shrink-0" /> {error}
              </p>
            )}

            <p className="text-[11px] leading-relaxed text-ink-3">
              This writes a paid row in the payments table, marks the registration paid and confirms the transaction. It cannot be undone from here.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 border-t border-line bg-paper/70 px-5 py-3">
          <SheetClose render={<Button variant="ghost" size="sm" />}>Cancel</SheetClose>
          <Button size="sm" className="ml-auto" onClick={() => void confirm()} disabled={busy || !picked}>
            {busy ? <Loader2 className="animate-spin" /> : <Check />} Confirm match
          </Button>
        </div>
      </SheetPopup>
    </Sheet>
  );
}
