/** Workspace portfolios share the existing Clerk card, role switch and festival decorations. */
import type { ReactNode } from "react";
import type { Space } from "./LoginParts";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useInView, useReducedMotion } from "motion/react";
import {
  ArrowRight,
  BadgeCheck,
  CalendarClock,
  Check,
  ClipboardCheck,
  FileCheck2,
  HandCoins,
  Link2,
  Mail,
  Mic,
  Radio,
  ScanSearch,
  ShieldCheck,
  Sparkles,
  Video,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useTheme } from "@/app/theme";
import { Logo } from "@/components/brand/logo";
import { Stamp } from "@/components/hairline/stamp";
import { LiveQR } from "@/components/hairline/live-qr";
import { CardDeck } from "@/components/hairline/card-deck";

import { BRAND_ICONS } from "@/widgets/brand-icons.generated";
import { AuthCard } from "./AuthCard";
import { LoginFolio } from "./LoginFolio";
import { AccessSwitch, LiveStats, usePublicStats } from "./LoginParts";

function Brand({ dark }: { dark?: boolean }) {
  return <Logo size={32} label="wide" className={dark ? "text-[#f1ede5]" : undefined} />;
}

const rise = (d = 0) => ({ initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 }, transition: { delay: d, duration: 0.5, ease: [0.2, 0, 0, 1] as const } });

function useTick(ms: number, n: number) {
  const reduce = useReducedMotion();
  const [t, setT] = useState(reduce ? n - 1 : 0);
  useEffect(() => {
    if (reduce) return;
    const id = setInterval(() => setT((v) => (v + 1) % n), ms);
    return () => clearInterval(id);
  }, [ms, n, reduce]);
  return t;
}

function Mark({ k, className }: { k: string; className?: string }) {
  const icon = BRAND_ICONS[k];
  if (!icon) return null;
  return <svg aria-hidden viewBox={icon.viewBox} className={className} dangerouslySetInnerHTML={{ __html: icon.body }} />;
}

/* ------------------------------------------------------------------ */
/* Researcher                                                           */
/* ------------------------------------------------------------------ */

const introductions = {
  researcher: ["Research you can stand behind.", "Check a conference before you pay. Keep your papers, reviews and certificates together. Ask questions grounded in the papers you read."],
  reviewer: ["Review once. Keep the credit for good.", "Finish a review, earn a verifiable certificate and choose whether to add it to your ORCID record."],
  organizer: ["Run the whole conference from one place.", "Manage calls, reviews, decisions, letters, payments, the stage and certificates for every edition."],
};

function WorkspaceLogin({role, children}: {role: Space; children: ReactNode}) {
  const [title,description] = introductions[role];
  return (
    <div className="login-desk @container h-full overflow-auto bg-paper text-ink" data-workspace={role}>
      <div className="login-page">
        <header className="login-header">
          <Brand />
          <AccessSwitch here={role} />
        </header>
        <main className="login-main">
          <section className="login-intro">
            <h1>{title}</h1>
            <p>{description}</p>
            <LoginFolio role={role}/>
          </section>
          <section className="login-form">
            <AuthCard role={role} />
            {children}
          </section>
        </main>
      </div>
    </div>
  );
}

export function ResearcherLogin() {
  const stats = usePublicStats();
  return (
    <WorkspaceLogin role="researcher">
      <LiveStats stats={stats} keys={["conferences","checks","flagged"]} className="mt-6 empty:hidden"/>
      <div className="mt-5 flex justify-center gap-5 text-xs text-ink-3">
        <a href="https://www.scholarvault.in/legal/pricing-refund-policy" target="_blank" rel="noreferrer" className="hover:underline">Pricing</a>
        <a href="https://www.scholarvault.in/legal/privacy-policy" target="_blank" rel="noreferrer" className="hover:underline">Privacy</a>
      </div>
    </WorkspaceLogin>
  );
}

