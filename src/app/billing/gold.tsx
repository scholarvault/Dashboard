/**
 * Gold in one tap (17 Dec 2026). Anything Gold-only calls openGold("Ask a reviewer") and this sheet rises (a bottom
 * sheet on phones, a dialog on a computer): what Gold adds, the price in the visitor's currency, monthly or yearly,
 * and one button that goes straight to Dodo's checkout (POST /api/billing/dodo/gold). Dodo comes back to the same
 * screen with ?gold=return; production's webhook turns the account to Gold, and GoldReturn says so when it lands.
 *
 * Mounted once in the app shell (<GoldSheet />). Pieces: coss Dialog and Button, Lucide icons, Hairline toast.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Crown, Gift, Loader2 } from "lucide-react";
import { Dialog, DialogDescription, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/components/hairline/toast-stack";
import { cn } from "@/lib/utils";
import { useMe, usePost } from "@/app/api";
import { useGift } from "@/app/gift/FestivalGift";
import { rememberAnalyticsCheckout } from "@/lib/analytics";

export const GOLD_PRICES = { INR: { monthly: 599, yearly: 5990 }, USD: { monthly: 12, yearly: 99 } } as const;
type Currency = keyof typeof GOLD_PRICES;
const money = (n: number, c: Currency) => new Intl.NumberFormat("en-IN", { style: "currency", currency: c, minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 }).format(n);

/** What Gold adds, in the plan's own terms (the plan-limits table). */
const PERKS = [
  "1,000 Ask AI credits a month (Free has 100)",
  "Unlimited conference audits (Free has 3 a month)",
  "A human reviewer on any conference, and the evidence PDF",
  "Weekly alerts when a watched verdict changes",
  "The integrity check reads your whole paper",
  "500 MB in your Vault",
];

/* ── open it from anywhere ─────────────────────────────────── */
let state: { currency?:Currency; open: boolean; reason: string | null } = { open: false, reason: null };
const listeners = new Set<() => void>();
const set = (next: typeof state) => {
  state = next;
  listeners.forEach((l) => l());
};
export const openGold = (reason?: string, currency?:Currency) => set({ open: true, currency, reason: reason ?? null });
const useGoldState = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => state, () => state);

