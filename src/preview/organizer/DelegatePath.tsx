/**
 * Edition health, redrawn as the path a delegate takes. Replaces the copy
 * of the live "System health & SCVS" tab (a lifecycle stepper, a grid of
 * ten checks, a score card and a warnings list).
 *
 * The job is the same: show what is broken before a delegate finds it, and
 * whether the edition can issue certificates. The organizer's question is
 * not "which of ten checks failed" but "where would someone get stuck?":
 *  - the checks are grouped into the six stops of a delegate's journey:
 *    find the site, submit, register and pay, hear from you, trust you,
 *    get a certificate;
 *  - "Walk it as a delegate" sends a marker along the path; it stops and
 *    flags every place a real person would be stuck;
 *  - each stop shows the evidence we read and one fix per problem, and
 *    re-checks only that stop;
 *  - trust is a two-part seal (automated and expert, never merged), and
 *    certificates are a gate with its conditions, not a warning list.
 * Sample data.
 */
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, FileText, Footprints, Globe, HandCoins, Loader2, Lock, Mail, RotateCcw, ShieldCheck, Stamp, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type St = "ok" | "bad";
type Chk = { name: string; st: St; evidence: string; fix?: string };
type Stop = { id: string; label: string; does: string; icon: typeof Globe; checks: Chk[]; gate?: string[] };

const START: Stop[] = [
  {
    id: "find",
    label: "Finds you",
    does: "Opens your website and presses Submit",
    icon: Globe,
    checks: [
      { name: "Website answers", st: "ok", evidence: "icds2027.org answered in 0.4 s." },
      { name: "Kit on the page", st: "bad", evidence: "The ScholarVault kit script is not on the home page.", fix: "Copy the one-line kit" },
      { name: "Site allowed to open forms", st: "bad", evidence: "No website is allowed to open your forms yet, so the buttons would be refused.", fix: "Allow icds2027.org" },
    ],
  },
  {
    id: "submit",
    label: "Submits",
    does: "Sends an abstract",
    icon: FileText,
    checks: [{ name: "Abstract form", st: "ok", evidence: "Open. A test submission went through and was removed." }],
  },
  {
    id: "pay",
    label: "Registers and pays",
    does: "Picks a category and pays",
    icon: HandCoins,
    checks: [
      { name: "Categories and prices", st: "ok", evidence: "4 categories, each with a price." },
      { name: "Payments", st: "ok", evidence: "Each paid category points to a Dodo product. The webhook answered." },
    ],
  },
  {
    id: "hear",
    label: "Hears from you",
    does: "Gets the confirmation email",
    icon: Mail,
    checks: [{ name: "Your sending domain", st: "bad", evidence: "mail.icds2027.org is not verified in Resend. Emails would go from the shared ScholarVault address.", fix: "Show the three DNS records" }],
  },
  {
    id: "trust",
    label: "Trusts you",
    does: "Checks the badge on your site",
    icon: ShieldCheck,
    checks: [
      { name: "SCVS assessment", st: "ok", evidence: "Automated assessment: 84 out of 100." },
      { name: "Edition record", st: "ok", evidence: "Active, with an ISBN request on file." },
    ],
  },
  {
    id: "cert",
    label: "Gets a certificate",
    does: "Downloads it after the event",
    icon: Stamp,
    checks: [{ name: "Certificate storage", st: "ok", evidence: "Private storage is ready." }],
    gate: ["The conference ends on 14 Dec", "1 confirmed delegate has no attendance or no-show mark", "3 people need a completion decision"],
  },
];

const stuck = (s: Stop) => s.checks.some((c) => c.st === "bad");

