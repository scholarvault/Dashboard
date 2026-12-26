/**
 * Plan and credits, read from the account.
 *
 * Nothing on this page is typed in: the wallet comes from /api/credits, the
 * plan and member-since from /api/me, and what the credits bought from
 * /api/credits/usage. A section with no data yet says what will fill it and
 * offers the one step that fills it, so a new account sees a next move
 * rather than a blank.
 *
 * The sample version (BillingPage's demo path) stays as the design reference;
 * this is the same layout with real numbers and honest gaps.
 */
import { openGold } from "./gold";
import { useEffect, useRef, useState } from "react";
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import { Link } from "@tanstack/react-router";
import { ArrowDown, Check, Coins, Gift, RefreshCw, ShieldCheck, Sparkles, WalletCards } from "lucide-react";
import { MemberCard } from "@/components/fx/member-card";
import { BorderBeam } from "@/components/magicui/border-beam";
import { StatCards, type Stat } from "@/components/boardui/stat-cards";
import { PricingPlans, type PricingPlan } from "@/components/hairline/pricing-plans";
import { SpendingRing } from "@/components/hairline/spending-ring";
import { UsageMeter } from "@/components/hairline/usage-meter";
import { StackedBars, type StackedBar } from "@/components/bencho/StackedBars";
import { ContextMeter } from "@/components/bencho/ContextMeter";
import { EmptyState } from "@/components/hairline/empty-state";
import { NumberRoll } from "@/components/hairline/number-roll";
import { SlideConfirm } from "@/components/bencho/SlideConfirm";
import { haptic } from "@/lib/haptics";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AiMark } from "@/components/brand/ai-mark";
import { useCredits, useCreditUsage, useMe, usePost, type CreditPack } from "@/app/api";
import { REWARD } from "@/app/refer/refer";

import { rememberAnalyticsCheckout } from "@/lib/analytics";
import { packOrder, packPrice } from "./pack-price";
const PRICES = { INR: { monthly: 599, yearly: 5990 }, USD: { monthly: 12, yearly: 99 } } as const;
type Currency = keyof typeof PRICES;
const money = (n: number, c: Currency) => new Intl.NumberFormat("en-IN", { style: "currency", currency: c, maximumFractionDigits: 0 }).format(n);

const MODE_LABEL: Record<string, string> = {
  ask: "Ask AI",
  review: "Literature review",
  cite: "Cite",
  integrity: "Integrity check",
  venue: "Venue check",
};
const modeLabel = (m: string) => MODE_LABEL[m] ?? m.charAt(0).toUpperCase() + m.slice(1);

/** The first of next month, in India's day, from a period start like 2026-12-01. */
function nextReset(periodStart: string): Date {
  const [y, m] = periodStart.split("-").map(Number);
  return new Date(Date.UTC(y, m, 1));
}
const shortDate = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
const monthYear = (iso: string) => {
  const d = new Date(iso);
  return `${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getFullYear()).slice(2)}`;
};

const plansFor = (c: Currency, current: string): PricingPlan[] => [
  {
    id: "free",
    name: "Free",
    description: "Core research tools, with standard usage.",
    price: { monthly: 0, yearly: 0 },
    features: ["100 monthly credits + 150 in the sign-up month for new Free accounts", "3 conference audits a month", "Integrity check on the first part of a paper", "Research Vault, 200 MB"],
  },
  {
    id: "gold",
    name: "Gold",
    description: "More usage and the evidence tools.",
    price: { monthly: PRICES[c].monthly, yearly: PRICES[c].yearly / 12 },
    featured: current === "gold",
    badge: current === "gold" ? "Your plan" : undefined,
    features: ["1,000 Ask AI credits a month", "Unlimited conference audits", "Evidence PDF, watch alerts and a human reviewer", "Integrity check on the full paper", "Research Vault, 500 MB"],
  },
];

