import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, CircleAlert, RefreshCw, Search, ShoppingCart } from "lucide-react";
import { useMe, useTokenGetter } from "@/app/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/hairline/input";
import { cn } from "@/lib/utils";

type Attempt = {
  id: string;
  email?: string | null;
  product?: string | null;
  plan?: string | null;
  currency?: string | null;
  amount?: number | null;
  amountMinor?: number | null;
  status: string;
  createdAt: string;
  environment?: string | null;
  notifiedAt?: string | null;
};
type LegacyAttempt = { id: string; email: string | null; product: string; status: string; createdAt: string | null };
type Readout = { items: Attempt[]; counts: Record<string, number>; legacyItems: LegacyAttempt[]; legacyCount: number };

const DISPLAY: Record<string, string> = {
  initiated: "Started", checkout_open: "Checkout open", processing: "Processing",
  abandoned: "Abandoned", failed: "Failed", paid: "Completed", completed: "Completed",
  recovered: "Recovered", cancelled: "Cancelled", superseded: "Superseded",
};
const TONES: Record<string, string> = {
  initiated: "bg-ink-3", checkout_open: "bg-ink-3", processing: "bg-warn", abandoned: "bg-warn",
  failed: "bg-bad", paid: "bg-ok", completed: "bg-ok", recovered: "bg-ok",
};
const readable = (value: string) => DISPLAY[value] ?? value.replaceAll("_", " ");
const date = (value?: string | null) => {
  if (!value || Number.isNaN(Date.parse(value))) return "—";
  return new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
};
const amount = (a: Attempt) => {
  const value = a.amountMinor != null ? a.amountMinor / 100 : a.amount;
  if (value == null || !a.currency || !Number.isFinite(value)) return "—";
  try { return new Intl.NumberFormat("en-IN", { style: "currency", currency: a.currency }).format(value); }
  catch { return `${value} ${a.currency}`; }
};

