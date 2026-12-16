/**
 * Research in numbers (/research/numbers): numbers a researcher can stand
 * behind in an appraisal, a grant form or a promotion file.
 *
 *   figures    papers, citations, h-index, i10: computed here from the
 *              works you say are yours, with every source's own count on
 *              a strip and the reason each one differs.
 *   staircase  the h-index drawn: your papers by citations, the line
 *              where citations equal rank, and the h square under it.
 *   works      every work the sources matched to you. Switch one off and
 *              every number recomputes. A name-only match starts off.
 *              Wrong matches can be reported to the ScholarVault team.
 *   UGC CAS    the research score estimate, with production's rules
 *              (academicLifecycleMetrics.calculateUgcTable2Score): paper
 *              points by impact factor, the authorship share, and
 *              presentations capped at 10% of the target. Every row
 *              shows its working; the working downloads as CSV.
 *
 * Data: sample works on the 10.5555 test prefix. With real data on:
 * OpenAlex by the ORCID iD on the profile, Crossref for DOIs, and
 * ScholarVault's own credentials table for presentations.
 * Notifications: "tell me when a number changes" (system) and wrong-match
 * reports (platform team, through askTeam).
 */
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, BellRing, Download, FileText, Flag, GraduationCap, Info, LayoutGrid, Plug } from "lucide-react";
import { EmptyState } from "@/components/hairline/empty-state";
import { NumberRoll } from "@/components/hairline/number-roll";
import { toast } from "@/components/hairline/toast-stack";
import { InfoTip } from "@/components/hint";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { useDemo } from "@/app/demo";
import { liveState, useMyCertificates, useOpenAlex } from "@/app/api";
import { useRealWorks } from "@/app/real/researcher";
import { useViewer } from "@/app/conference/viewer";
import { askTeam, systemNote, teamRequests, useFlow } from "@/app/flow/store";
import { credentialsFor } from "@/app/public/records";
import { WORKS, type Role, type Work } from "@/app/research/works";

/* Sample works live in ../research/works.ts, shared with the Academic CV. */

/* ── What each source says, and why ───────────────────────── */

type Metric = "papers" | "citations" | "h" | "i10";
type Read = { source: string; value: number | null; why: string };
const READS: Record<Metric, Read[]> = {
  papers: [
    { source: "ORCID", value: 15, why: "The works list you keep there has one duplicate of a DOI already counted." },
    { source: "Scopus", value: 12, why: "It indexes some proceedings, not all. Two of your conference papers are outside it. Still syncing." },
    { source: "Google Scholar", value: 17, why: "Counts two preprints and your thesis as separate papers. You typed this one in: it has no API." },
  ],
  citations: [
    { source: "Semantic Scholar", value: 205, why: "Counts only citing papers it has parsed." },
    { source: "Scopus", value: 168, why: "Counts citations from indexed sources only." },
    { source: "Google Scholar", value: 264, why: "Includes theses, slides and duplicate versions." },
    { source: "Web of Science", value: null, why: "Needs an institutional subscription. Not connected." },
  ],
  h: [
    { source: "Scopus", value: 6, why: "Leaves out two conference papers it does not index." },
    { source: "Google Scholar", value: 9, why: "Its citation counts are higher, so more papers clear the bar." },
  ],
  i10: [{ source: "Google Scholar", value: 6, why: "One paper sits at 9 here and 10 there." }],
};
const LABEL: Record<Metric, string> = { papers: "Papers", citations: "Citations", h: "h-index", i10: "i10-index" };
const HOW: Record<Metric, string> = {
  papers: "Distinct works you say are yours, by DOI. Duplicates merge.",
  citations: "Citing works with a DOI, summed across your works.",
  h: "Sort your works by citations. h is the largest rank where the paper at that rank has at least that many citations.",
  i10: "Works with 10 or more citations.",
};

function compute(works: Work[]) {
  const c = works.map((w) => w.cites).sort((a, b) => b - a);
  let h = 0;
  while (h < c.length && c[h] >= h + 1) h++;
  return { papers: works.length, citations: c.reduce((s, x) => s + x, 0), h, i10: c.filter((x) => x >= 10).length };
}

/* ── UGC CAS (same rules as production) ───────────────────── */

const ROLE: Record<Role, string> = { single: "Only author", first: "First author", corresponding: "Corresponding author", supervisor: "Supervisor of the scholar", other: "Other co-author" };
type Venue = "abroad" | "india" | "national" | "state";
const VENUE: Record<Venue, { label: string; pts: number }> = {
  abroad: { label: "International, abroad", pts: 7 },
  india: { label: "International, in India", pts: 5 },
  national: { label: "National", pts: 3 },
  state: { label: "State or university", pts: 2 },
};