/** A review certificate, drawn like the real one: verifiable, with its QR and a seal. Sample. */
function ReviewCertificate({ className }: { className?: string }) {
  return (
    <div className={cn("relative w-[300px] rounded-xl border border-[#1f2430]/10 bg-white p-4 text-[#1f2430] shadow-float", className)}>
      <Stamp on mark="Verified" detail="Checkable by anyone" tone="success" shape="seal" position="bottom-right" size={0.3} seed="review-cert">
        <div className="pb-1">
          <p className="text-[8.5px] font-semibold uppercase tracking-[0.18em] text-[#6b6a66]">Certificate of review</p>
          <p className="mt-2 text-[15px] font-semibold leading-tight">Your name</p>
          <p className="mt-1 text-[10.5px] leading-snug text-[#4a4844]">for the papers you reviewed for a conference on ScholarVault</p>
          <div className="mt-4 flex items-center gap-2.5 pr-20">
            <LiveQR value="https://app.scholarvault.in/v" size={48} label="Verify" />
            <div className="text-[9px] leading-relaxed text-[#6b6a66]">
              <p className="font-mono">Its own number</p>
              <p>Verify at scholarvault.in/v</p>
            </div>
          </div>
        </div>
      </Stamp>
    </div>
  );
}

/** How the review lands on the reviewer's ORCID record, when they choose. Sample. */
function OrcidEntry({ className }: { className?: string }) {
  return (
    <div className={cn("w-[270px] rounded-xl border border-line bg-surface p-3 shadow-float", className)}>
      <p className="flex items-center gap-1.5 text-[11px] font-semibold text-ink">
        <Mark k="orcid" className="size-4" /> ORCID record · Peer review
      </p>
      <div className="mt-2 rounded-lg bg-sunken/70 px-2.5 py-2">
        <p className="text-[11.5px] font-medium text-ink">The conference · your reviews</p>
        <p className="text-[10.5px] text-ink-3">Added by ScholarVault, with your permission</p>
      </div>
      <p className="mt-2 flex items-center gap-1 text-[10.5px] text-ok">
        <Check className="size-3" /> Shows on your public ORCID page
      </p>
    </div>
  );
}

/** The reviewer's record as it builds up. Sample. */
function ReviewerRecord({ className }: { className?: string }) {
  const rows = ["Reviews completed", "On time", "Conferences"];
  return (
    <div className={cn("w-[230px] rounded-xl border border-line bg-surface p-3 shadow-float", className)}>
      <p className="text-[11px] font-semibold text-ink">Your reviewer record</p>
      <dl className="mt-2 flex flex-col gap-1.5">
        {rows.map((k, i) => (
          <div key={k} className="flex items-center justify-between gap-3 text-[11.5px]">
            <dt className="text-ink-3">{k}</dt>
            <dd aria-hidden className="h-1.5 rounded-full bg-sunken" style={{ width: `${[64, 48, 36][i]}px` }} />
          </div>
        ))}
      </dl>
      <p className="mt-2 text-[10px] text-ink-3">Grows with every review you finish.</p>
    </div>
  );
}

const CONNECT: { k: string; name: string; gives: string }[] = [
  { k: "orcid", name: "ORCID", gives: "Reviews to your record" },
  { k: "linkedin", name: "LinkedIn", gives: "Share a certificate" },
  { k: "google", name: "Google", gives: "One-tap sign-in" },
];

/**
 * Phones (13 Dec 2026): the three artifacts as Hairline's swipeable `card-deck`. It turns over by itself every few
 * seconds until the reader touches it, then it's theirs to throw.
 */
