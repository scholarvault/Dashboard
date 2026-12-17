/**
 * Out of credits, in the thread (13 Dec 2026). When /api/chat answers 402 no_credits, this card takes the place of
 * the answer: where the month stands (Hairline `usage-meter`), the packs from /api/credits as selectable cards (price
 * per credit worked out from the live packs), and the same purchase call as Plan and credits
 * (POST /api/billing/dodo/checkout → Dodo's hosted checkout, in a new tab so the thread stays). Phones slide to pay
 * (bencho `SlideConfirm`), desktop has one button, as on the Plan page.
 *
 * While the checkout tab is open the card waits: it re-reads the wallet when you come back to the tab and every few
 * seconds, and the moment the credits land it asks your question again (`onCredits`). Nothing here takes a payment.
 */
import { openGold } from "@/app/billing/gold";
import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Check, Coins, Loader2, RotateCcw, ShieldCheck } from "lucide-react";
import { UsageMeter } from "@/components/hairline/usage-meter";
import { SlideConfirm } from "@/components/bencho/SlideConfirm";
import { Button } from "@/components/ui/button";
import { usePost } from "@/app/api";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import type { Pack, Wallet } from "./credits";

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const resetDate = (periodStart: string) => {
  const [y, m] = periodStart.split("-").map(Number);
  return new Date(Date.UTC(y, m, 1));
};