export function RealBillingPage() {
  const me = useMe();
  const credits = useCredits();
  const usage = useCreditUsage();
  const post = usePost();
  const [overrideCurrency, setCurrency] = useState<Currency>();
  const currency = overrideCurrency ?? (me.data?.currency==="USD" ? "USD":"INR");
  const [buying, setBuying] = useState<string | null>(null);
  const [buyError, setBuyError] = useState<string | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  // Arriving from the sidebar's "Top up": the packs render once the wallet is in, so scroll then.
  const ready = Boolean(credits.data?.wallet);
  useEffect(() => {
    if (ready && window.location.hash === "#packs") document.getElementById("packs")?.scrollIntoView({ block: "start" });
  }, [ready]);

  if (credits.live && credits.isLoading)
    return (
      <div className="flex flex-col gap-4" aria-busy="true">
        <div className="h-[268px] animate-pulse rounded-2xl border border-line bg-surface" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl border border-line bg-surface" />
          ))}
        </div>
      </div>
    );

  if (credits.error)
    return (
      <div className="mx-auto flex max-w-md flex-col items-center rounded-2xl border border-line bg-surface px-6 py-12 text-center shadow-card">
        <RefreshCw className="size-5 text-ink-3" />
        <p className="mt-2 text-[14px] font-semibold text-ink">Your plan did not load</p>
        <p className="mt-1 text-[12.5px] text-ink-3">Nothing was lost. The account service did not answer: {credits.error.message}</p>
        <Button size="sm" variant="outline" className="mt-4" onClick={() => window.location.reload()}>
          Try again
        </Button>
      </div>
    );

  const w = credits.data?.wallet;
  if (!w)
    return (
      <div className="rounded-2xl border border-line bg-surface py-6 shadow-card">
        <EmptyState
          scene="inbox"
          title="Your plan appears here"
          description="Sign in and your credits, plan and usage show on this page."
          secondaryAction={{ label: "Go to sign in", href: "/sign-in" }}
        />
      </div>
    );

  const plan = (me.data?.plan ?? "free").toLowerCase();
  const planName = plan.charAt(0).toUpperCase() + plan.slice(1);
  const total = Math.max(1, w.granted + w.purchased);
  const left = Math.max(0, w.remaining);
  const used = Math.max(0, w.used);
  const reset = nextReset(w.periodStart);
  const thisMonth = usage.data?.thisMonth ?? { credits: 0, paise: 0, turns: 0 };
  const lastMonth = usage.data?.lastMonth ?? { credits: 0, paise: 0, turns: 0 };
  const modes = usage.data?.modes ?? [];
  const days = usage.data?.days ?? [];
  const hasUsage = thisMonth.credits > 0;
  const checks = me.data?.checks ?? 0;
  const since = me.data?.since ?? null;

  /* Credits left after each day, oldest first, for the sparkline. */
  let running = total;
  const leftAfter = days.map((d) => {
    running -= d.credits;
    return Math.max(0, running);
  });

  const stats: Stat[] = [
    { label: "Credits left", value: left.toLocaleString("en-IN"), series: leftAfter.length ? leftAfter : undefined, seriesLabels: days.map((d) => d.date) },
    {
      label: "Used this month",
      value: used.toLocaleString("en-IN"),
      delta: lastMonth.credits > 0 ? `${Math.round((thisMonth.credits / lastMonth.credits - 1) * 100)}%` : undefined,
      tone: "flat",
      trend: "up",
      series: days.map((d) => d.credits),
      seriesLabels: days.map((d) => d.date),
    },
    { label: "Ask AI turns", value: thisMonth.turns.toLocaleString("en-IN"), caption: lastMonth.turns > 0 ? `${lastMonth.turns} last month` : undefined },
    { label: "Checks, all time", value: checks.toLocaleString("en-IN"), caption: "Conference and integrity checks" },
  ];

  const bars: StackedBar[] = days.map((d) => ({ vals: [d.credits], label: d.date, short: String(Number(d.date.slice(8, 10))) }));

  const buy = async (pack: CreditPack) => {
    setBuyError(null);
    setBuying(pack.id);
    try {
      const res = await post<{ url?: string | null; sessionId?:string; error?: string }>("/billing/dodo/checkout", packOrder(pack));
      if (!res.url) throw new Error(res.error ?? "Checkout did not open.");
      rememberAnalyticsCheckout(res.sessionId);
      window.location.href = res.url;
    } catch (e) {
      setBuyError(e instanceof Error ? e.message : "Checkout did not open.");
    } finally {
      setBuying(null);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Plan and credits, one panel: who you are on the left, what you have left on the right. */}
      <section className="relative overflow-hidden rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5">
        <BorderBeam size={120} duration={9} colorFrom="#d9a441" colorTo="#f4efe4" borderWidth={1.5} />
        <div className="grid gap-5 lg:grid-cols-[340px_minmax(0,1fr)] lg:items-stretch">
          <div className="flex flex-col gap-3">
            <MemberCard
              plan={planName}
              name={(me.data?.name ?? "Your account").toUpperCase()}
              number={`SV ${(me.data?.userId ?? "").slice(-6).toUpperCase()}`}
              since={since ? monthYear(since) : "-"}
              renews={monthYear(reset.toISOString())}
              back={
                <span className="flex flex-col gap-1.5">
                  <span className="text-[10px] uppercase tracking-[.14em] text-[#f4efe4]/55">{planName} includes</span>
                  <span>{plan === "gold" ? "Increased daily and monthly usage" : "Standard daily and monthly usage"}</span>
                  <span>{plan === "gold" ? "Unlimited conference audits, the evidence PDF and a human reviewer" : "Core research tools and the Research Vault"}</span>
                  <span className="mt-1 text-[10.5px] text-[#f4efe4]/55">Not a payment card. Payments run on Dodo Payments' checkout.</span>
                </span>
              }
            />
            <div className="flex items-center justify-between gap-2 rounded-xl bg-sunken/70 px-3 py-2">
              <span className="min-w-0">
                <span className="block text-[12.5px] font-medium text-ink">{planName} plan</span>
                <span className="block truncate text-[11px] text-ink-3">{plan === "gold" ? "Gold membership" : "No charge"}{since ? ` · member since ${monthYear(since)}` : ""}</span>
              </span>
              <a href="#plans" className="tap relative shrink-0 rounded-full border border-line bg-surface px-2.5 py-1 text-[11px] font-medium text-ink-2 hover:text-ink pointer-coarse:py-2">
                Compare plans
              </a>
            </div>
          </div>
          <CreditsPanel left={left} used={used} granted={w.granted} purchased={w.purchased} total={total} reset={reset} />
        </div>
      </section>

      {/* Figures */}
      <Section title="This month at a glance" note={`Since ${shortDate(new Date(w.periodStart))} · resets ${shortDate(reset)}`}>
        <StatCards stats={stats} />
      </Section>

      {/* Where the credits went */}
      {hasUsage ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Section title="Where your credits went" note="Open a slice to see its parts">
            <div className="flex justify-center py-1">
              <SpendingRing
                data={modes.map((m) => ({ id: m.mode, label: modeLabel(m.mode), value: m.credits }))}
                label="Used this month"
                format={{ maximumFractionDigits: 0 }}
                locales="en-IN"
                size={220}
                legend
              />
            </div>
          </Section>
          <Section title="Your month as dots" note="One dot is one credit">
            <div className="flex justify-center py-1">
              <ContextMeter
                style="Field"
                title="Credits this month"
                parts={modes.map((m) => ({ name: modeLabel(m.mode), k: m.credits }))}
                window={total}
                fmt={(k) => `${k.toLocaleString("en-IN")}`}
                ofLabel={`of ${total.toLocaleString("en-IN")} credits`}
              />
            </div>
          </Section>
          <Section title="Day by day" note="Point at a bar for its credits">
            <div className="flex justify-center py-1">
              <StackedBars colour="Mono" title="Credits used" unit="credits" series={["Credits"]} datasets={{ Day: bars }} />
            </div>
          </Section>
          <Section title="Against last month" note={lastMonth.credits > 0 ? `${lastMonth.credits} credits last month` : "No usage last month"}>
            <div className="flex flex-col items-center gap-3 py-6 text-center">
              <p className="text-[34px] font-semibold leading-none tracking-tight text-ink tabular-nums">{thisMonth.credits.toLocaleString("en-IN")}</p>
              <p className="text-[12px] text-ink-3">
                {lastMonth.credits > 0 ? `${thisMonth.credits >= lastMonth.credits ? "Up" : "Down"} from ${lastMonth.credits.toLocaleString("en-IN")} last month` : "This is your first month with usage."}
              </p>
            </div>
          </Section>
        </div>
      ) : (
        <Section title="Where your credits went" note="Nothing used yet this month">
          <EmptyState
            scene="chart"
            title="No credits used yet this month"
            description={`You have ${left.toLocaleString("en-IN")} credits ready. Your first Ask AI question or check starts this chart.`}
            secondaryAction={{ label: "Open Ask AI", href: "/research/ask" }}
          />
        </Section>
      )}

      {/* Invites */}
      <Link
        to="/$space/$page"
        params={{ space: "research", page: "invite" }}
        className="group flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 shadow-card transition-[transform,border-color] hover:-translate-y-px hover:border-line-strong"
      >
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-wash text-brand-ink">
          <Gift className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-medium text-ink">Invite a colleague, get {REWARD} credits</span>
          <span className="block text-[11.5px] text-ink-3">Added to your month once they join through your link and verify their email.</span>
        </span>
        <span className="shrink-0 text-[11.5px] font-medium text-ink-2 transition-transform group-hover:translate-x-0.5">Invite</span>
      </Link>

      {/* Top up: pick a pack, then confirm. Phones slide to pay; desktop has one clear button. */}
      <section id="packs" className="scroll-mt-20 rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
          <div>
            <h2 className="text-[15px] font-semibold text-ink">Top up credits</h2>
            <p className="text-[11.5px] text-ink-3">Purchased credits carry over and are used after monthly credits. Prices follow your account currency.</p>
          </div>
          <span className="text-[11px] text-ink-3">{credits.data?.paymentsReady ? "Paid on Dodo Payments' checkout" : "Payments are not switched on yet"}</span>
        </div>
        <PackPicker packs={credits.data?.packs ?? []} pick={pick} onPick={(id) => (haptic("select"), setPick(id))} />
        {(() => {
          const chosen = (credits.data?.packs ?? []).find((p) => p.id === pick);
          if (!chosen) return <p className="mt-4 text-center text-[11.5px] text-ink-3">{credits.data?.paymentsReady ? "Pick a pack to continue." : "Top-ups are unavailable. Your monthly credits still work."}</p>;
          return (
            <div className="sv-ticket-in mt-4 flex flex-col items-center gap-3 rounded-xl border border-line bg-paper p-3 sm:flex-row sm:justify-between">
              <p className="text-center text-[12.5px] text-ink-2 sm:text-left">
                <span className="font-medium text-ink">{chosen.label}</span> · <span className="num">{chosen.credits.toLocaleString("en-IN")}</span> credits ·{" "}
                <span className="num font-semibold text-ink">{packPrice(chosen)}</span>
              </p>
              <div className="pointer-coarse:hidden">
                <Button size="sm" disabled={!chosen.ready || buying !== null} onClick={() => buy(chosen)}>
                  <Coins />
                  {buying === chosen.id ? "Opening checkout" : `Continue to checkout · ${packPrice(chosen)}`}
                </Button>
              </div>
              <div className="pointer-fine:hidden">
                <SlideConfirm
                  key={chosen.id}
                  width={300}
                  label={`Slide to pay ${packPrice(chosen)}`}
                  doneLabel="Opening checkout"
                  disabled={!chosen.ready || buying !== null}
                  onConfirm={() => (haptic("select"), void buy(chosen))}
                />
              </div>
            </div>
          );
        })()}
        {buyError && <p className="mt-2 text-[11.5px] text-bad">{buyError}</p>}
        <ul className="mt-4 grid gap-2 text-[12px] text-ink-2 sm:grid-cols-3">
          <Point icon={ShieldCheck} tone="text-ok">Only a confirmed payment adds credits.</Point>
          <Point icon={WalletCards}>We never see or keep your card.</Point>
          <Point icon={Sparkles}>Included credits refresh on the first.</Point>
        </ul>
      </section>

      {/* Plans */}
      <section id="plans" className="scroll-mt-20 rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-semibold text-ink">Free and Gold</h2>
            <p className="text-[11px] text-ink-3">
              Yearly Gold is {money(PRICES[currency].yearly, currency)}, about {Math.round((1 - PRICES[currency].yearly / (PRICES[currency].monthly * 12)) * 100)}% less over a year.
            </p>
          </div>
          <div className="flex gap-0.5 rounded-lg bg-sunken p-0.5" role="radiogroup" aria-label="Currency">
            {(["INR", "USD"] as const).map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={currency === c}
                onClick={() => setCurrency(c)}
                className={cn("rounded-md px-2.5 py-1 text-[11.5px] font-medium text-ink-3 transition-colors", currency === c && "bg-surface text-ink shadow-sm")}
              >
                {c === "INR" ? "₹ Rupees" : "$ Dollars"}
              </button>
            ))}
          </div>
        </div>
        <PricingPlans
          key={currency}
          plans={plansFor(currency, plan)}
          currentPlanId={plan}
          currency={currency}
          locale="en-IN"
          onCheckout={async () => openGold(undefined,currency)}
        />
      </section>
    </div>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="min-w-0 rounded-2xl border border-line bg-surface p-4 shadow-card">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
        {note && <span className="text-[11px] text-ink-3">{note}</span>}
      </div>
      {children}
    </section>
  );
}