const ARTIFACTS = [
  { id: "certificate", title: "A certificate anyone can verify", line: "Its own number, a QR and a public check." },
  { id: "orcid", title: "On your ORCID record", line: "Added with your permission, shown on your public page." },
  { id: "record", title: "Your reviewer record", line: "Reviews, on-time rate and conferences, kept for good." },
];
function ReviewerDeck() {
  const reduce = useReducedMotion();
  const [at, setAt] = useState(ARTIFACTS[0].id);
  const [held, setHeld] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const seen = useInView(box, { amount: 0.6 });
  useEffect(() => {
    if (reduce || held || !seen) return;
    const id = setInterval(() => setAt((v) => ARTIFACTS[(ARTIFACTS.findIndex((a) => a.id === v) + 1) % ARTIFACTS.length].id), 3600);
    return () => clearInterval(id);
  }, [reduce, held, seen]);
  return (
    <div ref={box} className="pb-2" data-no-drag onPointerDown={() => setHeld(true)}>
      <CardDeck
        items={ARTIFACTS}
        value={at}
        onValueChange={(id) => (setHeld(true), setAt(id))}
        getLabel={(a) => a.title}
        label="What your reviews become"
        height={262}
        className="mx-auto max-w-[360px]"
        renderCard={(a) => (
          <div className="flex h-full flex-col bg-[#eef3ee] dark:bg-[#18201b]">
            <div className="relative grid flex-1 place-items-center overflow-hidden px-4 pt-4">
              <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(36,88,63,.07)_1px,transparent_1px),linear-gradient(to_bottom,rgba(36,88,63,.07)_1px,transparent_1px)] bg-[size:22px_22px]" />
              <div className="relative w-full max-w-[260px]">
                {a.id === "certificate" ? <ReviewCertificate className="w-full shadow-card" /> : a.id === "orcid" ? <OrcidEntry className="w-full shadow-card" /> : <ReviewerRecord className="w-full shadow-card" />}
              </div>
            </div>
            <div className="border-t border-line bg-surface px-4 py-2.5">
              <p className="text-[12.5px] font-semibold text-ink">{a.title}</p>
              <p className="text-[11.5px] leading-snug text-ink-3">{a.line}</p>
            </div>
          </div>
        )}
      />
    </div>
  );
}

export function ReviewerLogin() {
  return (
    <WorkspaceLogin role="reviewer">
      <details className="mt-4 rounded-2xl border border-line bg-surface px-4">
        <summary className="cursor-pointer py-3 text-[13px] font-medium">How reviews and recognition work</summary>
        <p className="mb-4 text-xs leading-relaxed text-ink-2">Accept your invitation and declare conflicts before opening a paper. Drafts save as you write. Submit when ready.</p>
        <ReviewerDeck />
        <p className="mt-2 text-xs text-ink-2">Connect when you sign in</p>
        <ul className="my-3 grid gap-2">
          {CONNECT.map(c=><li key={c.k} className="flex items-center gap-2 text-xs"><Mark k={c.k} className="size-4"/>{c.name}<span className="text-ink-3">{c.gives}</span></li>)}
        </ul>
      </details>
    </WorkspaceLogin>
  );
}

const EVENTS = [
  { icon: HandCoins, text: "Bank wires matched to each delegate by UTR" },
  { icon: FileCheck2, text: "Acceptance letters sent with visa pages" },
  { icon: Radio, text: "Sessions run on your own video account" },
  { icon: BadgeCheck, text: "Certificates anyone can verify" },
];

/** What runs here, one line at a time. Capabilities, not events: no invented activity. */
function OpsTicker() {
  const t = useTick(2600, EVENTS.length);
  const E = EVENTS[t];
  return (
    <div className="flex h-11 items-center gap-2.5 overflow-hidden rounded-xl border border-line dark:border-white/10 bg-surface dark:bg-white/[0.04] px-2.5">
      <span className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-ink-3 dark:text-white/40">
        <span className="size-1.5 animate-pulse rounded-full bg-[#e0a145]" /> What runs here
      </span>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.p key={t} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.3 }} className="flex min-w-0 items-center gap-2 text-[12px] text-ink-2 dark:text-white/80">
          <E.icon className="size-3.5 shrink-0 text-[#9a5c0e] dark:text-[#e0a145]" />
          <span className="truncate">{E.text}</span>
        </motion.p>
      </AnimatePresence>
    </div>
  );
}

