/**
 * Plan and credits (user menu → Plan and credits, or the plan card in the
 * sidebar). Sample: the viewer is on Gold, matching the sidebar card
 * (1,200 of 2,000 credits left, renews 1 Jan).
 *
 *   hero      the Gold membership card (tilts, flips) beside Hairline's
 *             Subscription (period, usage, receipts, pause and cancel),
 *             under a Magic UI border beam
 *   figures   BoardUI stat cards with sparklines; React Bits Count Up
 *   where     Hairline spending ring (by tool, opens into parts) and the
 *             bencho context meter (one dot per 10 credits)
 *   when      bencho stacked bars (day / week) and Hairline compare bars
 *   limits    Hairline usage limits and usage meter, BoardUI progress
 *   plans     Hairline pricing plans (₹ or $), production's prices and rows
 *   yearly    bencho slide to confirm, off while payments are off
 *
 * One sample month runs through all of it: 800 credits used from 1 to 7
 * Dec (Checks 460, Writing 190, Ask AI 150), so every figure agrees.
 *
 * Nothing here takes a payment. With real data on, Gold is paid on Dodo
 * Payments' own checkout and switches on only after the signed webhook;
 * ScholarVault never sees or keeps card details.
 */
import { useState } from "react";
import { BookOpenCheck, Gift, PenLine, ShieldCheck, Sparkles, WalletCards } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { MemberCard } from "@/components/fx/member-card";
import { BorderBeam } from "@/components/magicui/border-beam";
import CountUp from "@/components/reactbits/count-up";
import { StatCards, type Stat } from "@/components/boardui/stat-cards";
import { ProgressBar } from "@/components/boardui/progress";
import { Subscription } from "@/components/hairline/subscription";
import { PricingPlans, type PricingPlan } from "@/components/hairline/pricing-plans";
import { UsageLimits } from "@/components/hairline/usage-limits";
import { UsageMeter } from "@/components/hairline/usage-meter";
import { SpendingRing } from "@/components/hairline/spending-ring";
import { CompareBars } from "@/components/hairline/compare-bars";
import { StackedBars, type StackedBar } from "@/components/bencho/StackedBars";
import { ContextMeter } from "@/components/bencho/ContextMeter";
import { SlideConfirm } from "@/components/bencho/SlideConfirm";
import { cn } from "@/lib/utils";
import { useDemo } from "@/app/demo";
import { useProfile } from "@/app/profile/profile";
import { REWARD, SAMPLE_INVITES } from "@/app/refer/refer";

/* Production's GOLD_PRICES. Pricing plans wants yearly as a monthly rate. */
const PRICES = { INR: { monthly: 599, yearly: 5999 }, USD: { monthly: 12, yearly: 99 } } as const;
type Currency = keyof typeof PRICES;
const money = (n: number, c: Currency) => new Intl.NumberFormat("en-IN", { style: "currency", currency: c, maximumFractionDigits: 0 }).format(n);

const OFF = "Payments are off in this version. With real data on, Gold is paid on Dodo Payments' own checkout.";

const ALLOWANCE = 2000;
const TOOLS = ["Checks", "Writing", "Ask AI"];

/* 1 to 7 Dec, credits per tool a day: [Checks, Writing, Ask AI]. */
const DAYS: [string, number[]][] = [
  ["1 Dec", [40, 30, 20]],
  ["2 Dec", [105, 20, 25]],
  ["3 Dec", [120, 40, 20]],
  ["4 Dec", [40, 30, 25]],
  ["5 Dec", [60, 30, 30]],
  ["6 Dec", [50, 25, 20]],
  ["7 Dec", [45, 15, 10]],
];
const WEEKS: [string, number[]][] = [
  ["3 Nov", [300, 120, 90]],
  ["10 Nov", [420, 160, 110]],
  ["17 Nov", [260, 100, 80]],
  ["24 Nov", [180, 60, 40]],
  ["1 Dec", [460, 190, 150]],
];
const sum = (a: number[]) => a.reduce((s, v) => s + v, 0);
const byTool = TOOLS.map((_, k) => sum(DAYS.map(([, v]) => v[k])));
const USED = sum(byTool);
const LEFT = ALLOWANCE - USED;
const leftAfter = DAYS.map((_, i) => ALLOWANCE - sum(DAYS.slice(0, i + 1).map(([, v]) => sum(v))));
const toBars = (rows: [string, number[]][], week = false): StackedBar[] => rows.map(([d, vals]) => ({ vals, label: week ? `Week of ${d}` : d, short: d }));
/* The same seven days of November, for the comparison. */
const LAST_MONTH = [380, 210, 95];

