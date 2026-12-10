/**
 * One sign-in screen per workspace. The live app has three (/login,
 * /reviewer/login, /organizer/login) and a fourth for meeting guests
 * (/meet/[room]/sign-in); the reviewer and organizer pages differ there
 * only by a headline. Here each one shows the work that waits behind it.
 *
 * All four share AuthCard (Clerk: Google, ORCID, LinkedIn, email code).
 * No numbers are claimed: the old page's "100+ researchers" style counts
 * are left out until they are measured.
 */
import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { BadgeCheck, CalendarClock, Check, FileCheck2, HandCoins, MessageSquareText, Mic, Radio, ShieldCheck, Video } from "lucide-react";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/brand/logo";
import { AuthCard } from "./AuthCard";
import { PaperCollage, PaperFan } from "./PaperCollage";

function Brand({ dark }: { dark?: boolean }) {
  return <Logo size={32} label="wide" className={dark ? "text-[#f1ede5]" : undefined} />;
}

function OtherLogins({ here, dark }: { here: string; dark?: boolean }) {
  const all = [
    ["researcher", "Researcher", "/sign-in"],
    ["reviewer", "Reviewer", "/review/sign-in"],
    ["organizer", "Organizer", "/organize/sign-in"],
  ];
  return (
    <nav aria-label="Other sign-in pages" className={cn("flex items-center gap-1 rounded-full border p-1 text-xs", dark ? "border-white/10 bg-white/5" : "border-line bg-surface/80 backdrop-blur")}>
      {all.map(([id, label, href]) => (
        <a
          key={id}
          href={href}
          aria-current={id === here ? "page" : undefined}
          className={cn("rounded-full px-2.5 py-1 transition", id === here ? (dark ? "bg-white/15 font-medium text-white" : "bg-ink font-medium text-primary-foreground") : "opacity-60 hover:opacity-100")}
        >
          {label}
        </a>
      ))}
    </nav>
  );
}

const rise = (d = 0) => ({ initial: { opacity: 0, y: 14 }, animate: { opacity: 1, y: 0 }, transition: { delay: d, duration: 0.5, ease: [0.2, 0, 0, 1] as const } });

/* ------------------------------------------------------------------ */
/* Researcher                                                           */
/* ------------------------------------------------------------------ */

export function ResearcherLogin() {
  return (
    <div className="@container relative h-full overflow-hidden bg-paper text-ink">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_0%,transparent_45%,rgba(176,110,22,0.05)_100%)]" />
      <div className="hidden @5xl:block">
        <PaperCollage />
      </div>
      <header className="relative z-20 flex items-center justify-between px-6 py-5">
        <Brand />
        <OtherLogins here="researcher" />
      </header>
      <main className="pointer-events-none relative z-10 mx-auto flex max-w-[440px] flex-col items-center px-5 pt-0 text-center @5xl:pt-2">
        <PaperFan className="mb-5 mt-6 @5xl:hidden" />
        <motion.p {...rise(0.1)} className="rounded-full border border-line bg-surface px-3 py-1 text-[11px] font-medium text-ink-2">
          For researchers in India and everywhere else
        </motion.p>
        <motion.h1 {...rise(0.18)} className="mt-4 text-balance text-[34px] font-semibold leading-[1.08] tracking-[-0.02em] @5xl:text-[44px]">
          Research you can stand behind.
        </motion.h1>
        <motion.p {...rise(0.26)} className="mt-3 text-balance text-[15px] leading-relaxed text-ink-2">
          Check a conference before you pay. Keep every paper, review and certificate in one record. Ask questions answered from the papers themselves.
        </motion.p>
        <motion.div {...rise(0.36)} className="pointer-events-auto mt-5 w-full">
          <AuthCard role="researcher" className="mx-auto text-left" />
        </motion.div>
        <motion.p {...rise(0.5)} className="pointer-events-auto mt-5 text-xs text-ink-3">
          Hover a page to see what gets checked · <a href="https://www.scholarvault.in/legal/pricing-refund-policy" target="_blank" rel="noreferrer" className="underline hover:text-ink">Pricing</a> · <a href="https://www.scholarvault.in/legal/privacy-policy" target="_blank" rel="noreferrer" className="underline hover:text-ink">Privacy</a>
        </motion.p>
      </main>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Reviewer                                                             */
/* ------------------------------------------------------------------ */

const RUBRIC = [
  ["Originality", 4],
  ["Methodology", 3],
  ["Relevance", 5],
  ["Clarity", 4],
] as const;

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