type Benefit = { icon: typeof ScanSearch; title: string; body: string; stat?: "checks" | "certificates" };
const BENEFITS: Benefit[] = [
  { icon: ScanSearch, title: "Found by careful researchers", body: "Researchers check a conference before they submit. A verified organizer reads as genuine.", stat: "checks" },
  { icon: ClipboardCheck, title: "Screening to decision, one desk", body: "Reviewers, an AI committee for a second opinion, and your decision with the note to the author." },
  { icon: FileCheck2, title: "Letters that travel", body: "Acceptance letters with visa pages, signed by your chairs, sent with the decision." },
  { icon: HandCoins, title: "Registrations that reconcile", body: "Fees, waivers and bank wires matched to each delegate, with receipts." },
  { icon: Video, title: "Your own stage", body: "Run sessions on your Cloudflare RealtimeKit or LiveKit, or your usual meeting link." },
  { icon: BadgeCheck, title: "Certificates anyone can verify", body: "Each one has a QR and a public check; corrections and reissues are tracked.", stat: "certificates" },
];

/* ── Phones (13 Dec 2026): the steps draw themselves; the reasons play as a story, one scene each ── */

const STEPS: [typeof Mail, string, string][] = [
  [Mail, "Apply", "Three questions about your conference."],
  [ShieldCheck, "We verify you", "A person on our team checks the institution and the people."],
  [Link2, "Open your first edition", "Dates, fees and the call for papers, then share the link."],
];