const SPEND = [
  { id: "checks", label: "Checks", value: byTool[0], children: [
    { id: "conference", label: "Conference check", value: 200 },
    { id: "integrity", label: "Integrity check", value: 180 },
    { id: "citation", label: "Citation audit", value: 80 },
  ] },
  { id: "writing", label: "Writing", value: byTool[1], children: [
    { id: "abstract", label: "Abstract polish", value: 110 },
    { id: "studio", label: "Manuscript Studio", value: 80 },
  ] },
  { id: "ask", label: "Ask AI", value: byTool[2] },
];

const RECEIPTS = [
  { id: "r3", date: "2026-12-01", amount: 599, status: "paid" as const },
  { id: "r2", date: "2026-11-01", amount: 599, status: "paid" as const },
  { id: "r1", date: "2026-10-01", amount: 599, status: "paid" as const },
];

/* Production's Free and Gold comparison, as each plan's list. */
const plansFor = (c: Currency): PricingPlan[] => [
  {
    id: "free",
    name: "Free",
    description: "Core research tools, with standard usage.",
    price: { monthly: 0, yearly: 0 },
    features: ["Standard daily and monthly usage", "Refreshes automatically", "Core research tools", "Research Vault included"],
  },
  {
    id: "gold",
    name: "Gold",
    description: "More usage and the evidence tools.",
    price: { monthly: PRICES[c].monthly, yearly: PRICES[c].yearly / 12 },
    featured: true,
    badge: "Your plan",
    features: ["Increased daily and monthly usage", "Refreshes automatically", "Research evidence tools", "Deep conference check and evidence reports", "Increased Research Vault access"],
  },
];