function ReviewSheet() {
  // 0..9: rubric fills 1-4, comment 5, conflict check 6, stamp 7-9
  const t = useTick(900, 11);
  return (
    <div className="relative mx-auto h-[480px] w-[440px]">
      <motion.div initial={{ rotate: -3, y: 20, opacity: 0 }} animate={{ rotate: -3, y: 0, opacity: 1 }} transition={{ duration: 0.6 }} className="absolute left-0 top-4 h-[440px] w-[320px] rounded-md bg-surface p-6 shadow-float">
        <p className="font-mono text-[9px] uppercase tracking-wider text-ink-3">Submission #214 · double blind</p>
        <div className="mt-3 h-3 w-4/5 rounded bg-ink/80" />
        <div className="mt-1.5 h-3 w-3/5 rounded bg-ink/80" />
        <p className="mt-4 text-[10px] font-semibold text-ink-2">Abstract</p>
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="mt-1.5 h-1.5 rounded bg-ink/15" style={{ width: `${92 - (i % 3) * 9}%` }} />
        ))}
        <div className="relative mt-4 h-24 rounded bg-sunken">
          <svg viewBox="0 0 200 80" className="absolute inset-0 size-full p-3">
            <polyline points="0,70 30,58 60,62 90,40 120,44 150,26 200,20" fill="none" stroke="var(--ink)" strokeWidth="1.5" />
            <polyline points="0,74 30,70 60,66 90,60 120,58 150,52 200,48" fill="none" stroke="var(--brand)" strokeWidth="1.5" strokeDasharray="4 3" />
          </svg>
        </div>
        <p className="mt-4 text-[10px] font-semibold text-ink-2">3.2 Sampling</p>
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className={cn("mt-1.5 h-1.5 rounded", i === 1 && t >= 5 ? "bg-warn/50" : "bg-ink/15")} style={{ width: `${88 - (i % 2) * 14}%` }} />
        ))}
      </motion.div>

      <AnimatePresence>
        {t >= 5 && (
          <motion.div initial={{ opacity: 0, x: -10, scale: 0.95 }} animate={{ opacity: 1, x: 0, scale: 1 }} exit={{ opacity: 0 }} className="absolute left-[200px] top-[322px] w-[176px] rounded-xl border border-line bg-surface p-2.5 shadow-float">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold text-ink">
              <MessageSquareText className="size-3.5 text-warn" /> Margin note
            </p>
            <p className="mt-1 text-[11px] leading-snug text-ink-2">Say how long the sampling window was. Results in Fig. 2 depend on it.</p>
          </motion.div>
        )}
      </AnimatePresence>

      <motion.div initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.3, duration: 0.5 }} className="absolute right-0 top-0 w-[220px] rounded-xl border border-line bg-surface p-3.5 shadow-float">
        <p className="text-xs font-semibold text-ink">Your scores</p>
        <ul className="mt-2.5 flex flex-col gap-2">
          {RUBRIC.map(([k, v], i) => (
            <li key={k} className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-ink-2">{k}</span>
              <span className="flex gap-1">
                {Array.from({ length: 5 }, (_, d) => (
                  <motion.span key={d} animate={{ scale: t > i && d < v ? [1.4, 1] : 1 }} className={cn("size-2.5 rounded-full transition-colors duration-300", t > i && d < v ? "bg-ink" : "bg-sunken")} />
                ))}
              </span>
            </li>
          ))}
        </ul>
        <AnimatePresence>
          {t >= 6 && (
            <motion.p initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="mt-3 flex items-start gap-1.5 overflow-hidden rounded-lg bg-ok-wash px-2 py-1.5 text-[11px] text-ok">
              <ShieldCheck className="mt-px size-3.5 shrink-0" /> No shared institution with the authors (ROR)
            </motion.p>
          )}
        </AnimatePresence>
      </motion.div>

      <AnimatePresence>
        {t >= 7 && (
          <motion.div initial={{ opacity: 0, scale: 1.6, rotate: -18 }} animate={{ opacity: 1, scale: 1, rotate: -8 }} exit={{ opacity: 0 }} transition={{ type: "spring", stiffness: 380, damping: 16 }} className="absolute bottom-6 right-6 rounded-lg border-2 border-brand px-3 py-1.5 text-sm font-bold uppercase tracking-wider text-brand">
            Minor revision
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function ReviewerLogin() {
  return (
    <div className="@container h-full">
    <div className="relative grid h-full overflow-hidden bg-paper text-ink @5xl:grid-cols-[1.15fr_1fr]">
      <section className="relative hidden flex-col justify-between overflow-hidden border-r border-line bg-[#eef3ee] p-10 @5xl:flex">
        <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(36,88,63,.06)_1px,transparent_1px),linear-gradient(to_bottom,rgba(36,88,63,.06)_1px,transparent_1px)] bg-[size:28px_28px]" />
        <div className="relative">
          <Brand />
        </div>
        <div className="relative">
          <ReviewSheet />
        </div>
        <div className="relative max-w-md">
          <motion.h1 {...rise(0.1)} className="text-[30px] font-semibold leading-[1.1] tracking-[-0.02em]">
            The paper, the rubric and the checks, side by side.
          </motion.h1>
          <motion.p {...rise(0.2)} className="mt-2 text-sm leading-relaxed text-ink-2">
            Conflicts are checked before you open a paper. Your reviews can go to your ORCID record when you choose.
          </motion.p>
        </div>
      </section>
      <section className="relative flex flex-col">
        <header className="flex items-center justify-between px-6 py-5">
          <span className="@5xl:hidden">
            <Brand />
          </span>
          <span className="hidden text-xs text-ink-3 @5xl:block">Reviewer workspace</span>
          <OtherLogins here="reviewer" />
        </header>
        <div className="flex flex-1 items-center justify-center px-5 pb-10">
          <motion.div {...rise(0.15)} className="w-full max-w-[400px]">
            <AuthCard role="reviewer" />
            <ul className="mt-5 flex flex-col gap-2 text-[13px] text-ink-2">
              {["Papers open only after you accept and declare conflicts", "Draft saves as you write; submit when ready", "A review certificate when the edition closes"].map((x) => (
                <li key={x} className="flex items-start gap-2">
                  <Check className="mt-0.5 size-3.5 shrink-0 text-ok" /> {x}
                </li>
              ))}
            </ul>
          </motion.div>
        </div>
      </section>
    </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Organizer                                                            */
/* ------------------------------------------------------------------ */

const TRACKS = ["Main hall", "Applied ML", "Networks"];
const SLOTS = ["09:30", "11:00", "13:30", "15:00"];
const SESSIONS: { t: number; s: number; label: string; tone: string }[] = [
  { t: 0, s: 0, label: "Keynote", tone: "bg-brand text-white" },
  { t: 1, s: 1, label: "Session 2 · 4 talks", tone: "bg-[#2f6fd1] text-white" },
  { t: 2, s: 1, label: "Session 3 · 5 talks", tone: "bg-[#2e7d4f] text-white" },
  { t: 0, s: 2, label: "Panel", tone: "bg-[#f1ede5] text-[#1b1a17]" },
  { t: 1, s: 3, label: "Session 6 · 4 talks", tone: "bg-[#2f6fd1] text-white" },
  { t: 2, s: 2, label: "Posters", tone: "bg-[#8a5cc2] text-white" },
  { t: 0, s: 3, label: "Awards and close", tone: "bg-brand text-white" },
];
const EVENTS = [
  { icon: HandCoins, text: "Wire approved · UTR matched the statement" },
  { icon: FileCheck2, text: "Acceptance letter sent with visa pages" },
  { icon: Radio, text: "Main hall stage scheduled for the first day" },
  { icon: BadgeCheck, text: "Certificate issued · verify link live" },
];

function ProgrammeBoard() {
  const t = useTick(700, SESSIONS.length + 6);
  const ev = Math.floor(t / 2) % EVENTS.length;
  return (
    <div className="relative mx-auto w-full max-w-[560px]">
      <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
        <div className="mb-3 flex items-center gap-2 text-xs text-white/60">
          <CalendarClock className="size-3.5" /> Day 1 · programme
          <span className="ml-auto flex items-center gap-1.5 rounded-full bg-white/10 px-2 py-0.5 text-[10px]">
            <span className="size-1.5 animate-pulse rounded-full bg-[#e0a145]" /> building
          </span>
        </div>
        <div className="grid grid-cols-[48px_repeat(3,1fr)] gap-1.5">
          <span />
          {TRACKS.map((tr) => (
            <span key={tr} className="truncate text-[10px] font-medium uppercase tracking-wider text-white/45">
              {tr}
            </span>
          ))}
          {SLOTS.map((sl, s) => (
            <div key={sl} className="contents">
              <span className="num pt-2 text-[10px] text-white/40">{sl}</span>
              {TRACKS.map((_, tr) => {
                const i = SESSIONS.findIndex((x) => x.t === tr && x.s === s);
                const sess = SESSIONS[i];
                return (
                  <div key={tr} className="relative h-12 rounded-lg border border-dashed border-white/10">
                    <AnimatePresence>
                      {sess && t > i && (
                        <motion.div
                          initial={{ opacity: 0, y: -14, scale: 0.9 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0 }}
                          transition={{ type: "spring", stiffness: 320, damping: 22 }}
                          className={cn("absolute inset-0 flex items-end rounded-lg p-1.5 text-[10px] font-semibold leading-tight shadow-lg", sess.tone)}
                        >
                          {sess.label}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <div className="absolute -bottom-6 -right-4 w-[270px]">
        <AnimatePresence mode="popLayout">
          <motion.div key={ev} layout initial={{ opacity: 0, y: 16, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.35 }} className="flex items-center gap-2.5 rounded-xl bg-[#f1ede5] p-2.5 text-[#1b1a17] shadow-2xl">
            {(() => {
              const E = EVENTS[ev];
              return (
                <>
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#1b1a17] text-[#e0a145]">
                    <E.icon className="size-4" />
                  </span>
                  <p className="text-xs font-medium leading-snug">{E.text}</p>
                </>
              );
            })()}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

export function OrganizerLogin() {
  return (
    <div className="@container h-full">
    <div className="relative grid h-full overflow-hidden bg-[#121110] text-[#f1ede5] @5xl:grid-cols-[1fr_480px]">
      <section className="relative hidden flex-col justify-between overflow-hidden p-10 @5xl:flex">
        <div className="absolute -left-40 -top-40 size-[520px] rounded-full bg-[#b06e16]/20 blur-[120px]" />
        <div className="relative flex items-center justify-between">
          <Brand dark />
        </div>
        <div className="relative px-4">
          <ProgrammeBoard />
        </div>
        <div className="relative max-w-lg">
          <motion.h1 {...rise(0.1)} className="text-[34px] font-semibold leading-[1.08] tracking-[-0.02em]">
            Run the whole conference from one place.
          </motion.h1>
          <motion.p {...rise(0.2)} className="mt-2 text-sm leading-relaxed text-white/60">
            Calls, reviews, decisions, letters, payments, the stage and certificates, for every edition of every series.
          </motion.p>
        </div>
      </section>
      <section className="relative flex flex-col border-l border-white/5 bg-[#171614]">
        <header className="flex items-center justify-between px-6 py-5">
          <span className="@5xl:hidden">
            <Brand dark />
          </span>
          <span className="hidden text-xs text-white/40 @5xl:block">Organizer workspace</span>
          <OtherLogins here="organizer" dark />
        </header>
        <div className="flex flex-1 items-center justify-center px-5 pb-10">
          <motion.div {...rise(0.15)} className="w-full max-w-[400px]">
            <AuthCard role="organizer" tone="dark" />
          </motion.div>
        </div>
      </section>
    </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Meeting guest                                                        */
/* ------------------------------------------------------------------ */

export function GuestLogin() {
  return (
    <div className="@container h-full">
    <div className="relative flex h-full flex-col overflow-hidden bg-[#0b0b0c] text-white">
      <header className="flex items-center justify-between border-b border-white/10 px-6 py-4">
        <Brand dark />
        <span className="text-[11px] uppercase tracking-[0.16em] text-white/40">Virtual Stage</span>
      </header>
      <div className="flex flex-1 flex-col items-center justify-center gap-6 px-5 py-8 @4xl:flex-row @4xl:gap-12">
        <motion.div {...rise(0.05)} className="w-full max-w-[340px] rounded-2xl border border-white/10 bg-white/[0.04] p-5">
          <div className="relative grid h-40 place-items-center overflow-hidden rounded-xl bg-[#1c1b18]">
            <motion.span animate={{ scale: [1, 1.25, 1], opacity: [0.5, 0, 0.5] }} transition={{ duration: 2.4, repeat: Infinity }} className="absolute size-24 rounded-full border border-[#e0a145]/50" />
            <span className="grid size-14 place-items-center rounded-full bg-[#e0a145]/15 text-[#e0a145]">
              <Video className="size-6" />
            </span>
          </div>
          <p className="mt-4 text-[11px] uppercase tracking-wider text-white/40">You're invited to</p>
          <p className="mt-1 text-lg font-semibold">Thesis committee check-in</p>
          <ul className="mt-3 flex flex-col gap-1.5 text-[13px] text-white/65">
            <li className="flex items-center gap-2">
              <CalendarClock className="size-3.5" /> Thu, 11 Feb · 16:00–16:30 IST
            </li>
            <li className="flex items-center gap-2">
              <Mic className="size-3.5" /> Host: Dr. A. Rao (sample)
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