export function TopUpInline({
  wallet,
  packs,
  paymentsReady,
  freePerMonth,
  cost,
  refresh,
  onCredits,
}: {
  wallet: Wallet | null;
  packs: Pack[];
  paymentsReady: boolean;
  freePerMonth: number;
  /** What the waiting question costs: 1, or 2 with files. */
  cost: number;
  /** Re-reads the wallet; resolves with the fresh one. */
  refresh: () => Promise<Wallet | null>;
  /** Credits are there: ask the question again. */
  onCredits: () => void;
}) {
  const post = usePost();
  const reduce = useReducedMotion();
  const best = [...packs].sort((a, b) => a.priceInr / a.credits - b.priceInr / b.credits)[0];
  const [pick, setPick] = useState<string | null>(packs.find((p) => p.id === "standard")?.id ?? packs[0]?.id ?? null);
  const [phase, setPhase] = useState<"choose" | "opening" | "waiting" | "landed">("choose");
  const [error, setError] = useState<string | null>(null);
  const done = useRef(false);
  const chosen = packs.find((p) => p.id === pick) ?? null;
  const total = wallet ? wallet.granted + wallet.purchased : freePerMonth;
  const used = wallet ? Math.max(0, total - wallet.remaining) : total;
  const worst = packs.length ? Math.max(...packs.map((p) => p.priceInr / p.credits)) : 0;

  // Also covers "I topped up on the Plan page in another tab": coming back here checks the wallet.
  useEffect(() => {
    let stop = false;
    const check = async () => {
      if (done.current || stop) return;
      const w = await refresh();
      if (w && w.remaining >= cost && !done.current) {
        done.current = true;
        setPhase("landed");
        haptic("success");
        window.setTimeout(onCredits, reduce ? 0 : 900);
      }
    };
    const onFocus = () => document.visibilityState === "visible" && void check();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    // Poll only while a checkout is open, for at most 15 minutes.
    const id = phase === "waiting" ? window.setInterval(check, 5000) : 0;
    const end = phase === "waiting" ? window.setTimeout(() => window.clearInterval(id), 15 * 60_000) : 0;
    return () => {
      stop = true;
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
      window.clearInterval(id);
      window.clearTimeout(end);
    };
  }, [phase, cost]); // eslint-disable-line react-hooks/exhaustive-deps

  const buy = async (pack: Pack) => {
    setError(null);
    setPhase("opening");
    // Opened first, in the tap, so a popup blocker lets it through; pointed at the checkout once it exists.
    const tab = window.open("", "_blank");
    try {
      const res = await post<{ url?: string | null; error?: string }>("/billing/dodo/checkout", { pack: pack.id });
      if (!res.url) throw new Error(res.error ?? "Checkout did not open.");
      if (tab) tab.location.href = res.url;
      else window.open(res.url, "_blank", "noopener");
      setPhase("waiting");
    } catch (e) {
      tab?.close();
      setPhase("choose");
      setError(e instanceof Error ? e.message : "Checkout did not open.");
    }
  };

  return (
    <motion.div
      initial={reduce ? false : { opacity: 0, y: 8, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.3, ease: [0.2, 0.8, 0.2, 1] }}
      className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card"
      role="region"
      aria-label="Out of credits"
    >
      <div className="flex flex-col gap-3 p-3.5 sm:p-4">
        <div>
          <p className="text-[14px] font-semibold text-ink">{phase === "landed" ? "Credits added. Asking again." : "This answer needs a credit"}</p>
          <p className="mt-0.5 text-[12px] leading-snug text-ink-3">
            {phase === "landed"
              ? "Your question is on its way."
              : `Your ${freePerMonth} free credits come back on ${resetDate(wallet?.periodStart ?? new Date().toISOString().slice(0, 10)).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}. Add a pack to keep going now; your question waits here.`}
          </p>
        </div>
        <UsageMeter used={used} limit={Math.max(1, total)} unit="credits" label={phase === "landed" ? "Credits added" : "No credits left"} resetAt={wallet ? resetDate(wallet.periodStart) : undefined} lowAt={0.2} />

        {phase === "landed" ? (
          <p className="flex items-center gap-1.5 text-[12px] font-medium text-ok">
            <Check className="size-4" /> {wallet ? `${wallet.remaining.toLocaleString("en-IN")} credits ready` : "Ready"}
          </p>
        ) : phase === "waiting" ? (
          <div className="flex flex-col gap-2 rounded-xl bg-sunken/60 px-3 py-2.5">
            <p className="flex items-center gap-2 text-[12.5px] text-ink">
              <Loader2 className="size-3.5 shrink-0 animate-spin text-ink-3" /> Finish paying in the checkout tab. Your question goes again as soon as the credits land.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => void refresh().then((w) => w && w.remaining >= cost && ((done.current = true), setPhase("landed"), onCredits()))}>
                <RotateCcw /> I've paid, check now
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setPhase("choose")}>
                Pick another pack
              </Button>
            </div>
          </div>
        ) : (
          <>
            <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Credit packs">
              {packs.map((p) => {
                const per = p.priceInr / p.credits;
                const saving = worst > 0 ? Math.round((1 - per / worst) * 100) : 0;
                const on = p.id === pick;
                return (
                  <button
                    key={p.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => (haptic("select"), setPick(p.id))}
                    className={cn(
                      "tap relative flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition-[border-color,background-color,box-shadow] sm:flex-col sm:items-start sm:gap-1",
                      on ? "border-ink bg-paper shadow-[0_0_0_1px_var(--color-ink)]" : "border-line bg-surface hover:border-line-strong",
                    )}
                  >
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink">
                        {p.label}
                        {best?.id === p.id && packs.length > 1 && <span className="rounded-full bg-brand-wash px-1.5 py-px text-[9.5px] font-semibold text-brand-ink">Best rate</span>}
                      </span>
                      <span className="num block text-[11px] text-ink-3">{p.credits.toLocaleString("en-IN")} credits</span>
                    </span>
                    <span className="text-right sm:text-left">
                      <span className="num block text-[14px] font-semibold text-ink">{inr(p.priceInr)}</span>
                      <span className="num block text-[10.5px] text-ink-3">
                        {`₹${per.toFixed(2)}/credit`}
                        {saving > 0 ? ` · save ${saving}%` : ""}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
            {!packs.length && <p className="text-[12px] text-ink-3">The packs didn't load. Plan and credits has them too.</p>}
            {chosen && (
              <>
                <div className="pointer-coarse:hidden">
                  <Button size="sm" className="w-full sm:w-auto" disabled={!chosen.ready || !paymentsReady || phase === "opening"} onClick={() => void buy(chosen)}>
                    <Coins />
                    {phase === "opening" ? "Opening checkout" : `Continue to checkout · ${inr(chosen.priceInr)}`}
                  </Button>
                </div>
                <div className="flex justify-center pointer-fine:hidden">
                  <SlideConfirm
                    key={chosen.id}
                    width={Math.min(300, typeof window === "undefined" ? 300 : window.innerWidth - 80)}
                    label={`Slide to pay ${inr(chosen.priceInr)}`}
                    doneLabel="Opening checkout"
                    disabled={!chosen.ready || !paymentsReady || phase === "opening"}
                    onConfirm={() => (haptic("success"), void buy(chosen))}
                  />
                </div>
              </>
            )}
            {error && <p className="text-[11.5px] text-bad">{error}</p>}
            {!paymentsReady && <p className="rounded-lg bg-warn-wash/60 px-3 py-2 text-[11.5px] text-warn">Payments are not switched on yet, so packs can't be bought here today.</p>}
            {/* Gold instead of packs (17 Dec 2026): 1,000 credits every month, in one tap. Free accounts only reach this card. */}
            <button type="button" onClick={() => openGold("1,000 credits a month")} className="flex items-center gap-2.5 rounded-xl bg-ink px-3 py-2.5 text-left text-[12.5px] text-[#f4efe4] transition-opacity hover:opacity-95">
              <span className="min-w-0 flex-1"><b className="text-[#f1d27a]">Or get Gold</b> · 1,000 credits every month, unlimited audits and more</span>
              <span className="shrink-0 rounded-full bg-[#f1d27a] px-2.5 py-1 text-[11.5px] font-semibold text-ink">See Gold</span>
            </button>
          </>
        )}
      </div>
      {phase !== "landed" && (
        <p className="flex items-center gap-1.5 border-t border-line bg-sunken/40 px-3.5 py-2 text-[10.5px] text-ink-3">
          <ShieldCheck className="size-3.5 shrink-0 text-ok" /> Paid on Dodo Payments' checkout. Only a confirmed payment adds credits; bought credits never expire.
        </p>
      )}
    </motion.div>
  );
}