function Point({ icon: I, tone, children }: { icon: React.ComponentType<{ className?: string }>; tone?: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-2">
      <I className={cn("mt-0.5 size-4 shrink-0", tone ?? "text-ink-3")} />
      <span>{children}</span>
    </li>
  );
}

/* ── credits panel ────────────────────────────────────────── */

/** Credits left as a half-dial, the reset countdown, and one split bar of where this month's credits stand. */
function CreditsPanel({ left, used, granted, purchased, total, reset }: { left: number; used: number; granted: number; purchased: number; total: number; reset: Date }) {
  const reduce = useReducedMotion();
  const frac = Math.max(0, Math.min(1, left / total));
  const daysToReset = Math.max(0, Math.ceil((reset.getTime() - Date.now()) / 86_400_000));
  const low = frac <= 0.2;
  const includedLeft = Math.max(0, Math.min(granted, left - purchased));
  const boughtLeft = Math.max(0, left - includedLeft);
  const parts = [
    { key: "used", label: "Included used", n: used, note: `of ${granted.toLocaleString("en-IN")} this month` },
    { key: "included", label: "Included left", n: includedLeft, note: `back on ${shortDate(reset)}` },
    { key: "bought", label: "Pack credits", n: boughtLeft, note: boughtLeft > 0 ? "never expire" : "none bought" },
  ];
  const toPacks = () => {
    haptic("tap");
    document.getElementById("packs")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  return (
    <div className="flex min-w-0 flex-col rounded-2xl border border-line bg-paper p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-medium uppercase tracking-wide text-ink-3">Credits</p>
        <span className={cn("rounded-full px-2 py-0.5 text-[10.5px] font-medium", low ? "bg-warn-wash text-warn" : "bg-surface text-ink-2 shadow-card")}>
          Resets in {daysToReset} day{daysToReset === 1 ? "" : "s"} · {shortDate(reset)}
        </span>
      </div>

      <div className="relative mx-auto mt-2 w-full max-w-[300px]">
        <svg viewBox="0 0 240 132" className="w-full" role="img" aria-label={`${left} of ${total} credits left`}>
          <path d="M 20 120 A 100 100 0 0 1 220 120" fill="none" stroke="var(--color-line)" strokeWidth="14" strokeLinecap="round" />
          <motion.path
            d="M 20 120 A 100 100 0 0 1 220 120"
            fill="none"
            stroke={low ? "var(--color-warn)" : "var(--color-ink)"}
            strokeWidth="14"
            strokeLinecap="round"
            initial={{ pathLength: reduce ? frac : 0 }}
            animate={{ pathLength: frac }}
            transition={{ duration: reduce ? 0 : 1.1, ease: [0.2, 0.8, 0.2, 1] }}
          />
          {Array.from({ length: 11 }, (_, i) => {
            const a = Math.PI - (i / 10) * Math.PI;
            const x1 = 120 + Math.cos(a) * 84, y1 = 120 - Math.sin(a) * 84;
            const x2 = 120 + Math.cos(a) * (i % 5 === 0 ? 76 : 80), y2 = 120 - Math.sin(a) * (i % 5 === 0 ? 76 : 80);
            return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="var(--color-line-strong)" strokeWidth={i % 5 === 0 ? 1.5 : 1} />;
          })}
        </svg>
        <div className="absolute inset-x-0 bottom-0 flex flex-col items-center">
          <p className="text-[38px] font-semibold leading-none tracking-tight text-ink">
            <NumberRoll value={left} from={total} locales="en-IN" className="num" />
          </p>
          <p className="mt-1 text-[11.5px] text-ink-3">
            of <span className="num">{total.toLocaleString("en-IN")}</span> left this month
          </p>
        </div>
      </div>

      {/* This month as usage (Hairline UsageMeter, bar): spent against included plus pack credits; Top up opens in when low or out. */}
      <UsageMeter
        className="mt-4"
        used={total - left}
        limit={total}
        unit="credits"
        label="Used this month"
        resetAt={reset}
        locales="en-IN"
        onUpgrade={toPacks}
        upgradeLabel="Top up"
      />
      <ul className="mt-3 grid grid-cols-3 gap-2 border-t border-line pt-3">
        {parts.map((p) => (
          <li key={p.key} className="min-w-0">
            <p className="truncate text-[10.5px] text-ink-3">{p.label}</p>
            <p className="num text-[14px] font-semibold text-ink">{p.n.toLocaleString("en-IN")}</p>
            <p className="truncate text-[10.5px] text-ink-3">{p.note}</p>
          </li>
        ))}
      </ul>

      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          size="sm"
          className="flex-1"
          onClick={toPacks}
        >
          <ArrowDown /> Top up credits
        </Button>
        <Button size="sm" variant="outline" className="flex-1" render={<Link to="/$space/$page" params={{ space: "research", page: "ask" }} />}>
          <AiMark className="size-4" /> Use them in Ask AI
        </Button>
      </div>
      {low && <p className="mt-2 text-[11px] text-warn">Running low. A top-up lasts beyond the reset; included credits come back on {shortDate(reset)}.</p>}
    </div>
  );
}

/* ── packs ────────────────────────────────────────────────── */

/** The packs as cards you choose between. Price per credit and the saving against the smallest pack are worked out
 *  from the live pack list, so they stay true if prices change. The best rate carries a border beam. */
function PackPicker({ packs, pick, onPick }: { packs: CreditPack[]; pick: string | null; onPick: (id: string) => void }) {
  if (!packs.length) return <p className="text-[12px] text-ink-3">No packs are on sale right now.</p>;
  const rate = (p: CreditPack) => (p.price ?? p.priceInr) / Math.max(1, p.credits);
  const base = Math.max(...packs.map(rate));
  const best = packs.reduce((a, b) => (rate(b) < rate(a) ? b : a));
  return (
    <div role="radiogroup" aria-label="Credit packs" className="grid gap-3 sm:grid-cols-3">
      {packs.map((p) => {
        const save = Math.round((1 - rate(p) / base) * 100);
        return <PackCard key={p.id} pack={p} on={pick === p.id} best={p.id === best.id && packs.length > 1} save={save} onPick={() => onPick(p.id)} />;
      })}
    </div>
  );
}

function PackCard({ pack: p, on, best, save, onPick }: { pack: CreditPack; on: boolean; best: boolean; save: number; onPick: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  const reduce = useReducedMotion();
  const [fine, setFine] = useState(false);
  useEffect(() => setFine(window.matchMedia("(pointer: fine)").matches), []);
  /* A small tilt toward the pointer on desktop. Phones get a press instead. */
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const rx = useSpring(useTransform(my, [-0.5, 0.5], [5, -5]), { stiffness: 260, damping: 22 });
  const ry = useSpring(useTransform(mx, [-0.5, 0.5], [-6, 6]), { stiffness: 260, damping: 22 });
  const tilt = fine && !reduce;
  return (
    <motion.button
      ref={ref}
      type="button"
      role="radio"
      aria-checked={on}
      disabled={!p.ready}
      onClick={onPick}
      onPointerMove={(e) => {
        if (!tilt || !ref.current) return;
        const r = ref.current.getBoundingClientRect();
        mx.set((e.clientX - r.left) / r.width - 0.5);
        my.set((e.clientY - r.top) / r.height - 0.5);
      }}
      onPointerLeave={() => (mx.set(0), my.set(0))}
      whileTap={{ scale: 0.98 }}
      style={tilt ? { rotateX: rx, rotateY: ry, transformPerspective: 700 } : undefined}
      className={cn(
        "relative flex flex-col overflow-hidden rounded-2xl border p-4 text-left transition-[border-color,box-shadow,background-color] disabled:opacity-50",
        on ? "border-ink bg-surface shadow-md ring-1 ring-ink" : "border-line bg-paper hover:border-line-strong",
      )}
    >
      {best && <BorderBeam size={90} duration={7} colorFrom="#d9a441" colorTo="#f4efe4" borderWidth={1.5} />}
      <span className="flex items-center justify-between gap-2">
        <span className="text-[12.5px] font-medium text-ink-2">{p.label}</span>
        {best ? (
          <span className="rounded-full bg-brand-wash px-2 py-0.5 text-[10px] font-semibold text-brand-ink">Best value</span>
        ) : save > 0 ? (
          <span className="rounded-full bg-ok-wash px-2 py-0.5 text-[10px] font-medium text-ok">Save {save}%</span>
        ) : null}
      </span>
      <span className="mt-3 flex items-baseline gap-1.5">
        <span className="num text-[28px] font-semibold leading-none tracking-tight text-ink">{p.credits.toLocaleString("en-IN")}</span>
        <span className="text-[11.5px] text-ink-3">credits</span>
      </span>
      <span className="mt-1 text-[11.5px] leading-relaxed text-ink-3">{p.note}</span>
      <span className="mt-4 flex items-end justify-between gap-2 border-t border-dashed border-line pt-3">
        <span>
          <span className="num block text-[17px] font-semibold text-ink">{packPrice(p)}</span>
          <span className="num block text-[10.5px] text-ink-3">{packPrice(p,true)} a credit</span>
        </span>
        <span className={cn("grid size-6 place-items-center rounded-full border transition-colors", on ? "border-ink bg-ink text-paper" : "border-line-strong text-transparent")}>
          <Check className="size-3.5" />
        </span>
      </span>
    </motion.button>
  );
}