/** The three steps: the rail fills step by step and the current one lights up, then it starts over. */
function StepRail() {
  const reduce = useReducedMotion();
  const dark = useTheme().shown === "dark";
  const idle = dark ? "#121110" : "#ffffff";
  const t = useTick(1800, STEPS.length + 1);
  const on = reduce ? STEPS.length - 1 : Math.min(t, STEPS.length - 1);
  return (
    <ol className="relative mt-3 flex flex-col gap-3.5">
      <span aria-hidden className="absolute bottom-3 left-[13px] top-3 w-px bg-ink/[0.06] dark:bg-white/10" />
      <motion.span
        aria-hidden
        className="absolute left-[13px] top-3 w-px origin-top bg-[#e0a145]"
        style={{ height: "calc(100% - 24px)" }}
        animate={{ scaleY: reduce ? 1 : t >= STEPS.length ? 1 : t / (STEPS.length - 1) }}
        transition={{ duration: 0.7, ease: [0.2, 0, 0, 1] }}
      />
      {STEPS.map(([Icon, title, d], i) => {
        const lit = i <= on;
        return (
          <li key={title} className="relative flex gap-3">
            <motion.span
              animate={{ scale: i === on && !reduce ? [1, 1.12, 1] : 1, backgroundColor: lit ? "#e0a145" : idle, color: lit ? "#121110" : dark ? "#e0a145" : "#9a5c0e" }}
              transition={{ duration: 0.5 }}
              className="relative grid size-7 shrink-0 place-items-center rounded-full border border-line-strong dark:border-white/15"
            >
              <Icon className="size-3.5" />
            </motion.span>
            <span className="min-w-0">
              <span className={cn("block text-[12.5px] font-medium transition-colors duration-500", lit ? "text-ink dark:text-white" : "text-ink-2 dark:text-white/60")}>{title}</span>
              <span className="block text-[11.5px] leading-snug text-ink-3 dark:text-white/50">{d}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** One small motion scene per reason: drawn from what the product does, no numbers invented. */
function Scene({ i }: { i: number }) {
  const reduce = useReducedMotion();
  const loop = (d = 0) => (reduce ? {} : { repeat: Infinity, repeatDelay: 1.2, delay: d });
  const gold = "#e0a145";
  if (i === 0)
    // Found by careful researchers: a page is scanned, then reads as verified.
    return (
      <div className="relative h-full w-full">
        {[0, 1, 2, 3].map((r) => (
          <span key={r} className="absolute left-5 h-1.5 rounded-full bg-ink/10 dark:bg-white/12" style={{ top: 22 + r * 14, width: [92, 70, 84, 56][r] }} />
        ))}
        <motion.span className="absolute left-3 h-8 w-[110px] rounded-md border" style={{ borderColor: gold, top: 14 }} animate={reduce ? {} : { y: [0, 40, 0] }} transition={{ duration: 2.4, ease: "easeInOut", ...loop() }} />
        <motion.span className="absolute right-4 top-6 flex items-center gap-1 rounded-full bg-ok/90 px-2 py-1 text-[10px] font-semibold text-white" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.9, type: "spring", stiffness: 260, damping: 16 }}>
          <BadgeCheck className="size-3" /> Verified
        </motion.span>
      </div>
    );
  if (i === 1)
    // One desk: three reviews arrive, then the decision.
    return (
      <div className="flex h-full items-center justify-center gap-2.5">
        {[0, 1, 2].map((k) => (
          <motion.span key={k} className="grid size-9 place-items-center rounded-full border border-line-strong dark:border-white/15 bg-sunken dark:bg-white/[0.06] text-[10px] text-ink-2 dark:text-white/70" initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.15 + k * 0.2 }}>
            {k === 2 ? <Sparkles className="size-3.5" style={{ color: gold }} /> : `R${k + 1}`}
          </motion.span>
        ))}
        <motion.span className="h-px w-6 bg-ink/20 dark:bg-white/25" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay: 0.8 }} />
        <motion.span className="grid size-10 place-items-center rounded-xl text-[#121110]" style={{ background: gold }} initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 1, type: "spring", stiffness: 260, damping: 15 }}>
          <Check className="size-5" />
        </motion.span>
      </div>
    );
  if (i === 2)
    // Letters that travel: the letter folds into its envelope and flies.
    return (
      <div className="relative grid h-full place-items-center">
        <motion.div className="relative h-14 w-20 rounded-md border border-line bg-white shadow-card dark:border-transparent dark:bg-[#f1ede5]" animate={reduce ? {} : { x: [0, 0, 120], y: [0, 0, -30], rotate: [0, 0, -12], opacity: [1, 1, 0] }} transition={{ duration: 2.6, times: [0, 0.6, 1], ease: "easeIn", ...loop() }}>
          <span className="absolute inset-x-2 top-2 h-1 rounded bg-[#1c1b18]/20" />
          <span className="absolute inset-x-2 top-4.5 h-1 w-10 rounded bg-[#1c1b18]/15" />
          <span className="absolute bottom-2 right-2 size-4 rounded-full border-2" style={{ borderColor: gold }} />
        </motion.div>
        <span className="absolute bottom-3 text-[10px] text-ink-3 dark:text-white/45">with the visa page</span>
      </div>
    );
  if (i === 3)
    // Registrations that reconcile: wires match their delegates one by one.
    return (
      <div className="flex h-full flex-col justify-center gap-1.5 px-5">
        {["UTR 4F2…19", "UTR 8B7…03", "UTR 1C9…77"].map((u, k) => (
          <div key={u} className="flex items-center gap-2 text-[10.5px]">
            <span className="font-mono text-ink-3 dark:text-white/55">{u}</span>
            <motion.span className="h-px flex-1 origin-left bg-ink/15 dark:bg-white/20" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay: 0.2 + k * 0.35, duration: 0.4 }} />
            <motion.span className="grid size-4 place-items-center rounded-full bg-ok text-white" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 0.55 + k * 0.35, type: "spring", stiffness: 300, damping: 15 }}>
              <Check className="size-2.5" />
            </motion.span>
          </div>
        ))}
      </div>
    );
  if (i === 4)
    // Your own stage: live, with voices moving.
    return (
      <div className="flex h-full items-center justify-center gap-4">
        <span className="flex items-center gap-1.5 rounded-full bg-red-500/15 px-2 py-1 text-[10px] font-semibold text-red-600 dark:text-red-300">
          <span className="size-1.5 animate-pulse rounded-full bg-red-400" /> Live
        </span>
        <div className="flex h-10 items-end gap-1">
          {[0, 1, 2, 3, 4, 5].map((k) => (
            <motion.span key={k} className="w-1.5 rounded-full" style={{ background: gold }} animate={reduce ? { height: 16 } : { height: [8, 30, 12, 24, 8] }} transition={{ duration: 1.1, repeat: reduce ? 0 : Infinity, delay: k * 0.12, ease: "easeInOut" }} />
          ))}
        </div>
        <Mic className="size-4 text-ink-2 dark:text-white/60" />
      </div>
    );
  // Certificates anyone can verify: the real QR component, then the seal lands.
  return (
    <div className="flex h-full items-center justify-center gap-3">
      <div className="rounded-lg bg-white p-1.5">
        <LiveQR value="https://app.scholarvault.in/v" size={56} label="Verify" />
      </div>
      <motion.span className="grid size-14 place-items-center rounded-full border-2 text-[9px] font-bold uppercase tracking-wider text-ok" style={{ borderColor: "currentColor" }} initial={{ scale: 1.8, opacity: 0, rotate: -20 }} animate={{ scale: 1, opacity: 1, rotate: -9 }} transition={{ delay: 0.5, type: "spring", stiffness: 300, damping: 14 }}>
        Verified
      </motion.span>
    </div>
  );
}

