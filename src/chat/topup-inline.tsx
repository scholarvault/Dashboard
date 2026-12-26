/**
 * Out of credits, in the thread (13 Dec 2026). When /api/chat answers 402 no_credits, this card takes the place of
 * the answer: where the month stands (Hairline `usage-meter`), the packs from /api/credits as selectable cards (price
 * per credit worked out from the live packs), and the same purchase call as Plan and credits
 * (POST /api/billing/dodo/checkout → Dodo's hosted checkout, in a new tab so the thread stays). Phones slide to pay
 * (bencho `SlideConfirm`), desktop has one button, as on the Plan page.
 *
 * While the checkout tab is open the card waits: it re-reads the wallet when you come back to the tab and every few
 * seconds, then offers to review your question (`onCredits`). Nothing here takes a payment.
 */
import {GoldChoice} from "./gold-choice";
import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Check, Coins, Loader2, RotateCcw, ShieldCheck } from "lucide-react";
import { UsageMeter } from "@/components/hairline/usage-meter";
import { SlideConfirm } from "@/components/bencho/SlideConfirm";
import { Button } from "@/components/ui/button";
import { usePost } from "@/app/api";
import { rememberAnalyticsCheckout } from "@/lib/analytics";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import type { Pack, Wallet } from "./credits";

import { packOrder, packPrice } from "@/app/billing/pack-price";
const resetDate = (periodStart: string) => {
  const [y, m] = periodStart.split("-").map(Number);
  return new Date(Date.UTC(y, m, 1));
};