export function GoldSheet() {
  const s = useGoldState();
  const me = useMe();
  const post = usePost();
  const [period, setPeriod] = useState<"monthly" | "yearly">("monthly");
  const [busy, setBusy] = useState(false);
  const currency: Currency = s.currency ?? (me.data?.currency === "USD" ? "USD" : "INR");
  const price = GOLD_PRICES[currency];
  const availability = me.data?.goldCheckout?.[currency];
  const ready = availability?.[period] === true;
  const saving = Math.round((1 - price.yearly / (price.monthly * 12)) * 100);
  // The festival gift (17 Dec 2026): its percentage off, when checkout can apply it (worker/gift.ts).
  const gift = useGift().data?.gift;
  const off = gift && !gift.used && gift.ready ? gift.percent : 0;
  const pay = (n: number) => (off ? Math.round(n * (100 - off)) / 100 : n);

  const buy = async () => {
    if (!ready || busy) return;
    setBusy(true);
    try {
      const r = await post<{ url?: string; sessionId?:string; error?: string }>("/billing/dodo/gold", { period, currency, expectedDiscount: off, back: location.pathname + location.search });
      if (!r.url) throw new Error(r.error ?? "The checkout didn't open.");
      rememberAnalyticsCheckout(r.sessionId);
      window.location.href = r.url;
    } catch (e) {
      setBusy(false);
      toast.error("The checkout didn't open", { description: e instanceof Error ? e.message : "Try again in a moment." });
    }
  };

  return (
    <Dialog open={s.open} onOpenChange={(open) => set({ ...state, open })}>
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-ink text-[#f1d27a] shadow-card dark:bg-[#2a2317] dark:text-[#f1d27a]">
              <Crown className="size-5" />
            </span>
            <div className="min-w-0">
              <DialogTitle>{s.reason ? `${s.reason} is part of Gold` : "ScholarVault Gold"}</DialogTitle>
              <DialogDescription>Choose monthly or yearly billing. Your plan renews automatically until you cancel.</DialogDescription>
            </div>
          </div>
        </DialogHeader>
        <DialogPanel className="flex flex-col gap-4">
          {off > 0 && (
            <p className="flex items-center gap-2 rounded-xl bg-[#fbf3dc] px-3 py-2 text-[13px] font-medium text-[#6b4a0e] dark:bg-[#2a2317] dark:text-[#f1d27a]">
              <Gift className="size-4 shrink-0" aria-hidden /> {off}% off your first payment through {new Date(`${gift!.until}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "long" })}.
            </p>
          )}
          <ul className="flex flex-col gap-2">
            {PERKS.map((p) => (
              <li key={p} className="flex items-start gap-2.5 text-[13.5px] leading-snug text-ink">
                <Check className="mt-0.5 size-4 shrink-0 text-ok" />
                {p}
              </li>
            ))}
          </ul>

          <div role="radiogroup" aria-label="Billing" className="grid grid-cols-2 gap-2">
            {(["monthly", "yearly"] as const).map((p) => (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={period === p}
                onClick={() => setPeriod(p)}
                className={cn("flex flex-col items-start rounded-xl border px-3 py-2.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/50", period === p ? "border-ink bg-sunken" : "border-line-strong hover:bg-sunken/60")}
              >
                <span className="text-[12px] font-medium text-ink-2">{p === "monthly" ? "Monthly" : "Yearly"}</span>
                <span className="num text-[17px] font-semibold text-ink">
                  {off > 0 && <s className="mr-1 text-[12px] font-normal text-ink-3">{money(price[p], currency)}</s>}
                  {money(pay(price[p]), currency)}
                  <span className="text-[12px] font-normal text-ink-3">{off ? (p === 'monthly' ? ' first month' : ' first year') : p === 'monthly' ? ' / month' : ' / year'}</span>
                </span>
                {availability?.[p] === false ? <span className="text-[11px] text-ink-2">Currently unavailable</span> :
                  p === "yearly" && <span className="text-[11px] font-medium text-ok">{saving}% less than monthly</span>}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void buy()}
            disabled={busy || !ready}
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-ink text-[15px] font-semibold text-paper transition-opacity disabled:opacity-70"
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Crown className="size-4 text-[#f1d27a]" />}
            {busy ? "Opening the secure checkout…" : !ready ? "Checkout unavailable" : `Get Gold · ${money(pay(price[period]), currency)}`}
          </button>
          <p className="text-center text-[11.5px] leading-relaxed text-ink-3">
            {off > 0 && <>Renews at {money(price[period], currency)} {period === "monthly" ? "per month" : "per year"}. </>}Dodo shows any applicable tax before payment. Cancel any time to stop renewal.
          </p>
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}

/**
 * Back from Dodo (?gold=return): the payment is confirmed by Dodo's webhook a few seconds later, so the account is
 * re-read until it says Gold (up to a minute), then a welcome. The marker leaves the address either way.
 */
export function GoldReturn() {
  const me = useMe();
  const qc = useQueryClient();
  const [waiting, setWaiting] = useState(() => typeof location !== "undefined" && new URLSearchParams(location.search).get("gold") === "return");
  const gold = ["gold", "institution"].includes(String(me.data?.plan ?? "").toLowerCase());
  // Take the marker out of the address once.
  useEffect(() => {
    if (!waiting) return;
    const u = new URL(location.href);
    u.searchParams.delete("gold");
    history.replaceState(history.state, "", u.pathname + u.search + u.hash);
  }, [waiting]);
  // Re-read the account every 3 s until it says Gold, for a minute at most.
  useEffect(() => {
    if (!waiting || gold) return;
    toast.loading("Confirming your payment…", { id: "gold-return", description: "This takes a few seconds." });
    let n = 0;
    const t = window.setInterval(() => {
      n++;
      void qc.invalidateQueries({ queryKey: ["me"] });
      if (n >= 20) {
        window.clearInterval(t);
        setWaiting(false);
        toast.info("Your payment is still being confirmed", { id: "gold-return", description: "Gold switches on as soon as Dodo confirms it. Your plan page shows it." });
      }
    }, 3000);
    return () => window.clearInterval(t);
  }, [waiting, gold, qc]);
  useEffect(() => {
    if (!waiting || !gold) return;
    setWaiting(false);
    toast.success("Welcome to Gold", { id: "gold-return", description: "Everything Gold is open now." });
  }, [waiting, gold]);
  return null;
}
