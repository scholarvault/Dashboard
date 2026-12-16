/**
 * Citation map (/research/map): one paper of yours in the middle of the work
 * around it. Same job as production's literature map (a seed paper, what it
 * cites, what cites it, the most-cited around it, inspect and re-seed),
 * drawn fresh as a time map:
 *
 *   across    the year. Older work it builds on sits left, newer work that
 *             builds on it right, so the shape of the field reads at a glance.
 *   up        how often each paper is cited (log scale), so the papers that
 *             matter rise to the top. Dot size says the same.
 *   lines     who cites whom, drawn for the paper in the centre.
 *   inspect   press a dot: what it is, how it relates, centre the map on it.
 *   watch     "Tell me when someone new cites this": a standing alert that
 *             lands in your inbox.
 *
 * Demo: invented papers on Crossref's test prefix. With real data on, the
 * Worker builds the graph from OpenAlex and Semantic Scholar, as production
 * does.
 */
import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Bell, BellRing, Crosshair, ExternalLink, Filter } from "lucide-react";
import { EmptyState } from "@/components/hairline/empty-state";
import { toast } from "@/components/hairline/toast-stack";
import { InfoTip } from "@/components/hint";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useDemo } from "@/app/demo";
import { systemNote } from "@/app/flow/store";
import { Link } from "@tanstack/react-router";
import { useRealMap } from "@/app/real/researcher";

const EASE = [0.16, 1, 0.3, 1] as const;

type P = { id: string; title: string; authors: string; year: number; venue: string; cites: number; mine?: boolean; refs: string[] };

/** A small field around the viewer's paper. Invented, marked Sample on the page. */
const PAPERS: P[] = [
  { id: "seed", title: "Edge caching for research data portals", authors: "Das, Pillai, R.", year: 2022, venue: "Proc. Systems in Practice", cites: 41, mine: true, refs: ["a1", "a2", "a3", "a4", "a5"] },
  { id: "a1", title: "Content delivery for scientific archives", authors: "Okafor, Lin", year: 2014, venue: "Journal of Data Systems", cites: 820, refs: [] },
  { id: "a2", title: "Cache placement under bursty academic traffic", authors: "Mehta", year: 2017, venue: "Networks and Society", cites: 210, refs: ["a1"] },
  { id: "a3", title: "Measuring portal latency across Indian universities", authors: "Rao, Iyer", year: 2019, venue: "Indian Computing Review", cites: 64, refs: ["a2"] },
  { id: "a4", title: "Edge functions for read-heavy workloads", authors: "Garcia, Tan", year: 2020, venue: "Systems Letters", cites: 390, refs: ["a1", "a2"] },
  { id: "a5", title: "Invalidation that researchers can trust", authors: "Novak", year: 2021, venue: "Proc. Data Infrastructure", cites: 95, refs: ["a4"] },
  { id: "c1", title: "Caching thesis repositories at the edge", authors: "Bose, Nair", year: 2023, venue: "Digital Libraries Today", cites: 18, refs: ["seed", "a4"] },
  { id: "c2", title: "Low-cost search over regional-language theses", authors: "Pillai, Verma, R.", year: 2023, venue: "Proc. Systems in Practice", cites: 9, refs: ["seed", "c1"] },
  { id: "c3", title: "A benchmark for research portal performance", authors: "Kim, Ahmed", year: 2024, venue: "Journal of Data Systems", cites: 57, refs: ["seed", "a3", "a4"] },
  { id: "c4", title: "Serving datasets to low-bandwidth campuses", authors: "Mensah", year: 2024, venue: "Networks and Society", cites: 23, refs: ["seed", "c3"] },
  { id: "c5", title: "Edge caching for telemedicine records", authors: "R., Das", year: 2025, venue: "Health Systems Engineering", cites: 6, refs: ["seed", "c3"] },
  { id: "c6", title: "What breaks when portals go to the edge", authors: "Haddad, Lin", year: 2025, venue: "Systems Letters", cites: 31, refs: ["seed", "a5", "c3"] },
  { id: "c7", title: "Federated mirrors for open theses", authors: "Sato", year: 2026, venue: "Digital Libraries Today", cites: 2, refs: ["c1", "c2"] },
];

const W = 760;
const H = 360;
const PAD = { l: 44, r: 20, t: 28, b: 34 };
const Y0 = 2013;
const Y1 = 2027;
const x = (year: number) => PAD.l + ((Math.min(Y1, Math.max(Y0, year)) - Y0) / (Y1 - Y0)) * (W - PAD.l - PAD.r);
const y = (cites: number) => H - PAD.b - (Math.log10(cites + 1) / Math.log10(1001)) * (H - PAD.t - PAD.b);
const r = (cites: number) => 4 + Math.sqrt(cites) * 0.45;