export function TopUpInline({
  wallet,
  packs,
  paymentsReady,
  cost,
  refresh,
  onCredits,
}: {
  wallet: Wallet | null;
  packs: Pack[];
  paymentsReady: boolean;
  /** The shared credit quote for the waiting question. */
  cost: number;
  /** Re-reads the wallet; resolves with the fresh one. */
  refresh: () => Promise<Wallet | null>;
  /** Review the waiting question before spending credits. */
  onCredits: () => void;
}) {
  const post = usePost();
  const reduce = useReducedMotion();
  const best = [...packs].sort((a, b) => (a.price ?? a.priceInr) / a.credits - (b.price ?? b.priceInr) / b.credits)[0];
  const [pick, setPick] = useState<string | null>(packs.find((p) => p.id === "research"&&p.ready)?.id ?? packs.find(p=>p.ready)?.id ?? null);
  const [phase, setPhase] = useState<"choose" | "opening" | "waiting" | "landed">("choose");
  const [error, setError] = useState<string | null>(null);
  const done = useRef(false);
  const chosen = packs.find((p) => p.id === pick) ?? packs.find(p=>p.ready) ?? null;
  const total = wallet ? wallet.granted + wallet.purchased : 0;
  const used = wallet ? Math.max(0, total - wallet.remaining) : 0;
  const [checking, setChecking] = useState(false);
  const worst = packs.length ? Math.max(...packs.map((p) => (p.price ?? p.priceInr) / p.credits)) : 0;

  // The wallet hook also refreshes on focus after a purchase in another tab.
  useEffect(() => {
    if (wallet && wallet.remaining >= cost) {
      if(!done.current) haptic("success");
      done.current=true;
      setPhase("landed");
    } else if(phase==="landed"){
      done.current=false;
      setPhase("choose");
    }
  },[wallet,cost,phase]);

  useEffect(() => {
    if(phase!=="waiting") return;
    const id=window.setInterval(()=>void refresh(),5000);
    const end=window.setTimeout(()=>window.clearInterval(id),15*60_000);
    return ()=>{window.clearInterval(id);window.clearTimeout(end)};
  },[phase,refresh]);

  const buy = async (pack: Pack) => {
    setError(null);
    setPhase("opening");
    // Opened first, in the tap, so a popup blocker lets it through; pointed at the checkout once it exists.
    const tab = window.open("", "_blank");
    try {
      const res = await post<{ url?: string | null; sessionId?:string; error?: string }>("/billing/dodo/checkout", packOrder(pack));
      if (!res.url) throw new Error(res.error ?? "Checkout did not open.");
      rememberAnalyticsCheckout(res.sessionId);
      if (tab) {tab.opener=null;tab.location.href = res.url;}
      else window.location.assign(res.url);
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
          <p className="text-[14px] font-semibold text-ink">{phase === "landed" ? "Credits available" : "This answer needs " + cost + (cost === 1 ? " credit" : " credits")}</p>
          <p role="status" className="mt-0.5 text-[12px] leading-snug text-ink-3">
            {phase === "landed" ? "Review your question before sending."
              : !wallet ? checking ? "Checking your balance…" : "Your balance is unavailable. Your question is still here."
              : "You have " + wallet.remaining.toLocaleString("en-IN") + (wallet.remaining === 1 ? " credit left." : " credits left.") +
                (wallet.periodStart && Number.isFinite(Date.parse(wallet.periodStart)) ? " Monthly credits reset on " + resetDate(wallet.periodStart).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) + "." : "")}
          </p>
        </div>
        {wallet && total > 0 && <UsageMeter used={used} limit={total} unit="credits" label={phase === "landed" ? "Credits added" : "Credits used"} lowAt={0.2} />}
        {!wallet && phase === "choose" && (
          <Button type="button" size="sm" variant="outline" disabled={checking} onClick={async () => {
            setChecking(true);
            try { await refresh(); } finally { setChecking(false); }
          }}><RotateCcw /> Check balance</Button>
        )}

        {phase === "landed" ? (
          <Button size="sm" onClick={onCredits}><Check className="size-4"/>Review question</Button>
        ) : phase === "waiting" ? (
          <div className="flex flex-col gap-2 rounded-xl bg-sunken/60 px-3 py-2.5">
            <p className="flex items-center gap-2 text-[12.5px] text-ink">
              <Loader2 className="size-3.5 shrink-0 animate-spin text-ink-3" /> Finish paying in the checkout tab. Return here to review your question.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => void refresh()}>
                <RotateCcw /> I've paid, check now
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setPhase("choose")}>
                Pick another pack
              </Button>
            </div>
          </div>
        ) : !wallet && !packs.length ? null : (
          <>
            <p className="text-xs font-medium text-ink-2">One-time packs · Unused credits carry over</p>
            <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Credit packs">
              {packs.map((p) => {
                const per = (p.price ?? p.priceInr) / p.credits;
                const saving = worst > 0 ? Math.round((1 - per / worst) * 100) : 0;
                const on = p.id === chosen?.id;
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
                      <span className="num block text-[14px] font-semibold text-ink">{packPrice(p)}</span>
                      <span className="num block text-[10.5px] text-ink-3">
                        {`${packPrice(p,true)}/credit`}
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
                    {phase === "opening" ? "Opening checkout" : `Continue to checkout · ${packPrice(chosen)}`}
                  </Button>
                </div>
                <div className="flex justify-center pointer-fine:hidden">
                  <SlideConfirm
                    key={chosen.id}
                    width={Math.min(300, typeof window === "undefined" ? 300 : window.innerWidth - 80)}
                    label={`Slide to checkout · ${packPrice(chosen)}`}
                    doneLabel="Opening checkout"
                    disabled={!chosen.ready || !paymentsReady || phase === "opening"}
                    onConfirm={() => (haptic("success"), void buy(chosen))}
                  />
                </div>
              </>
            )}
            {error && <p className="text-[11.5px] text-bad">{error}</p>}
            {!paymentsReady && <p className="rounded-lg bg-warn-wash/60 px-3 py-2 text-[11.5px] text-warn">Payments are not switched on yet, so packs can't be bought here today.</p>}
            <GoldChoice disabled={phase==="opening"}/>
          </>
        )}
      </div>
      {phase !== "landed" && packs.length > 0 && (
        <p className="flex items-center gap-1.5 border-t border-line bg-sunken/40 px-3.5 py-2 text-[10.5px] text-ink-3">
          <ShieldCheck className="size-3.5 shrink-0 text-ok" /> Paid on Dodo Payments' checkout. Credits are added after payment is confirmed.
        </p>
      )}
    </motion.div>
  );
}