function augment(jif: number) {
  if (jif > 10) return 30;
  if (jif >= 5) return 25;
  if (jif >= 2) return 20;
  if (jif >= 1) return 15;
  if (jif > 0) return 10;
  return 0;
}
function share(authors: number, role: Role): { f: number; say: string } {
  if (authors <= 1 || role === "single") return { f: 1, say: "all of it" };
  if (authors === 2) return { f: 0.7, say: "70%, two authors" };
  if (role === "first" || role === "corresponding") return { f: 0.35, say: "35%, first or corresponding" };
  if (role === "supervisor") return { f: 0.7, say: "70%, supervisor" };
  const others = Math.max(1, authors - 2);
  return { f: 0.3 / others, say: `30% shared by ${others} others` };
}
const r2 = (n: number) => Math.round(n * 100) / 100;

/* ── Page ─────────────────────────────────────────────────── */

export function ResearchNumbers() {
  const [demo] = useDemo();
  const v = useViewer();
  const flow = useFlow();
  const [mine, setMine] = useState<Record<string, boolean>>(() => Object.fromEntries(WORKS.map((w) => [w.id, !w.flag])));
  const [open, setOpen] = useState<Metric | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [watch, setWatch] = useState(false);

  if (!demo) return <RealNumbers />;

  const counted = WORKS.filter((w) => mine[w.id]);
  const n = compute(counted);
  const base = compute(WORKS.filter((w) => !w.flag));
  const changed = WORKS.filter((w) => mine[w.id] !== !w.flag);
  const reported = teamRequests(flow).some((r) => r.ref === "numbers" && r.status === "open");

  const report = () => {
    const lines = changed.map((w) => `${mine[w.id] ? "Mine, but left out" : "Not mine"}: ${w.title} (${w.doi})`);
    askTeam({ topic: "bug", subject: "Wrong matches in my numbers", body: lines.join("\n"), ref: "numbers" });
    toast.success("Sent to the ScholarVault team. The answer comes to your inbox.");
  };

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="flex min-w-0 flex-col gap-4">
        <Figures n={n} base={base} open={open} setOpen={setOpen} />
        <Staircase works={counted} h={n.h} picked={picked} pick={setPicked} />
        <Works mine={mine} setMine={setMine} picked={picked} pick={setPicked} changed={changed.length} reported={reported} report={report} reset={() => setMine(Object.fromEntries(WORKS.map((w) => [w.id, !w.flag])))} />
        <Cas works={counted.filter((w) => w.kind === "journal")} talks={credentialsFor(v.email, demo).filter((c) => c.status === "issued" && /presentation/i.test(c.kind))} />
      </div>
      <Rail watch={watch} setWatch={setWatch} />
    </div>
  );
}

/* ── Figures with their source strips ─────────────────────── */

/* ── Real numbers: OpenAlex by the ORCID iD on the profile ───────────── */

const REAL_FIGURES = [
  { key: "papers", label: "Papers", how: "Distinct works OpenAlex has for your ORCID iD." },
  { key: "citations", label: "Citations", how: "Citing works OpenAlex has linked to those papers." },
  { key: "h", label: "h-index", how: "The largest rank where the paper at that rank has at least that many citations." },
  { key: "i10", label: "i10-index", how: "Papers with 10 or more citations." },
] as const;

const NEXT_ROWS = [
  { title: "The paper list, with each paper's own count", when: "After your ORCID works sync into the Vault. Import them once and they stay.", page: "vault", cta: "Import papers" },
  { title: "The h-index staircase", when: "Drawn from that paper list, so it appears with it.", page: "vault", cta: "Import papers" },
  { title: "UGC CARE / PBAS score", when: "Needs a venue and your authorship role on each paper. It fills in as papers arrive.", page: "vault", cta: "Import papers" },
] as const;

/** Demo off: the sources as they are for this account. Only ORCID and OpenAlex are read today. */
const REAL_SOURCES = [
  { name: "ORCID", state: "Connected", note: "Your works list, and the iD every other source is matched by." },
  { name: "OpenAlex", state: "Read by your ORCID iD", note: "Works and citations. Free and open." },
  { name: "Crossref", state: "Not connected", note: "Titles, venues and dates for each DOI." },
  { name: "Semantic Scholar", state: "Not connected", note: "Citing papers it has parsed." },
  { name: "Scopus", state: "Not connected", note: "Needs your institution's key." },
  { name: "Google Scholar", state: "Not connected", note: "It has no API, so its numbers would be the ones you enter." },
];