/** Same year, close citation counts: nudge apart so dots don't sit on each other. */
function positions(list: P[]) {
  const out = new Map<string, { cx: number; cy: number }>();
  const seen: { cx: number; cy: number }[] = [];
  for (const p of list) {
    let cx = x(p.year);
    const cy = y(p.cites);
    while (seen.some((s) => Math.abs(s.cx - cx) < 14 && Math.abs(s.cy - cy) < 14)) cx += 16;
    seen.push({ cx, cy });
    out.set(p.id, { cx, cy });
  }
  return out;
}

export function CitationMap() {
  const [demo] = useDemo();
  // Demo off: the map is built from OpenAlex around one of your works (by the ORCID on your profile).
  const [realWork, setRealWork] = useState<string | null>(null);
  const real = useRealMap(realWork);
  const live = !demo && real.data?.status === "ok" ? real.data : null;
  const papers: P[] = live ? live.papers : PAPERS;
  const by = useMemo(() => new Map(papers.map((p) => [p.id, p])), [papers]);
  const seed = live ? live.seed : "seed";
  const [ownCenter, setOwnCenter] = useState("seed");
  const [ownPick, setPick] = useState<string | null>("seed");
  const center = live ? live.center : ownCenter;
  const pick = live && !(ownPick && by.has(ownPick)) ? live.center : ownPick;
  const setCenter = (id: string) => (live ? (setRealWork(id), setPick(id)) : setOwnCenter(id));
  const [show, setShow] = useState<"both" | "builds" | "built">("both");
  const [min, setMin] = useState(0);
  const [watched, setWatched] = useState<string[]>([]);

  const c = by.get(center);
  const cites = (a: string, b: string) => Boolean(by.get(a)?.refs.includes(b));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const related = useMemo(() => papers.filter((p) => p.id !== center && (cites(center, p.id) || cites(p.id, center))), [center, papers]);
  const visible = papers.filter((p) => p.cites >= min || p.id === center);
  const pos = useMemo(() => positions(papers), [papers]);
  const role = (id: string) => (id === center ? "center" : cites(center, id) ? "builds" : cites(id, center) ? "built" : "other");
  const picked = pick ? by.get(pick) : null;

  if (!demo && (real.isLoading || !real.live)) return <div className="h-72 animate-pulse rounded-2xl bg-sunken" aria-busy="true" />;
  if (!demo && !live)
    return (
      <div className="rounded-2xl border border-line bg-surface py-6 shadow-card">
        <EmptyState
          scene="inbox"
          title="Map a paper's neighbourhood"
          description={
            real.data?.status === "no-orcid"
              ? "Add your ORCID iD to your profile: the map starts from your most-cited paper on OpenAlex, with what it builds on to its left and what builds on it to its right."
              : real.data?.status === "no-works"
                ? "OpenAlex has no works for your ORCID iD yet. Once it lists one, the map draws its neighbourhood."
                : "OpenAlex didn't answer. Nothing was lost; try again in a minute."
          }
        />
        {real.data?.status === "no-orcid" && (
          <div className="mt-3 flex justify-center">
            <Button size="sm" render={<Link to="/$space/$page" params={{ space: "research", page: "profile" }} />}>
              Add your ORCID iD
            </Button>
          </div>
        )}
      </div>
    );
  if (!c) return null;

  const watch = (p: P) => {
    if (watched.includes(p.id)) return;
    setWatched((w) => [...w, p.id]);
    systemNote("check", `Watching who cites "${p.title}"`, "When a new paper cites it, you get a notice here with the citing sentence.", "/research/map");
    toast.success("You'll hear when someone new cites it");
  };

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
      <section className="min-w-0 rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-medium uppercase tracking-wide text-ink-3">In the centre</p>
            <h2 className="text-[15px] font-semibold leading-snug tracking-tight text-ink">{c.title}</h2>
            <p className="text-[11.5px] text-ink-3">
              {c.authors} · {c.year} · {related.filter((p) => role(p.id) === "builds").length} it builds on, {related.filter((p) => role(p.id) === "built").length} build on it
            </p>
          </div>
          {demo ? <span className="rounded bg-sunken px-1.5 py-0.5 text-[10px] text-ink-3">Sample field</span> : <span className="rounded bg-sunken px-1.5 py-0.5 text-[10px] text-ink-3">OpenAlex</span>}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <div className="flex gap-1 rounded-lg bg-sunken p-0.5" role="radiogroup" aria-label="Which links to draw">
            {(
              [
                ["both", "Both ways"],
                ["builds", "It builds on"],
                ["built", "Builds on it"],
              ] as const
            ).map(([k, label]) => (
              <button key={k} type="button" role="radio" aria-checked={show === k} onClick={() => setShow(k)} className="tap relative rounded-md px-2.5 py-1 text-[11.5px] font-medium text-ink-2 aria-checked:text-ink">
                {show === k && <motion.span layoutId="map-show" className="absolute inset-0 rounded-md bg-surface shadow-sm" transition={{ type: "spring", stiffness: 500, damping: 36 }} />}
                <span className="relative">{label}</span>
              </button>
            ))}
          </div>
          <label className="ml-auto flex items-center gap-2 text-[11.5px] text-ink-2">
            <Filter className="size-3.5 text-ink-3" /> Cited at least
            <input type="range" min={0} max={100} step={5} value={min} onChange={(e) => setMin(Number(e.target.value))} className="w-24 accent-[var(--ink)]" aria-label="Minimum citations" />
            <span className="num w-7 text-ink">{min}</span>
          </label>
        </div>

        <div className="mt-3 overflow-x-auto">
          <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full min-w-[560px]" role="img" aria-label={`Papers around ${c.title}, by year and citations`}>
            {/* axes: light gridlines, labels in the muted ink */}
            {[2014, 2016, 2018, 2020, 2022, 2024, 2026].map((yr) => (
              <g key={yr}>
                <line x1={x(yr)} x2={x(yr)} y1={PAD.t} y2={H - PAD.b} className="stroke-line" strokeDasharray="2 4" />
                <text x={x(yr)} y={H - PAD.b + 16} textAnchor="middle" className="fill-ink-3 text-[10px]">
                  {yr}
                </text>
              </g>
            ))}
            {[1, 10, 100, 1000].map((v) => (
              <g key={v}>
                <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} className="stroke-line" />
                <text x={PAD.l - 8} y={y(v) + 3} textAnchor="end" className="num fill-ink-3 text-[10px]">
                  {v}
                </text>
              </g>
            ))}
            <text x={PAD.l} y={H - 4} className="fill-ink-3 text-[10px]">
              Year →
            </text>
            <text x={PAD.l - 8} y={12} textAnchor="end" className="fill-ink-3 text-[10px]">
              Cited ↑
            </text>

            {/* links for the centre paper */}
            {related
              .filter((p) => visible.includes(p) && (show === "both" || role(p.id) === show))
              .map((p) => {
                const a = pos.get(center)!;
                const b = pos.get(p.id)!;
                const mx = (a.cx + b.cx) / 2;
                return (
                  <motion.path
                    key={`${center}-${p.id}`}
                    d={`M${a.cx},${a.cy} C${mx},${a.cy} ${mx},${b.cy} ${b.cx},${b.cy}`}
                    fill="none"
                    initial={{ pathLength: 0, opacity: 0 }}
                    animate={{ pathLength: 1, opacity: 1 }}
                    transition={{ duration: 0.7, ease: EASE }}
                    className={cn(role(p.id) === "built" ? "stroke-brand" : "stroke-ink-3", pick === p.id ? "stroke-[2]" : "stroke-[1.2]")}
                    strokeOpacity={pick && pick !== p.id && pick !== center ? 0.25 : 0.7}
                  />
                );
              })}

            {/* the papers */}
            {visible.map((p) => {
              const { cx, cy } = pos.get(p.id)!;
              const k = role(p.id);
              const dim = k === "other";
              return (
                <g
                  key={p.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`${p.title}, ${p.year}, cited ${p.cites} times`}
                  onClick={() => setPick(p.id)}
                  onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setPick(p.id))}
                  className="cursor-pointer outline-none [&:focus-visible>circle:first-child]:stroke-ring"
                >
                  <motion.circle
                    cx={cx}
                    cy={cy}
                    initial={{ r: 0 }}
                    animate={{ r: k === "center" ? r(p.cites) + 3 : r(p.cites) }}
                    transition={{ type: "spring", stiffness: 300, damping: 22 }}
                    className={cn(k === "center" ? "fill-ink" : k === "built" ? "fill-brand" : k === "builds" ? "fill-ink-3" : "fill-line-strong", "stroke-surface stroke-2")}
                    opacity={dim ? 0.45 : 1}
                  />
                  {pick === p.id && <circle cx={cx} cy={cy} r={r(p.cites) + 7} fill="none" className="stroke-ink" strokeWidth={1.5} />}
                  {p.mine && <circle cx={cx} cy={cy} r={2.2} className="fill-surface" />}
                </g>
              );
            })}
          </svg>
        </div>
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-ink-2">
          <li className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-ink" /> In the centre
          </li>
          <li className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-ink-3" /> It builds on
          </li>
          <li className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-brand" /> Builds on it
          </li>
          <li className="inline-flex items-center gap-1.5">
            <span className="size-2.5 rounded-full bg-line-strong" /> Nearby
          </li>
          <li className="inline-flex items-center gap-1.5">
            <InfoTip>Up is how often a paper is cited, on a log scale: each line is ten times the one below. A bigger dot says the same.</InfoTip> How to read it
          </li>
        </ul>
      </section>

      <aside className="flex min-w-0 flex-col gap-4 xl:sticky xl:top-4 xl:self-start">
        <AnimatePresence mode="wait">
          {picked && (
            <motion.section key={picked.id + center} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25, ease: EASE }} className="rounded-2xl border border-line bg-surface p-4 shadow-card">
              <p className={cn("text-[11px] font-medium", role(picked.id) === "built" ? "text-brand-ink" : "text-ink-3")}>
                {role(picked.id) === "center" ? (picked.mine ? "Your paper, in the centre" : "In the centre") : role(picked.id) === "builds" ? "The centre paper cites it" : role(picked.id) === "built" ? "It cites the centre paper" : "Nearby, not linked to the centre"}
              </p>
              <h3 className="mt-1 text-[14px] font-semibold leading-snug text-ink">{picked.title}</h3>
              <p className="mt-0.5 text-[11.5px] text-ink-3">
                {picked.authors} · {picked.venue} · {picked.year}
              </p>
              <dl className="mt-3 grid grid-cols-2 gap-2">
                <div className="rounded-lg bg-paper px-2.5 py-2">
                  <dt className="text-[10.5px] text-ink-3">Cited by</dt>
                  <dd className="num text-[17px] font-semibold text-ink">{picked.cites}</dd>
                </div>
                <div className="rounded-lg bg-paper px-2.5 py-2">
                  <dt className="text-[10.5px] text-ink-3">It cites</dt>
                  <dd className="num text-[17px] font-semibold text-ink">{picked.refs.length}</dd>
                </div>
              </dl>
              <div className="mt-3 flex flex-col gap-2">
                {picked.id !== center && (
                  <Button size="sm" onClick={() => setCenter(picked.id)}>
                    <Crosshair /> Put it in the centre
                  </Button>
                )}
                {picked.mine && demo && (
                  <Button size="sm" variant={watched.includes(picked.id) ? "secondary" : "outline"} onClick={() => watch(picked)} disabled={watched.includes(picked.id)}>
                    {watched.includes(picked.id) ? <BellRing /> : <Bell />} {watched.includes(picked.id) ? "Watching for new citations" : "Tell me when someone new cites this"}
                  </Button>
                )}
                {demo ? (
                  <Button size="sm" variant="ghost" disabled title="Sample papers have no page to open">
                    <ExternalLink /> Open the paper
                  </Button>
                ) : (
                  <Button size="sm" variant="ghost" render={<a href={`https://openalex.org/works/${picked.id}`} target="_blank" rel="noreferrer" />}>
                    <ExternalLink /> Open the paper
                  </Button>
                )}
              </div>
            </motion.section>
          )}
        </AnimatePresence>
        <section className="rounded-2xl border border-line bg-surface p-4 shadow-card">
          <h3 className="text-[13px] font-semibold text-ink">Most cited around it</h3>
          <ol className="mt-2 flex flex-col">
            {[...papers]
              .filter((p) => p.id !== center)
              .sort((a, b) => b.cites - a.cites)
              .slice(0, 4)
              .map((p, i) => (
                <li key={p.id}>
                  <button type="button" onClick={() => setPick(p.id)} className="flex w-full items-start gap-2.5 rounded-lg px-1.5 py-1.5 text-left transition-colors hover:bg-paper">
                    <span className="num mt-0.5 w-4 text-[11px] text-ink-3">{i + 1}</span>
                    <span className="min-w-0 flex-1 text-[12.5px] leading-snug text-ink">{p.title}</span>
                    <span className="num text-[11.5px] text-ink-2">{p.cites}</span>
                  </button>
                </li>
              ))}
          </ol>
          {center !== seed && (
            <Button size="sm" variant="ghost" className="mt-2" onClick={() => (setCenter(seed), setPick(seed))}>
              Back to your paper
            </Button>
          )}
        </section>
      </aside>
    </div>
  );
}