/** The six reasons as a story: segment bars fill, tap the sides to move, hold to pause. */
function BenefitStory({ stats }: { stats: ReturnType<typeof usePublicStats> }) {
  const reduce = useReducedMotion();
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const DUR = 4200;
  // It plays only while on screen: the first reason is the one the reader sees first.
  const box = useRef<HTMLElement>(null);
  const seen = useInView(box, { amount: 0.5 });
  const playing = seen && !paused && !reduce;
  useEffect(() => {
    if (!playing) return;
    const id = setTimeout(() => setI((v) => (v + 1) % BENEFITS.length), DUR);
    return () => clearTimeout(id);
  }, [i, playing]);
  const b = BENEFITS[i];
  const go = (d: number) => setI((v) => (v + d + BENEFITS.length) % BENEFITS.length);
  return (
    <section ref={box} aria-roledescription="carousel" aria-label="Why run it here" className="relative mt-5 overflow-hidden rounded-2xl border border-line dark:border-white/10 bg-surface dark:bg-white/[0.03]">
      <div className="flex gap-1 px-3 pt-3">
        {BENEFITS.map((x, k) => (
          <button key={x.title} type="button" aria-label={x.title} aria-current={k === i} onClick={() => setI(k)} className="relative h-1 flex-1 overflow-hidden rounded-full bg-ink/10 dark:bg-white/12">
            <motion.span
              className="absolute inset-y-0 left-0 rounded-full bg-[#e0a145]"
              initial={false}
              animate={{ width: k < i ? "100%" : k > i ? "0%" : !playing ? (reduce ? "100%" : "0%") : ["0%", "100%"] }}
              transition={k === i && playing ? { duration: DUR / 1000, ease: "linear" } : { duration: 0.2 }}
            />
          </button>
        ))}
      </div>
      <div
        className="relative select-none"
        onPointerDown={() => setPaused(true)}
        onPointerUp={() => setPaused(false)}
        onPointerLeave={() => setPaused(false)}
      >
        <div className="relative h-[124px]">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={i} className="absolute inset-0" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 1.02 }} transition={{ duration: 0.3 }}>
              <Scene i={i} />
            </motion.div>
          </AnimatePresence>
        </div>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={i} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.25 }} className="min-h-[88px] border-t border-line dark:border-white/10 px-4 py-3">
            <p className="flex items-center gap-2 text-[13.5px] font-semibold text-ink dark:text-white">
              <b.icon className="size-4 shrink-0 text-[#9a5c0e] dark:text-[#e0a145]" /> {b.title}
            </p>
            <p className="mt-1 text-[12px] leading-relaxed text-ink-3 dark:text-white/55">{b.body}</p>
            {b.stat && typeof stats?.[b.stat] === "number" && (
              <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-ink-2 dark:text-white/70">
                <span className="size-1.5 rounded-full bg-ok" />
                <span className="num font-semibold text-ink dark:text-white">{(stats[b.stat] as number).toLocaleString("en-IN")}</span> {b.stat === "checks" ? "conference checks run so far" : "certificates issued so far"}
              </p>
            )}
          </motion.div>
        </AnimatePresence>
        {/* Tap the left or right third to step back or forward. */}
        <button type="button" aria-label="Previous reason" onClick={() => go(-1)} className="absolute inset-y-0 left-0 w-1/3" />
        <button type="button" aria-label="Next reason" onClick={() => go(1)} className="absolute inset-y-0 right-0 w-1/3" />
      </div>
    </section>
  );
}