export function RealNumbers() {
  const q = useOpenAlex();
  const state = liveState(q, (d) => d.status !== "ok");
  const d = q.data;
  const wq = useRealWorks();
  // Your 50 most-cited works: enough for the staircase and the list (the totals above count every work).
  const works = wq.data?.status === "ok" ? wq.data.works.slice(0, 50) : null;
  const [mine, setMine] = useState<Record<string, boolean>>({});
  const [picked, setPicked] = useState<string | null>(null);
  const [watch, setWatch] = useState(false);
  const certs = useMyCertificates();

  if (state === "loading")
    return (
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {REAL_FIGURES.map((f) => (
          <div key={f.key} className="h-[104px] animate-pulse rounded-xl border border-line bg-sunken" />
        ))}
      </div>
    );

  if (state === "error")
    return (
      <div className="rounded-2xl border border-line bg-surface py-6 shadow-card">
        <EmptyState
          scene="offline"
          title="OpenAlex did not answer"
          description="Nothing was lost. Your numbers come back when the source does."
          action={<Button variant="outline" onClick={() => window.location.reload()}>Try again</Button>}
        />
      </div>
    );

  if (!d || d.status === "no-orcid")
    return (
      <div className="rounded-2xl border border-line bg-surface py-6 shadow-card">
        <EmptyState
          scene="chart"
          title="Your research in numbers"
          description={
            d && "example" in d && d.example
              ? "The ORCID iD on your profile is ORCID's own example (a made-up researcher), so there's nothing to show. Add your real iD and your numbers come in from OpenAlex."
              : "Add your ORCID iD and your papers, citations, h-index and i10 come in from OpenAlex. It takes a minute and needs no password."
          }
          action={<Button variant="outline" render={<Link to="/$space/$page" params={{ space: "research", page: "profile" }} />}>Add ORCID iD</Button>}
        />
      </div>
    );

  // OpenAlex found a record, but under someone else's name: say whose, and never call those numbers yours.
  if (d.status === "ok" && d.matches === false)
    return (
      <div className="rounded-2xl border border-line bg-surface py-6 shadow-card">
        <EmptyState
          scene="search"
          title={`These numbers belong to ${d.name ?? "someone else"}`}
          description={`OpenAlex links the ORCID iD on your profile (${d.orcid}) to ${d.name ?? "another researcher"}, not to you, so they aren't shown as yours. Check the iD on your profile.`}
          action={<Button variant="outline" render={<Link to="/$space/$page" params={{ space: "research", page: "profile" }} />}>Check my ORCID</Button>}
        />
      </div>
    );

  if (d.status === "not-found")
    return (
      <div className="rounded-2xl border border-line bg-surface py-6 shadow-card">
        <EmptyState
          scene="search"
          title={`ORCID ${d.orcid} was not found`}
          description="OpenAlex has no author for that iD. Check the last digit, or add a different iD on your profile."
          action={<Button variant="outline" render={<Link to="/$space/$page" params={{ space: "research", page: "profile" }} />}>Check the iD</Button>}
        />
      </div>
    );

  if (d.status === "unavailable")
    return (
      <div className="rounded-2xl border border-line bg-surface py-6 shadow-card">
        <EmptyState
          scene="offline"
          title="OpenAlex is not reachable right now"
          description="Your ORCID iD is saved. The numbers fill in as soon as the source answers."
          action={<Button variant="outline" onClick={() => window.location.reload()}>Try again</Button>}
        />
      </div>
    );

  if (d.status !== "ok") return null;

  const values = { papers: d.works, citations: d.citations, h: d.h ?? 0, i10: d.i10 ?? 0 };

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
    <div className="flex min-w-0 flex-col gap-4">
      <section className="rounded-2xl border border-line bg-surface p-4 shadow-card">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <h2 className="text-[15px] font-semibold text-ink">Numbers you can stand behind</h2>
            <InfoTip>Read live from OpenAlex by the ORCID iD on your profile. No number here is typed in.</InfoTip>
          </div>
          <span className="rounded-md bg-sunken px-1.5 py-0.5 text-[10.5px] font-medium uppercase tracking-wide text-ink-3">OpenAlex</span>
        </div>
        <p className="mt-1 text-[12px] text-ink-3">
          {d.author} · ORCID {d.orcid}
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
          {REAL_FIGURES.map((f) => (
            <div key={f.key} className="min-w-0 rounded-xl border border-line p-3">
              <p className="text-[11.5px] text-ink-3">{f.label}</p>
              <NumberRoll value={values[f.key]} className="num mt-0.5 text-2xl font-semibold tracking-tight text-ink" />
              <p className="mt-1 text-[10.5px] leading-snug text-ink-3">{f.how}</p>
            </div>
          ))}
        </div>
      </section>

      {works && works.length > 0 && <RealWorksSections works={works} mine={mine} setMine={setMine} picked={picked} pick={setPicked} talks={(certs.data?.items ?? []).filter((c) => c.status === "issued" && /presentation/i.test(c.kind))} />}
      {!works && (
      <section className="rounded-2xl border border-line bg-surface p-4 shadow-card">
        <h2 className="text-[15px] font-semibold text-ink">What fills in next</h2>
        <ul className="mt-2 divide-y divide-line">
          {NEXT_ROWS.map((row) => (
            <li key={row.title} className="flex flex-wrap items-start justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="text-[13px] font-medium text-ink">{row.title}</p>
                <p className="mt-0.5 text-[12px] text-ink-2">{row.when}</p>
              </div>
              <Link to="/$space/$page" params={{ space: "research", page: row.page }} className="shrink-0 text-[12px] font-medium text-ink underline underline-offset-2">
                {row.cta}
              </Link>
            </li>
          ))}
        </ul>
      </section>
      )}
    </div>
    <Rail watch={watch} setWatch={setWatch} sources={REAL_SOURCES} />
    </div>
  );
}