export function CheckoutAttempts() {
  const me = useMe();
  const getToken = useTokenGetter();
  const params = new URLSearchParams(window.location.search);
  const selected = params.get("attempt");
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const permitted = me.live && me.data?.admin === true;
  const q = useQuery({
    queryKey: ["organizer-billing-checkouts", me.data?.userId],
    enabled: permitted,
    queryFn: async () => {
      const token = await getToken();
      const res = await fetch("/api/organizer/billing/checkout-attempts", { headers: token ? { Authorization: `Bearer ${token}` } : {}, cache: "no-store" });
      const data = await res.json().catch(() => ({})) as Readout & { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Payment attempts could not be loaded.");
      return data;
    },
  });

  const items = q.data?.items ?? [];
  const counts = q.data?.counts ?? {};
  const categories = [
    { id: "initiated", label: "Started / open", values: ["initiated", "checkout_open"] },
    { id: "processing", label: "Processing", values: ["processing"] },
    { id: "abandoned", label: "Abandoned", values: ["abandoned"] },
    { id: "failed", label: "Failed", values: ["failed"] },
    { id: "paid", label: "Completed", values: ["paid", "completed"] },
    { id: "recovered", label: "Recovered", values: ["recovered"] },
  ];
  const shown = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const allowed = filter === "initiated" ? ["initiated", "checkout_open"] : filter === "paid" ? ["paid", "completed"] : [filter];
    const rows = items.filter((a) =>
      (filter === "all" || allowed.includes(a.status)) &&
      (!needle || [a.email, a.product, a.plan, a.id].some((v) => v?.toLowerCase().includes(needle))),
    );
    return selected ? [...rows].sort((a, b) => Number(b.id === selected) - Number(a.id === selected)) : rows;
  }, [items, search, filter, selected]);

  if (!permitted) return null;
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <section className="rounded-2xl border border-line bg-surface p-4 shadow-card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-ink"><ShoppingCart className="size-4 text-brand" /><h2 className="text-sm font-semibold">Checkout attempts</h2></div>
            <p className="mt-1 max-w-xl text-[12px] text-ink-3">Gold subscriptions and AI credit packs. Quoted amounts are before tax. Conference registrations stay in their own payment desk.</p>
          </div>
          <Button variant="outline" size="sm" onClick={() => void q.refetch()} disabled={q.isFetching}>
            <RefreshCw className={cn("size-3.5", q.isFetching && "animate-spin")} /> Refresh
          </Button>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
          {categories.map(({ id, label, values }) => (
            <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(filter === id ? "all" : id)}
              className={cn("min-w-0 rounded-xl border p-3 text-left transition-colors", filter === id ? "border-brand bg-brand/5" : "border-line bg-paper hover:bg-sunken")}>
              <p className="text-[11px] text-ink-3">{label}</p>
              <div className="mt-1 flex items-center gap-1.5"><span className={cn("size-2 rounded-full", TONES[id] ?? "bg-ink-3")} /><span className="num text-xl font-semibold text-ink">{q.isLoading || q.isError ? "—" : values.reduce((sum, status) => sum + (counts[status] ?? 0), 0)}</span></div>
            </button>
          ))}
        </div>
      </section>
      <section className="min-w-0 overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line p-3">
          <div className="flex items-center gap-2 text-[12px] font-medium text-ink">Recent activity <span className="text-ink-3">{shown.length}</span>
            {filter !== "all" && <Button size="xs" variant="ghost" onClick={() => setFilter("all")}>Clear filter</Button>}
          </div>
          <label className="relative min-w-0 sm:w-56">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-ink-3" />
            <Input className="pl-8" placeholder="Search customer or product" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search checkout attempts" />
          </label>
        </div>
        {q.isLoading ? <div role="status" className="p-8 text-center text-[12px] text-ink-3">Checking payment attempts…</div>
          : q.isError ? <div role="alert" className="flex items-center gap-2 p-5 text-[12px] text-ink-3"><CircleAlert className="size-4 shrink-0 text-bad" />{q.error instanceof Error ? q.error.message : "Unable to load checkout attempts."}</div>
          : shown.length === 0 ? <div className="p-9 text-center text-[12px] text-ink-3"><ShoppingCart className="mx-auto mb-2 size-5 text-ink-3" />{items.length ? "No matching checkout attempts." : "No checkout attempts recorded yet."}</div>
          : <ul className="divide-y divide-line">{shown.map((a) => (
            <li key={a.id} className={cn("grid min-w-0 gap-3 px-4 py-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center", selected === a.id && "bg-brand/5")}>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2"><span className="truncate text-[13px] font-medium text-ink">{a.email ?? "Account"}</span>{a.environment && <span className="rounded bg-sunken px-1.5 py-0.5 text-[10px] uppercase text-ink-3">{a.environment}</span>}</div>
                <p className="mt-0.5 break-words text-[11px] text-ink-3">{a.product ?? a.plan ?? "Checkout"} · {date(a.createdAt)}</p>
              </div>
              <span className="num text-[13px] font-medium text-ink">{amount(a)}</span>
              <div className="flex items-center justify-between gap-2 sm:justify-end">
                <span className="flex items-center gap-1.5 rounded-full bg-sunken px-2 py-1 text-[11px] text-ink-2"><span className={cn("size-1.5 rounded-full", TONES[a.status] ?? "bg-ink-3")} />{readable(a.status)}</span>
                {a.notifiedAt && <span className="flex items-center gap-1 text-[10px] text-ink-3" title={date(a.notifiedAt)}><ArrowUpRight className="size-3" />Notified</span>}
              </div>
            </li>
          ))}</ul>}
      </section>
      {q.data && (
        <section className="min-w-0 overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
          <div className="border-b border-line p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-ink">Historical checkout attempts</h2>
              <span className="num text-[12px] text-ink-3">{q.data.legacyCount ?? 0} recorded</span>
            </div>
            <p className="mt-1 text-[12px] text-ink-3">From the previous app. These records have no verified Dodo session, so they are not part of the current checkout funnel and cannot trigger recovery emails.</p>
          </div>
          {(q.data.legacyItems ?? []).length === 0 ? <p className="p-5 text-[12px] text-ink-3">No historical attempts.</p> :
            <ul className="divide-y divide-line">{q.data.legacyItems.map(a => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="break-all text-[13px] font-medium text-ink">{a.email ?? "Account"}</p>
                  <p className="mt-1 text-[11px] text-ink-3">{a.product.replaceAll("_", " ")} · {date(a.createdAt)}</p>
                </div>
                <span className="rounded-full bg-sunken px-2 py-1 text-[11px] text-ink-3">Recorded: {a.status.replaceAll("_", " ")}</span>
              </li>
            ))}</ul>}
        </section>
      )}
    </div>
  );
}