export function OrganizerLogin() {
  const stats = usePublicStats();
  return (
    <WorkspaceLogin role="organizer">
      <details className="mt-4 rounded-2xl border border-line bg-surface px-4">
        <summary className="cursor-pointer py-3 text-[13px] font-medium">New here? Three steps to your first edition</summary>
        <StepRail/>
        <BenefitStory stats={stats}/>
        <div className="my-3"><OpsTicker/></div>
      </details>
      <a href="/sign-in" className="mt-4 flex items-center justify-center gap-1.5 text-xs text-ink-2 hover:underline">Sign in as a researcher <ArrowRight size={14}/></a>
    </WorkspaceLogin>
  );
}

export function GuestLogin() {
  return (
    <div className="@container h-full">
    <div className="relative flex h-full flex-col overflow-y-auto bg-[#0b0b0c] text-white">
      <header className="flex items-center justify-between border-b shrink-0 border-white/10 px-5 py-2.5 @4xl:py-4">
        <Brand dark />
        <span className="text-[11px] uppercase tracking-[0.16em] text-white/70">Virtual Stage</span>
      </header>
      <div className="flex flex-1 shrink-0 basis-auto flex-col items-center justify-center gap-3 px-4 py-3 @4xl:py-8 @4xl:flex-row @4xl:gap-12">
        <motion.div {...rise(0.05)} className="grid w-full max-w-[400px] grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 rounded-2xl border border-white/10 bg-white/[0.04] p-3 @4xl:block @4xl:max-w-[340px] @4xl:p-5">
          <div className="relative row-span-2 grid size-12 place-items-center @4xl:h-40 @4xl:w-full overflow-hidden rounded-xl bg-[#1c1b18]">
            <motion.span animate={{ scale: [1, 1.25, 1], opacity: [0.5, 0, 0.5] }} transition={{ duration: 2.4, repeat: Infinity }} className="absolute size-10 rounded-full motion-reduce:hidden @4xl:size-24 border border-[#e0a145]/50" />
            <span className="grid size-9 place-items-center @4xl:size-14 rounded-full bg-[#e0a145]/15 text-[#e0a145]">
              <Video className="size-6" />
            </span>
          </div>
          <p className="@4xl:mt-4 text-[11px] uppercase tracking-wider text-white/70">You're invited to</p>
          <p className="text-base @4xl:mt-1 @4xl:text-lg font-semibold">A Virtual Stage session</p>
          <ul className="col-span-2 mt-2 flex flex-col gap-1 text-xs @4xl:mt-3 @4xl:text-[13px] text-white/65">
            <li className="flex items-center gap-2">
              <CalendarClock className="size-3.5 shrink-0" /> The time is in your invitation
            </li>
            <li className="flex items-center gap-2">
              <Mic className="size-3.5 shrink-0" /> The host lets you in when it starts
            </li>
          </ul>
        </motion.div>
        <motion.div {...rise(0.15)} className="w-full max-w-[400px]">
          <AuthCard role="guest" tone="dark" />
        </motion.div>
      </div>
    </div>
    </div>
  );
}