/** Demo off: the staircase, the works list and the CAS estimate on your OpenAlex works (the designed sections). */
function RealWorksSections({ works, mine, setMine, picked, pick, talks }: { works: Work[]; mine: Record<string, boolean>; setMine: (m: Record<string, boolean>) => void; picked: string | null; pick: (id: string | null) => void; talks: { number: string; for: string; edition: { name: string; mode: string } }[] }) {
  const on = (w: Work) => mine[w.id] ?? true;
  const shown = Object.fromEntries(works.map((w) => [w.id, on(w)]));
  const counted = works.filter(on);
  const n = compute(counted);
  const changed = works.filter((w) => !on(w)).length;
  return (
    <>
      <Staircase works={counted.slice(0, 40)} h={n.h} picked={picked} pick={pick} />
      <Works all={works} mine={shown} setMine={setMine} picked={picked} pick={pick} changed={changed} reported={false} report={() => toast.success("Noted. Your numbers here leave those works out.")} reset={() => setMine({})} />
      <Cas works={counted.filter((w) => w.kind === "journal")} talks={talks} />
    </>
  );
}

function Figures({ n, base, open, setOpen }: { n: ReturnType<typeof compute>; base: ReturnType<typeof compute>; open: Metric | null; setOpen: (m: Metric | null) => void }) {
  const metrics: Metric[] = ["papers", "citations", "h", "i10"];
  return (
    <section className="rounded-2xl border border-line bg-surface p-4 shadow-card">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <h2 className="text-[15px] font-semibold text-ink">Numbers you can stand behind</h2>
          <InfoTip>Each number is computed here from the works you say are yours. The strip under it shows what the other sources count, so a committee sees the range, not one number picked from it.</InfoTip>
        </div>
        <span className="rounded-md bg-sunken px-1.5 py-0.5 text-[10.5px] font-medium uppercase tracking-wide text-ink-3">Sample</span>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
        {metrics.map((m) => {
          const delta = n[m] - base[m];
          return (
            <button
              key={m}
              type="button"
              aria-expanded={open === m}
              onClick={() => setOpen(open === m ? null : m)}
              className={cn("min-w-0 rounded-xl border p-3 text-left transition-colors", open === m ? "border-ink/30 bg-sunken" : "border-line hover:bg-sunken/60")}
            >
              <p className="text-[11.5px] text-ink-3">{LABEL[m]}</p>
              <div className="mt-0.5 flex items-baseline gap-1.5">
                <NumberRoll value={n[m]} className="num text-2xl font-semibold tracking-tight text-ink" />
                {delta !== 0 && <span className={cn("num text-[11px] font-medium", delta > 0 ? "text-ok" : "text-warn")}>{delta > 0 ? `+${delta}` : delta}</span>}
              </div>
              <Strip ours={n[m]} reads={READS[m]} />
            </button>
          );
        })}
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div key={open} initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="mt-3 rounded-xl bg-sunken p-3">
              <p className="text-[12px] text-ink-2">
                <b className="font-semibold text-ink">How we count {LABEL[open].toLowerCase()}:</b> {HOW[open]}
              </p>
              <ul className="mt-2 divide-y divide-line">
                <li className="flex items-start gap-3 py-2 text-[12px]">
                  <span className="num w-10 shrink-0 text-right font-semibold text-ink">{n[open]}</span>
                  <span className="min-w-0 text-ink-2">
                    <b className="font-medium text-ink">ScholarVault</b>, from the works below
                  </span>
                </li>
                {READS[open].map((r) => (
                  <li key={r.source} className="flex items-start gap-3 py-2 text-[12px]">
                    <span className={cn("num w-10 shrink-0 text-right font-medium", r.value === null ? "text-ink-3" : "text-ink")}>{r.value ?? "—"}</span>
                    <span className="min-w-0 text-ink-2">
                      <b className="font-medium text-ink">{r.source}</b> · {r.why}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

/** Where each source lands between the lowest and highest count. */
function Strip({ ours, reads }: { ours: number; reads: Read[] }) {
  const vals = [ours, ...reads.map((r) => r.value).filter((x): x is number => x !== null)];
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const at = (x: number) => (hi === lo ? 50 : ((x - lo) / (hi - lo)) * 100);
  return (
    <div className="mt-2.5">
      <div className="relative mx-1 h-3">
        <span className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-line-strong" />
        {reads.map((r) =>
          r.value === null ? null : <span key={r.source} title={`${r.source}: ${r.value}`} className="absolute top-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-ink-3 bg-surface" style={{ left: `${at(r.value)}%` }} />,
        )}
        <motion.span layout className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink ring-2 ring-surface" style={{ left: `${at(ours)}%` }} />
      </div>
      <p className="num mt-1 flex justify-between text-[10.5px] text-ink-3">
        <span>{lo}</span>
        <span>{reads.length} other {reads.length === 1 ? "source" : "sources"}</span>
        <span>{hi}</span>
      </p>
    </div>
  );
}

/* ── The h-index, drawn ───────────────────────────────────── */

const CAP = 20;
function Staircase({ works, h, picked, pick }: { works: Work[]; h: number; picked: string | null; pick: (id: string | null) => void }) {
  const sorted = [...works].sort((a, b) => b.cites - a.cites);
  const W = 640;
  const H = 230;
  const P = { l: 34, r: 10, t: 16, b: 28 };
  const slots = Math.max(sorted.length, 12);
  const bw = (W - P.l - P.r) / slots;
  const ph = H - P.t - P.b;
  const y = (c: number) => H - P.b - (Math.min(c, CAP) / CAP) * ph;
  const xAt = (rank: number) => P.l + rank * bw;
  const diag = Array.from({ length: Math.min(slots, CAP) + 1 }, (_, r) => `${xAt(r)},${y(r)}`).join(" ");
  return (
    <section className="rounded-2xl border border-line bg-surface p-4 shadow-card">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <h2 className="text-[15px] font-semibold text-ink">Your h-index, drawn</h2>
          <InfoTip>Your works, most cited first. The dashed line is where citations equal rank. Every bar that reaches the line before it crosses counts toward h; the shaded square is h by h.</InfoTip>
        </div>
        <p className="text-[12px] text-ink-2">
          <b className="num font-semibold text-ink">{h}</b> papers with at least {h} citations each
        </p>
      </div>
      <div className="-mx-4 mt-3 overflow-x-auto px-4">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[500px]" role="img" aria-label={`Bar chart of ${sorted.length} works by citations; h-index ${h}`}>
        {[0, 5, 10, 15, 20].map((t) => (
          <g key={t}>
            <line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} className="stroke-line" strokeWidth={1} />
            <text x={P.l - 6} y={y(t) + 3.5} textAnchor="end" className="fill-ink-3 text-[10px]">
              {t === CAP ? "20+" : t}
            </text>
          </g>
        ))}
        <motion.rect initial={false} animate={{ width: h * bw, y: y(h), height: H - P.b - y(h) }} x={P.l} className="fill-brand/10" />
        {sorted.map((w, i) => {
          const top = y(w.cites);
          const inH = i < h;
          const cut = w.cites > CAP;
          return (
            <g key={w.id} className="cursor-pointer" onClick={() => pick(picked === w.id ? null : w.id)}>
              <title>{`${w.title}: ${w.cites} citations`}</title>
              <motion.rect
                layout
                initial={false}
                animate={{ x: xAt(i) + bw * 0.18, y: top, height: H - P.b - top }}
                width={bw * 0.64}
                rx={2}
                className={cn(picked === w.id ? "fill-ink" : inH ? "fill-brand" : "fill-line-strong", "transition-colors")}
              />
              {cut && (
                <>
                  <path d={`M${xAt(i) + bw * 0.14} ${top + 9} l${bw * 0.18} -4 l${bw * 0.18} 4 l${bw * 0.18} -4 l${bw * 0.18} 4`} className="fill-none stroke-surface" strokeWidth={2} />
                  <text x={xAt(i) + bw / 2} y={top - 4} textAnchor="middle" className="fill-ink-2 text-[10px] font-medium">
                    {w.cites}
                  </text>
                </>
              )}
              <text x={xAt(i) + bw / 2} y={H - P.b + 14} textAnchor="middle" className="fill-ink-3 text-[9.5px]">
                {i + 1}
              </text>
            </g>
          );
        })}
        <polyline points={diag} className="fill-none stroke-ink-2" strokeWidth={1.25} strokeDasharray="4 3" />
        <text x={W - P.r} y={H - 4} textAnchor="end" className="fill-ink-3 text-[10px]">
          rank →
        </text>
      </svg>
      </div>
      <p className="mt-1 text-[11.5px] text-ink-3">The scale stops at 20 so the small bars stay readable. Taller bars are cut and carry their count.</p>
    </section>
  );
}

/* ── Works ────────────────────────────────────────────────── */

function Works({
  all = WORKS,
  mine,
  setMine,
  picked,
  pick,
  changed,
  reported,
  report,
  reset,
}: {
  all?: Work[];
  mine: Record<string, boolean>;
  setMine: (m: Record<string, boolean>) => void;
  picked: string | null;
  pick: (id: string | null) => void;
  changed: number;
  reported: boolean;
  report: () => void;
  reset: () => void;
}) {
  const list = [...all].sort((a, b) => Number(!!b.flag) - Number(!!a.flag) || b.cites - a.cites);
  return (
    <section className="rounded-2xl border border-line bg-surface shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line p-4">
        <div className="flex items-center gap-1.5">
          <h2 className="text-[15px] font-semibold text-ink">The works behind them</h2>
          <InfoTip>Everything the sources matched to you. Switch off what isn't yours and every number above recomputes. Sources keep their own matches; the team can report a wrong one for you.</InfoTip>
        </div>
        <p className="text-[12px] text-ink-3">
          {all.filter((w) => mine[w.id]).length} of {all.length} counted
        </p>
      </div>
      <AnimatePresence initial={false}>
        {changed > 0 && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="flex flex-wrap items-center gap-2 border-b border-line bg-sunken px-4 py-2.5 text-[12px] text-ink-2">
              <Info className="size-3.5 shrink-0 text-ink-3" />
              <span className="min-w-0 flex-1">
                You changed {changed} {changed === 1 ? "match" : "matches"}. Your numbers here use them now; OpenAlex still has its own.
              </span>
              <Button size="xs" variant="ghost" onClick={reset}>
                Undo
              </Button>
              <Button size="xs" variant="outline" onClick={report} disabled={reported}>
                <Flag /> {reported ? "With the team" : "Ask the team to report it"}
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <ul className="divide-y divide-line">
        {list.map((w) => (
          <li key={w.id} className={cn("flex items-start gap-3 px-4 py-3 transition-colors", picked === w.id && "bg-sunken", !mine[w.id] && "opacity-60")}>
            <button type="button" onClick={() => pick(picked === w.id ? null : w.id)} className="min-w-0 flex-1 text-left">
              <p className="text-[13px] font-medium leading-snug text-ink">{w.title}</p>
              <p className="mt-0.5 text-[11.5px] text-ink-3">
                {w.venue} · {w.year} · <span className="font-mono">{w.doi}</span>
              </p>
              <p className="mt-1 flex flex-wrap items-center gap-1 text-[10.5px] text-ink-3">
                <span className="rounded bg-sunken px-1.5 py-px capitalize text-ink-2">{w.kind}</span>
                {w.via.map((s) => (
                  <span key={s} className="rounded border border-line px-1.5 py-px">
                    {s}
                  </span>
                ))}
              </p>
              {w.flag && (
                <p className="mt-1.5 flex items-start gap-1.5 rounded-lg bg-warn-wash px-2 py-1.5 text-[11.5px] text-warn">
                  <AlertTriangle className="mt-px size-3.5 shrink-0" /> {w.flag}
                </p>
              )}
            </button>
            <div className="flex shrink-0 flex-col items-end gap-1.5">
              <span className="num text-[13px] font-semibold text-ink">{w.cites}</span>
              <Switch checked={mine[w.id]} onCheckedChange={(c) => setMine({ ...mine, [w.id]: c })} aria-label={`${w.title}: counts as mine`} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ── UGC CAS estimate ─────────────────────────────────────── */

type CasRow = { authors: number; role: Role; jif: number };

function Cas({ works, talks }: { works: Work[]; talks: { number: string; for: string; edition: { name: string; mode: string } }[] }) {
  const [humanities, setHumanities] = useState(false);
  const [target, setTarget] = useState(50);
  const [edits, setEdits] = useState<Record<string, Partial<CasRow>>>({});
  const [venues, setVenues] = useState<Record<string, Venue>>({});
  const rows = works.map((w) => {
    const r: CasRow = { authors: w.authors, role: w.role, jif: w.jif, ...edits[w.id] };
    const baseP = humanities ? 10 : 8;
    const aug = augment(r.jif);
    const s = share(r.authors, r.role);
    return { w, r, baseP, aug, s, pts: r2((baseP + aug) * s.f) };
  });
  const cat1 = r2(rows.reduce((t, x) => t + x.pts, 0));
  const talkRows = talks.map((t) => ({ t, venue: venues[t.number] ?? ("india" as Venue) }));
  const raw = talkRows.reduce((t, x) => t + VENUE[x.venue].pts, 0);
  const cap = r2(target * 0.1);
  const cat2 = Math.min(raw, cap);
  const total = r2(cat1 + cat2);
  const set = (id: string, p: Partial<CasRow>) => setEdits({ ...edits, [id]: { ...edits[id], ...p } });

  const csv = () => {
    const head = "Item,Base,Impact factor points,Share,Points";
    const a = rows.map((x) => `"${x.w.title.replace(/"/g, "'")}",${x.baseP},${x.aug},${x.s.f.toFixed(3)},${x.pts}`);
    const b = talkRows.map((x) => `"Presented: ${x.t.for.replace(/"/g, "'")}",${VENUE[x.venue].pts},0,1,${VENUE[x.venue].pts}`);
    const tail = [`Category 1 (papers),,,,${cat1}`, `Category 2 (presentations) raw,,,,${raw}`, `Category 2 counted (cap ${cap}),,,,${cat2}`, `Estimate,,,,${total}`];
    const blob = new Blob([[head, ...a, ...b, ...tail].join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const el = document.createElement("a");
    el.href = url;
    el.download = "ugc-cas-research-score-working.csv";
    el.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="rounded-2xl border border-line bg-surface shadow-card">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line p-4">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <GraduationCap className="size-4 text-ink-3" />
            <h2 className="text-[15px] font-semibold text-ink">UGC CAS research score</h2>
            <InfoTip>An estimate using the UGC 2018 rules: points per paper by impact factor, shared by authorship, plus presentations capped at 10% of the score you need. Your institution decides what it accepts; impact factors you type are yours to evidence.</InfoTip>
          </div>
          <p className="mt-0.5 text-[12px] text-ink-3">Journal papers you count above, and presentations with a ScholarVault certificate.</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="relative grid size-16 place-items-center">
            <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90">
              <circle cx="18" cy="18" r="15.5" className="fill-none stroke-sunken" strokeWidth="3" />
              <motion.circle cx="18" cy="18" r="15.5" className={cn("fill-none", total >= target ? "stroke-ok" : "stroke-brand")} strokeWidth="3" strokeLinecap="round" strokeDasharray="97.4" initial={false} animate={{ strokeDashoffset: 97.4 * (1 - Math.min(1, total / Math.max(1, target))) }} />
            </svg>
            <span className="num text-[13px] font-semibold text-ink">{total}</span>
          </div>
          <div className="text-[12px]">
            <p className="text-ink-2">
              of <b className="num text-ink">{target}</b> you need
            </p>
            <p className={cn("font-medium", total >= target ? "text-ok" : "text-ink-3")}>{total >= target ? "Clears it" : `${r2(target - total)} to go`}</p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-4 border-b border-line px-4 py-3">
        <label className="flex flex-col gap-1 text-[11.5px] text-ink-3">
          Score you need
          <input type="number" min={1} max={500} value={target} onChange={(e) => setTarget(Math.max(1, Number(e.target.value) || 1))} className="num h-8 w-24 rounded-lg border border-line bg-surface px-2 text-[13px] text-ink" />
        </label>
        <div className="flex flex-col gap-1 text-[11.5px] text-ink-3">
          Your faculty
          <div className="flex gap-1 rounded-lg bg-sunken p-0.5" role="radiogroup" aria-label="Faculty">
            {[false, true].map((hm) => (
              <button key={String(hm)} type="button" role="radio" aria-checked={humanities === hm} onClick={() => setHumanities(hm)} className="tap relative rounded-md px-2.5 py-1 text-[11.5px] font-medium text-ink-2 aria-checked:text-ink">
                {humanities === hm && <motion.span layoutId="cas-faculty" className="absolute inset-0 rounded-md bg-surface shadow-sm" transition={{ type: "spring", stiffness: 500, damping: 36 }} />}
                <span className="relative">{hm ? "Humanities, 10 a paper" : "Sciences, 8 a paper"}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="px-4 pt-3">
        <p className="text-[11px] font-medium uppercase tracking-wide text-ink-3">Category 1 · papers</p>
      </div>
      <ul className="divide-y divide-line">
        {rows.map(({ w, r, baseP, aug, s, pts }) => (
          <li key={w.id} className="grid grid-cols-1 gap-2 px-4 py-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
            <div className="min-w-0">
              <p className="truncate text-[13px] font-medium text-ink">{w.title}</p>
              <p className="num mt-0.5 text-[11.5px] text-ink-3">
                ({baseP} + {aug}) × {s.say} = <b className="font-semibold text-ink">{pts}</b>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select value={r.role} onChange={(e) => set(w.id, { role: e.target.value as Role })} aria-label="Your role" className="h-8 rounded-lg border border-line bg-surface px-2 text-[12px] text-ink">
                {(Object.keys(ROLE) as Role[]).map((k) => (
                  <option key={k} value={k}>
                    {ROLE[k]}
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-1 text-[11.5px] text-ink-3">
                Authors
                <input type="number" min={1} max={30} value={r.authors} onChange={(e) => set(w.id, { authors: Math.max(1, Number(e.target.value) || 1) })} className="num h-8 w-14 rounded-lg border border-line bg-surface px-2 text-[12px] text-ink" />
              </label>
              <label className="flex items-center gap-1 text-[11.5px] text-ink-3">
                Impact factor
                <input type="number" min={0} step={0.1} value={r.jif} onChange={(e) => set(w.id, { jif: Math.max(0, Number(e.target.value) || 0) })} className="num h-8 w-16 rounded-lg border border-line bg-surface px-2 text-[12px] text-ink" />
              </label>
            </div>
          </li>
        ))}
        {rows.length === 0 && <li className="px-4 py-3 text-[12.5px] text-ink-3">No journal papers counted. Switch some on above.</li>}
      </ul>

      <div className="mt-1 flex items-center justify-between border-t border-line px-4 pt-3">
        <p className="text-[11px] font-medium uppercase tracking-wide text-ink-3">Category 2 · presentations</p>
        <p className="num text-[11.5px] text-ink-3">
          {raw} earned, {cat2} counted (cap {cap})
        </p>
      </div>
      <ul className="divide-y divide-line">
        {talkRows.map(({ t, venue }) => (
          <li key={t.number} className="grid grid-cols-1 gap-2 px-4 py-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
            <div className="min-w-0">
              <p className="truncate text-[13px] font-medium text-ink">{t.for.replace(/^Presented /, "")}</p>
              <p className="mt-0.5 text-[11.5px] text-ink-3">
                {t.edition.name} · certificate {t.number}
              </p>
            </div>
            <select value={venue} onChange={(e) => setVenues({ ...venues, [t.number]: e.target.value as Venue })} aria-label="Kind of conference" className="h-8 rounded-lg border border-line bg-surface px-2 text-[12px] text-ink">
              {(Object.keys(VENUE) as Venue[]).map((k) => (
                <option key={k} value={k}>
                  {VENUE[k].label} · {VENUE[k].pts}
                </option>
              ))}
            </select>
          </li>
        ))}
        {talkRows.length === 0 && <li className="px-4 py-3 text-[12.5px] text-ink-3">No presentation certificates yet.</li>}
      </ul>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-4 py-3">
        <p className="num text-[12px] text-ink-2">
          {cat1} from papers + {cat2} from presentations = <b className="font-semibold text-ink">{total}</b> · estimate
        </p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={csv}>
            <Download /> The working, as CSV
          </Button>
          <Button size="sm" variant="ghost" render={<Link to="/$space/$page" params={{ space: "research", page: "cv" }} />}>
            <FileText /> UGC CAS CV
          </Button>
        </div>
      </div>
    </section>
  );
}

/* ── Rail ─────────────────────────────────────────────────── */

const SOURCES = [
  { name: "ORCID", state: "Connected", note: "Your works list, and the iD every other source is matched by." },
  { name: "OpenAlex", state: "Read by your ORCID iD", note: "Works and citations. Free and open." },
  { name: "Crossref", state: "Read by DOI", note: "Titles, venues and dates for each DOI." },
  { name: "Semantic Scholar", state: "Read by DOI", note: "Citing papers it has parsed." },
  { name: "Scopus", state: "Syncing", note: "Reading with your institution's key. Its counts may still grow." },
  { name: "Google Scholar", state: "Typed by you", note: "It has no API, so its numbers are the ones you entered." },
];

function Rail({ watch, setWatch, sources = SOURCES }: { watch: boolean; setWatch: (b: boolean) => void; sources?: { name: string; state: string; note: string }[] }) {
  return (
    <aside className="flex min-w-0 flex-col gap-4">
      <section className="rounded-2xl border border-line bg-surface p-4 shadow-card">
        <div className="flex items-start gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-sunken text-ink-2">
            <BellRing className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold text-ink">Tell me when a number changes</p>
            <p className="mt-0.5 text-[11.5px] text-ink-3">A new citation, a new match, or a source that starts to disagree. Once a week at most.</p>
          </div>
          <Switch
            checked={watch}
            onCheckedChange={(c) => {
              setWatch(c);
              if (c) {
                systemNote("check", "Watching your numbers", "You'll hear when a citation or a match changes them. Once a week at most.", "/research/numbers");
                toast.success("You'll hear when they change");
              }
            }}
            aria-label="Tell me when a number changes"
          />
        </div>
      </section>
      <section className="rounded-2xl border border-line bg-surface p-4 shadow-card">
        <h3 className="text-[13px] font-semibold text-ink">Where they come from</h3>
        <ul className="mt-2 flex flex-col gap-2.5">
          {sources.map((s) => (
            <li key={s.name} className="text-[12px]">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-ink">{s.name}</span>
                <span className={cn("rounded px-1.5 py-px text-[10.5px]", s.state === "Syncing" ? "bg-info-wash text-info" : s.state === "Typed by you" ? "bg-warn-wash text-warn" : s.state === "Not connected" ? "bg-sunken text-ink-3" : "bg-ok-wash text-ok")}>{s.state}</span>
              </div>
              <p className="mt-0.5 text-[11.5px] text-ink-3">{s.note}</p>
            </li>
          ))}
        </ul>
        <Button size="sm" variant="outline" className="mt-3 w-full" render={<Link to="/$space/$page" params={{ space: "research", page: "connectors" }} />}>
          <Plug /> Connect a source
        </Button>
      </section>
      <section className="rounded-2xl border border-line bg-surface p-4 shadow-card">
        <h3 className="text-[13px] font-semibold text-ink">Use them</h3>
        <div className="mt-2 flex flex-col gap-1.5">
          <Button size="sm" variant="ghost" className="justify-start" render={<Link to="/$space/$page" params={{ space: "research", page: "cv" }} />}>
            <FileText /> Put them in your CV
          </Button>
          <Button size="sm" variant="ghost" className="justify-start" render={<Link to="/$space/$page" params={{ space: "research", page: "showcase" }} />}>
            <LayoutGrid /> Show them on your showcase
          </Button>
        </div>
      </section>
    </aside>
  );
}