export function Health() {
  const [stops, setStops] = useState(START);
  const [sel, setSel] = useState(0);
  const [walk, setWalk] = useState<number | null>(null);
  const [flags, setFlags] = useState<number[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const bad = stops.filter(stuck).length;

  useEffect(() => {
    if (walk === null) return;
    if (walk >= stops.length) {
      const id = setTimeout(() => setWalk(null), 600);
      return () => clearTimeout(id);
    }
    const here = stuck(stops[walk]);
    if (here) {
      setFlags((f) => (f.includes(walk) ? f : [...f, walk]));
      setSel((s) => (flags.length === 0 ? walk : s));
    }
    const id = setTimeout(() => setWalk(walk + 1), here ? 1300 : 650);
    return () => clearTimeout(id);
    // flags is read only to pick the first stop; leaving it out keeps the walk steady
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [walk, stops]);

  function fix(si: number, name: string) {
    setBusy(name);
    setTimeout(() => {
      setStops((all) => all.map((s, i) => (i !== si ? s : { ...s, checks: s.checks.map((c) => (c.name === name ? { ...c, st: "ok", evidence: "Re-checked just now. Working.", fix: undefined } : c)) })));
      setBusy(null);
    }, 900);
  }

  const s = stops[sel];
  return (
    <div className="flex flex-col gap-4">
      <div className="overflow-hidden rounded-2xl border border-line bg-surface">
        <div className="flex flex-wrap items-center gap-3 px-5 pb-1 pt-4">
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-ink-3">
              <span className="size-1.5 rounded-full bg-ok" /> Edition is live · read from live evidence
            </p>
            <AnimatePresence mode="wait" initial={false}>
              <motion.p key={bad} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} className="mt-1 text-[17px] font-semibold tracking-tight text-ink">
                {bad === 0 ? "A delegate can get all the way through." : `A delegate would get stuck in ${bad} place${bad === 1 ? "" : "s"}.`}
              </motion.p>
            </AnimatePresence>
          </div>
          <Button
            size="sm"
            variant={walk !== null ? "outline" : "default"}
            className="rounded-full"
            disabled={walk !== null}
            onClick={() => {
              setFlags([]);
              setWalk(0);
            }}
          >
            {walk !== null ? <Loader2 className="animate-spin" /> : <Footprints />} {walk !== null ? "Walking" : "Walk it as a delegate"}
          </Button>
        </div>

        <div className="overflow-x-auto px-3 pb-4 pt-6">
          <div className="relative grid min-w-[660px] grid-cols-6">
            <div className="absolute left-[8.33%] right-[8.33%] top-5 h-0.5 rounded-full bg-line" />
            <motion.div className="absolute left-[8.33%] top-5 h-0.5 rounded-full bg-ink" initial={false} animate={{ width: walk === null ? "0%" : `${(Math.min(walk, stops.length - 1) / (stops.length - 1)) * 83.33}%` }} transition={{ duration: 0.5, ease: [0.2, 0, 0, 1] }} />
            <AnimatePresence>
              {walk !== null && walk < stops.length && (
                <motion.span
                  initial={{ opacity: 0, scale: 0.5 }}
                  animate={{ opacity: 1, scale: 1, left: `${((walk + 0.5) / stops.length) * 100}%`, x: stuck(stops[walk]) ? [0, -3, 3, -2, 0] : 0 }}
                  exit={{ opacity: 0, scale: 0.5 }}
                  transition={{ left: { duration: 0.5, ease: [0.2, 0, 0, 1] } }}
                  className="absolute -top-4 z-20 -ml-3.5 grid size-7 place-items-center rounded-full bg-ink text-[10px] font-bold text-primary-foreground shadow-float"
                >
                  D
                </motion.span>
              )}
            </AnimatePresence>
            {stops.map((st, i) => {
              const b = stuck(st);
              const locked = !b && !!st.gate;
              const on = sel === i;
              const flagged = flags.includes(i) && b;
              return (
                <button key={st.id} type="button" onClick={() => setSel(i)} className="group relative z-10 flex flex-col items-center gap-2 px-1 text-center">
                  <span
                    className={cn(
                      "relative grid size-10 place-items-center rounded-full border-2 bg-surface transition",
                      b ? "border-bad text-bad" : locked ? "border-dashed border-line-strong text-ink-2" : "border-ok text-ok",
                      on && "ring-4 ring-ink/10",
                    )}
                  >
                    <st.icon className="size-4" />
                    <span className={cn("absolute -bottom-1 -right-1 grid size-4 place-items-center rounded-full text-white ring-2 ring-surface", b ? "bg-bad" : locked ? "bg-ink-3" : "bg-ok")}>
                      {b ? <span className="text-[9px] font-bold">!</span> : locked ? <Lock className="size-2.5" /> : <Check className="size-2.5" />}
                    </span>
                  </span>
                  <span className={cn("text-[13px] font-semibold leading-tight", on ? "text-ink" : "text-ink-2 group-hover:text-ink")}>{st.label}</span>
                  <span className={cn("text-[11px] leading-tight", b ? "text-bad" : "text-ink-3")}>{b ? `${st.checks.filter((c) => c.st === "bad").length} to fix` : locked ? "Waiting" : "Clear"}</span>
                  <AnimatePresence>
                    {flagged && (
                      <motion.span initial={{ opacity: 0, y: 6, scale: 0.8 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0 }} className="absolute -top-6 left-1/2 ml-5 whitespace-nowrap rounded-full bg-bad px-2 py-0.5 text-[10px] font-semibold text-white">
                        Stuck here
                      </motion.span>
                    )}
                  </AnimatePresence>
                  {on && <motion.span layoutId="stop-sel" className="absolute -bottom-4 h-0.5 w-10 rounded-full bg-ink" />}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.55fr_1fr]">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={s.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2 }} className="rounded-2xl border border-line bg-surface">
            <div className="flex items-center gap-3 border-b border-line px-5 py-3.5">
              <s.icon className="size-4 text-ink-3" />
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-semibold text-ink">{s.label}</p>
                <p className="text-xs text-ink-3">The delegate {s.does.charAt(0).toLowerCase() + s.does.slice(1)}.</p>
              </div>
              <Button size="xs" variant="ghost" onClick={() => setStops((a) => [...a])}>
                <RotateCcw /> Check this stop
              </Button>
            </div>
            <ul>
              {s.checks.map((c) => (
                <li key={c.name} className="flex gap-3 border-b border-line px-5 py-3.5 last:border-0">
                  <span className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full", c.st === "ok" ? "bg-ok-wash text-ok" : "bg-bad-wash text-bad")}>{c.st === "ok" ? <Check className="size-3" /> : <TriangleAlert className="size-3" />}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-medium text-ink">{c.name}</p>
                    <p className="text-xs leading-relaxed text-ink-2">{c.evidence}</p>
                    {c.fix && (
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <Button size="xs" variant="outline">{c.fix}</Button>
                        <Button size="xs" variant="ghost" disabled={busy === c.name} onClick={() => fix(sel, c.name)}>
                          {busy === c.name ? <Loader2 className="animate-spin" /> : <RotateCcw />} {busy === c.name ? "Checking" : "Done, check again"}
                        </Button>
                      </div>
                    )}
                  </div>
                </li>
              ))}
              {s.gate && <Gate items={s.gate} />}
            </ul>
          </motion.div>
        </AnimatePresence>
        <Seal />
      </div>
    </div>
  );
}

function Gate({ items }: { items: string[] }) {
  return (
    <li className="m-3 rounded-xl border border-dashed border-line-strong bg-paper p-3.5">
      <p className="flex items-center gap-2 text-[13px] font-semibold text-ink">
        <Lock className="size-3.5 text-ink-3" /> Certificates open when all three are true
      </p>
      <ul className="mt-2 flex flex-col gap-1.5">
        {items.map((g) => (
          <li key={g} className="flex items-start gap-2 text-xs text-ink-2">
            <span className="mt-1 size-2.5 shrink-0 rounded-full border border-ink-3" /> {g}
          </li>
        ))}
      </ul>
    </li>
  );
}

/** Two halves that are never added up: the automated score and the expert review. */
function Seal() {
  const r = 52;
  return (
    <div className="flex flex-col rounded-2xl border border-line bg-surface p-5">
      <p className="text-[14px] font-semibold text-ink">What the badge on your site says</p>
      <p className="text-xs text-ink-3">Two separate marks. We never merge them into one number.</p>
      <div className="mt-4 flex items-center gap-5">
        <svg viewBox="0 0 128 128" className="size-32 shrink-0">
          {/* left half: automated score, filled to 84% */}
          <path d={`M64 ${64 - r} A${r} ${r} 0 0 0 64 ${64 + r}`} fill="none" stroke="var(--color-line)" strokeWidth="9" strokeLinecap="round" />
          <motion.path d={`M64 ${64 + r} A${r} ${r} 0 0 1 64 ${64 - r}`} fill="none" stroke="var(--color-ok)" strokeWidth="9" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: 0.84 }} transition={{ duration: 1.1, ease: [0.2, 0, 0, 1] }} />
          {/* right half: expert review, not requested */}
          <path d={`M64 ${64 - r} A${r} ${r} 0 0 1 64 ${64 + r}`} fill="none" stroke="var(--color-ink-3)" strokeWidth="2" strokeDasharray="3 5" opacity="0.7" />
          <text x="64" y="62" textAnchor="middle" className="fill-ink text-[12px] font-semibold">SCVS</text>
          <text x="64" y="77" textAnchor="middle" className="fill-ink-3 text-[9px]">sample</text>
        </svg>
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div>
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-ok">
              <span className="size-2 rounded-full bg-ok" /> Automated
            </p>
            <p className="num text-2xl font-semibold text-ink">
              84<span className="text-sm font-normal text-ink-3"> / 100</span>
            </p>
            <p className="text-[11px] text-ink-3">Rescanned 2 days ago</p>
          </div>
          <div>
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-3">
              <span className="size-2 rounded-full border border-dashed border-ink-3" /> Expert review
            </p>
            <p className="text-[13px] font-medium text-ink-2">Not requested</p>
          </div>
        </div>
      </div>
      <div className="mt-auto flex gap-2 pt-5">
        <Button size="sm" variant="outline" className="flex-1">
          Request expert review
        </Button>
        <Button size="sm" variant="ghost">
          See the badge
        </Button>
      </div>
    </div>
  );
}