export function BillingPage() {
  const [demo] = useDemo();
  const profile = useProfile();
  const [currency, setCurrency] = useState<Currency>("INR");
  const rewarded = SAMPLE_INVITES.filter((i) => i.stage === "rewarded").length;
  const fromInvites = rewarded * REWARD;

  if (!demo)
    return (
      <div className="mx-auto flex max-w-md flex-col items-center rounded-2xl border border-dashed border-line px-6 py-14 text-center">
        <WalletCards className="size-5 text-ink-3" />
        <p className="mt-2 text-[14px] font-semibold text-ink">Your plan and credits appear here</p>
        <p className="mt-1 text-[12.5px] text-ink-3">They come from your account once real data is on. Turn on sample data to try the page.</p>
      </div>
    );

  const stats: Stat[] = [
    { label: "Credits left", value: LEFT.toLocaleString("en-IN"), series: leftAfter, seriesLabels: DAYS.map(([d]) => d) },
    { label: "Used this month", value: USED.toLocaleString("en-IN"), delta: `${Math.round((USED / sum(LAST_MONTH) - 1) * 100)}%`, tone: "flat", trend: "up", series: DAYS.map(([, v]) => sum(v)), seriesLabels: DAYS.map(([d]) => d) },
    { label: "Checks", value: byTool[0].toLocaleString("en-IN"), delta: `${Math.round((byTool[0] / LAST_MONTH[0] - 1) * 100)}%`, tone: "flat", trend: "up", series: DAYS.map(([, v]) => v[0]), seriesLabels: DAYS.map(([d]) => d) },
    { label: "Writing and Ask AI", value: (byTool[1] + byTool[2]).toLocaleString("en-IN"), delta: `${Math.round(((byTool[1] + byTool[2]) / (LAST_MONTH[1] + LAST_MONTH[2]) - 1) * 100)}%`, tone: "flat", trend: "up", series: DAYS.map(([, v]) => v[1] + v[2]), seriesLabels: DAYS.map(([d]) => d) },
  ];

  return (
    <div className="flex flex-col gap-4">
      {/* Plan */}
      <section className="relative overflow-hidden rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5">
        <BorderBeam size={120} duration={9} colorFrom="#d9a441" colorTo="#f4efe4" borderWidth={1.5} />
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
          <div className="flex w-full flex-col gap-4 lg:w-[360px] lg:shrink-0">
            <MemberCard
              plan="Gold"
              name={(profile.printName || "Shyam R").toUpperCase()}
              number="SV 2025 0418"
              since="03/25"
              renews="01/27"
              back={
                <span className="flex flex-col gap-1.5">
                  <span className="text-[10px] uppercase tracking-[.14em] text-[#f4efe4]/55">Gold includes</span>
                  <span>Increased daily and monthly usage</span>
                  <span>Research evidence tools and deep conference checks</span>
                  <span>More room in your Research Vault</span>
                  <span className="mt-1 text-[10.5px] text-[#f4efe4]/55">Not a payment card. Payments run on Dodo Payments' checkout.</span>
                </span>
              }
            />
            <div className="flex items-end justify-between gap-3 px-1">
              <div>
                <p className="text-[11px] text-ink-3">Credits left this month</p>
                <p className="text-[30px] font-semibold leading-none tracking-tight text-ink tabular-nums">
                  <CountUp from={ALLOWANCE} to={LEFT} separator="," duration={1.4} trigger="view" />
                </p>
              </div>
              <span className="rounded-full bg-sunken px-2 py-0.5 text-[10.5px] font-medium text-ink-3">Sample</span>
            </div>
            <UsageMeter className="[&_.font-mono]:font-sans" used={USED} limit={ALLOWANCE} unit="credits" label="Used of included" resetAt={new Date("2027-01-01T00:00:00+05:30")} />
          </div>
          <div className="min-w-0 flex-1 [&>section]:max-w-none">
            <Subscription
              plan={{ name: "Gold", price: PRICES.INR.monthly, interval: "month" }}
              status="active"
              periodStart="2026-12-01"
              periodEnd="2027-01-01"
              usage={[{ id: "credits", label: "Credits", used: USED, limit: ALLOWANCE, unit: "credits" }]}
              invoices={RECEIPTS}
              onChangePlan={() => document.getElementById("plans")?.scrollIntoView({ behavior: "smooth", block: "start" })}
              onPause={async () => { throw new Error(OFF); }}
              onCancel={async () => { throw new Error(OFF); }}
              currency="INR"
              locale="en-IN"
            />
          </div>
        </div>
      </section>

      {/* Figures */}
      <Section title="This month at a glance" note="Sample · 1 to 7 Dec · point at a chart to read a day">
        <StatCards stats={stats} />
      </Section>

      {/* Where and when */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Section title="Where your credits went" note="Open a slice to see its parts">
          <div className="flex justify-center py-1">
            <SpendingRing data={SPEND} label="Used since 1 Dec" format={{ maximumFractionDigits: 0 }} locales="en-IN" size={220} legend />
          </div>
        </Section>
        <Section title="Your month as dots" note="One dot is 10 credits">
          <div className="flex justify-center py-1">
            <ContextMeter
              style="Field"
              title="Credits this month"
              parts={TOOLS.map((name, k) => ({ name, k: byTool[k] / 10 }))}
              window={ALLOWANCE / 10}
              fmt={(k) => `${(k * 10).toLocaleString("en-IN")}`}
              ofLabel={`of ${ALLOWANCE.toLocaleString("en-IN")} credits`}
            />
          </div>
        </Section>
        <Section title="Day by day" note="Point at a bar for its parts">
          <div className="flex justify-center py-1">
            <StackedBars colour="Mono" title="Credits used" unit="credits" series={TOOLS} datasets={{ Day: toBars(DAYS), Week: toBars(WEEKS, true) }} />
          </div>
        </Section>
        <Section title="Against last month" note="The same seven days of November">
          <CompareBars
            title="Credits by tool"
            currentLabel="1 to 7 Dec"
            previousLabel="1 to 7 Nov"
            data={TOOLS.map((t, k) => ({ key: t, label: t, current: byTool[k], previous: LAST_MONTH[k] }))}
            format={{ maximumFractionDigits: 0 }}
            locales="en-IN"
          />
        </Section>
      </div>

      {/* Limits */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <Section title="Your limits" note="Checks and AI tools use credits; reading and sharing don't">
          <UsageLimits
            plan="Gold"
            defaultOpen
            locales="en-IN"
            limits={[
              { id: "today", label: "Today", used: DAYS[DAYS.length - 1][1].reduce((a, b) => a + b, 0), limit: 300, resetsAt: new Date("2026-12-08T00:00:00+05:30") },
              { id: "month", label: "This month", used: USED, limit: ALLOWANCE, resetsAt: new Date("2027-01-01T00:00:00+05:30") },
            ]}
          />
        </Section>
        <Section title="Invites" note={`+${fromInvites} so far · ${REWARD} for each verified colleague`}>
          <div className="flex flex-col gap-4">
            {SAMPLE_INVITES.map((inv) => (
              <ProgressBar key={inv.id} label={inv.who} value={["joined", "verified", "paper", "rewarded"].indexOf(inv.stage) + 1} max={4} valueText={inv.stage === "rewarded" ? `+${REWARD}` : "On the way"} size="sm" trackClassName={inv.stage === "rewarded" ? "text-ok" : undefined} />
            ))}
            <Link to="/$space/$page" params={{ space: "research", page: "invite" }} className="flex items-center gap-2 rounded-xl bg-sunken/70 px-3 py-2.5 text-[12px] text-ink-2 transition-colors hover:bg-sunken">
              <Gift className="size-4 shrink-0 text-ink-3" />
              <span className="min-w-0 flex-1">
                <b className="font-medium text-ink">Invite a colleague</b> for {REWARD} more credits.
              </span>
            </Link>
          </div>
        </Section>
      </div>

      {/* Plans */}
      <section id="plans" className="scroll-mt-20 rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-semibold text-ink">Free and Gold</h2>
            <p className="text-[11px] text-ink-3">Yearly Gold is {money(PRICES[currency].yearly, currency)}, about {Math.round((1 - PRICES[currency].yearly / (PRICES[currency].monthly * 12)) * 100)}% less over a year.</p>
          </div>
          <div className="flex gap-0.5 rounded-lg bg-sunken p-0.5" role="radiogroup" aria-label="Currency">
            {(["INR", "USD"] as const).map((c) => (
              <button key={c} type="button" role="radio" aria-checked={currency === c} onClick={() => setCurrency(c)} className={cn("rounded-md px-2.5 py-1 text-[11.5px] font-medium text-ink-3 transition-colors", currency === c && "bg-surface text-ink shadow-sm")}>
                {c === "INR" ? "₹ Rupees" : "$ Dollars"}
              </button>
            ))}
          </div>
        </div>
        <PricingPlans
          key={currency}
          plans={plansFor(currency)}
          currentPlanId="gold"
          currency={currency}
          locale="en-IN"
          onCheckout={async () => { throw new Error(OFF); }}
        />
      </section>

      {/* Yearly and extra credits */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Section title="Switch to yearly" note={`${money(PRICES.INR.yearly, "INR")} a year instead of ${money(PRICES.INR.monthly * 12, "INR")}`}>
          <div className="flex flex-col items-center gap-2 py-2">
            <SlideConfirm label="Slide to switch to yearly" doneLabel="Switched" disabled />
            <p className="text-center text-[11px] text-ink-3">{OFF} The switch opens there once it's on.</p>
          </div>
        </Section>
        <Section title="Extra credits" note="Coming next">
          <ul className="flex flex-col gap-2.5 text-[12px] text-ink-2">
            <Point icon={ShieldCheck} tone="text-ok">Credits stay on the server. Only confirmed payments add them.</Point>
            <Point icon={WalletCards}>We never see or keep your card. The payment provider does.</Point>
            <Point icon={BookOpenCheck}>Until then, your included usage refreshes each month and Gold raises it.</Point>
            <Point icon={PenLine}>For a university or a team, write to us from Help for a group plan.</Point>
            <Point icon={Sparkles}>Invites add {REWARD} credits at a time.</Point>
          </ul>
        </Section>
      </div>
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
