/**
 * Papers and submissions (/research/papers): every paper you're an author on,
 * sorted by whose move it is. Designed fresh from production's Submissions job
 * (status, reviewer word, the file, the paper ID), not its table.
 *
 *   pipeline   one bar, a segment per state, sized by count. A segment is a
 *              filter: press it to see only those papers.
 *   list       papers grouped as Needs you, With the conference, Settled.
 *              Each row: the conference, your role, a five-stop track and
 *              the state in words.
 *   detail     the paper in full: what happened (with each email and
 *              whether it arrived), the reviewers' notes, every file version
 *              with its fingerprint, the authors, and "Write to the
 *              organizers", which lands in their inbox and comes back to
 *              yours. Beside the list on wide screens, a sheet on small ones.
 *
 * Data: papersFor() and the flow store. With real data on these are
 * conference_submissions (+ their events, files and reviews) for the signed-in
 * author, guest submissions matched by verified email included.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Check, CircleAlert, Download, FileText, Mail, MailCheck, MailX, MessageSquareText, Search, Send, ShieldCheck, Telescope, X } from "lucide-react";
import { CopyButton } from "@/components/hairline/copy-button";
import { EmptyState } from "@/components/hairline/empty-state";
import { NumberRoll } from "@/components/hairline/number-roll";
import { RelativeTime } from "@/components/hairline/relative-time";
import { toast } from "@/components/hairline/toast-stack";
import { Hint, HintGroup, InfoTip } from "@/components/hint";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetPopup } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { useDemo } from "@/app/demo";
import { useTokenGetter } from "@/app/api";
import { useQueryClient } from "@tanstack/react-query";
import { messageOrganizers } from "@/app/real/researcher";
import { useViewer } from "@/app/conference/viewer";
import { papersFor, type Paper, type PaperEvent } from "@/app/public/records";
import { TOPIC_LABEL, useFlow, writeToOrganizers, type PaperFlow, type PaperTopic } from "@/app/flow/store";

const EASE = [0.16, 1, 0.3, 1] as const;

type State = "check" | "changes" | "review" | "accepted" | "closed" | "linked";
const STATE: Record<State, { label: string; chip: string; bar: string; note: string }> = {
  check: { label: "First check", chip: "bg-sunken text-ink-2", bar: "bg-ink-3", note: "The organizers check scope, completeness and length before review." },
  changes: { label: "Changes asked", chip: "bg-warn-wash text-warn", bar: "bg-warn", note: "Something to fix and send back before a date." },
  review: { label: "In review", chip: "bg-brand-wash text-brand-ink", bar: "bg-brand", note: "With reviewers. Nothing for you to do." },
  linked: { label: "Linked co-author", chip: "bg-ok-wash text-ok", bar: "bg-ok", note: "Your original record is linked to the accepted paper. No presenter action is required." },
  accepted: { label: "Accepted", chip: "bg-ok-wash text-ok", bar: "bg-ok", note: "Accepted to present." },
  closed: { label: "Not taken", chip: "bg-sunken text-ink-3", bar: "bg-line-strong", note: "Not taken this time. The reason is on the paper." },
};
const ORDER: State[] = ["changes", "check", "review", "accepted", "linked", "closed"];

function stateOf(p: Paper): State {
  if (p.linkedReference) return "linked";
  if (p.screening === "revision_required" || p.decision === "minor_revision" || p.decision === "major_revision") return "changes";
  if (p.decision === "accepted") return "accepted";
  if (p.screening === "failed" || p.decision === "rejected") return "closed";
  if (p.screening === "pending") return "check";
  return "review";
}

type Row = { p: Paper; state: State; mine: boolean; needs?: string; updated: string };
type Group = "needs" | "waiting" | "settled";
const GROUP_LABEL: Record<Group, string> = { needs: "Needs you", waiting: "With the conference", settled: "Settled" };

function useRows() {
  const [demo] = useDemo();
  const v = useViewer();
  const flow = useFlow();
  return useMemo(() => {
    // Demo off: papersFor gives the account's real papers (usePapersSync), in the same shape.
    return papersFor(v.email, demo)
      .map((p): Row => {
        const state = stateOf(p);
        const mine = p.authors.some((a) => a.email === v.email && a.presenting);
        const needs =
          state === "changes" ? `Send the revised file${p.revisionDue ? ` by ${fmt(p.revisionDue)}` : ""}` : state === "accepted" && mine && p.registration?.payment !== "paid" ? "Register to present" : undefined;
        const updated = [...p.events].sort((a, b) => b.at.localeCompare(a.at))[0]?.at ?? p.submittedAt;
        return { p, state, mine, needs, updated };
      })
      .sort((a, b) => b.updated.localeCompare(a.updated));
    // flow: papersFor reads the store, so a revision sent elsewhere shows here.
  }, [demo, v.email, flow]);
}

const fmt = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
const groupOf = (r: Row): Group => (r.needs ? "needs" : r.state === "check" || r.state === "review" ? "waiting" : "settled");

import { useSearch } from "@tanstack/react-router";
import { useQuery, skipToken } from "@tanstack/react-query";
export function MyPapers() {
  const [demo] = useDemo();
  const qc = useQueryClient();
  const sync = useQuery({ queryKey:["me-papers"],queryFn:skipToken });
  const {record} = useSearch({strict:false}) as {record?:string};
  const rows = useRows();
  const flow = useFlow();
  const [only, setOnly] = useState<State | null>(null);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const wide = useWide();
  useEffect(()=>{if(typeof record==="string" && record){setOnly(null);setQ(record);setOpen(null);}},[record]);

  const shown = useMemo(() => (rows ?? []).filter((r) => (!only || r.state === only) && `${r.p.title} ${r.p.reference} ${r.p.edition.name}`.toLowerCase().includes(q.trim().toLowerCase())), [rows, only, q]);
  // On a wide screen the first paper that needs you is open from the start.
  useEffect(() => {
    if (wide && !open && shown.length) setOpen((shown.find((r) => r.needs) ?? shown[0]).p.reference);
  }, [wide, shown, open]);
  if (!demo && !rows.length && !sync.data) return <div className="rounded-xl border border-line bg-surface p-4 text-sm" role="status">{sync.isError ? <>Couldn’t load your papers. <button className="underline" onClick={()=>void qc.refetchQueries({queryKey:["me-papers"]})}>Try again</button></> : "Loading your papers…"}</div>;

  if (!rows || rows.length === 0)
    return (
      <div className="rounded-2xl border border-line bg-surface py-6 shadow-card">
        <EmptyState
          scene="inbox"
          title="No papers yet"
          description={rows ? "Papers you send to a conference on ScholarVault gather here, signed in or not, matched by your confirmed email." : "Papers you send to conferences gather here, with whose move it is."}
          secondaryAction={{ label: "Find a call for papers", href: "/research/conferences" }}
        />
      </div>
    );

  const current = rows.find((r) => r.p.reference === open) ?? null;
  const groups = (["needs", "waiting", "settled"] as Group[]).map((g) => ({ g, items: shown.filter((r) => groupOf(r) === g) })).filter((x) => x.items.length);

  return (
    <div className="flex flex-col gap-4">
      <Pipeline rows={rows} only={only} onOnly={setOnly} />
      <div className={cn("grid gap-4", wide && "grid-cols-[minmax(0,1fr)_minmax(380px,440px)]")}>
        <section className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full min-w-0 sm:w-auto sm:flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 z-10 size-3.5 -translate-y-1/2 text-ink-3" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by title, reference or conference" aria-label="Search your papers" className="pl-8" />
            </div>
            <Button size="sm" variant="outline" className="h-9 max-sm:flex-1" render={<Link to="/$space/$page" params={{ space: "research", page: "integrity" }} />}>
              <ShieldCheck /> Check before sending
            </Button>
            <Button size="sm" className="h-9 max-sm:flex-1" render={<Link to="/$space/$page" params={{ space: "research", page: "conferences" }} />}>
              <Telescope /> Find a call
            </Button>
          </div>
          {groups.length === 0 && (
            <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-line-strong px-4 py-8 text-center">
              <p className="text-[13px] text-ink-2">Nothing matches.</p>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setQ("");
                  setOnly(null);
                }}
              >
                Show every paper
              </Button>
            </div>
          )}
          {groups.map(({ g, items }) => (
            <div key={g} className="flex flex-col gap-2">
              <h2 className={cn("px-1 text-[11px] font-semibold uppercase tracking-wide", g === "needs" ? "text-warn" : "text-ink-3")}>
                {GROUP_LABEL[g]} · {items.length}
              </h2>
              <ul className="flex flex-col gap-2">
                <AnimatePresence initial={false}>
                  {items.map((r) => (
                    <motion.li key={r.p.reference} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.3, ease: EASE }}>
                      <PaperRow r={r} active={open === r.p.reference} onOpen={() => setOpen(r.p.reference)} />
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
            </div>
          ))}
        </section>
        {wide && current && (
          <aside className="sticky top-4 max-h-[calc(100dvh-6rem)] self-start overflow-y-auto rounded-2xl border border-line bg-surface shadow-card">
            <AnimatePresence mode="wait">
              <motion.div key={current.p.reference} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -8 }} transition={{ duration: 0.25, ease: EASE }}>
                <Detail r={current} flow={flow.papers[current.p.reference]} />
              </motion.div>
            </AnimatePresence>
          </aside>
        )}
      </div>
      {!wide && <PaperSheet r={current} flow={current ? flow.papers[current.p.reference] : undefined} onClose={() => setOpen(null)} />}
    </div>
  );
}

function useWide() {
  const q = "(min-width: 1280px)";
  const [wide, setWide] = useState(() => typeof window !== "undefined" && window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const on = () => setWide(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return wide;
}

/* ── the pipeline bar ───────────────────────────────────── */

function Pipeline({ rows, only, onOnly }: { rows: Row[]; only: State | null; onOnly: (s: State | null) => void }) {
  const counts = ORDER.map((s) => ({ s, n: rows.filter((r) => r.state === s).length }));
  const needs = rows.filter((r) => r.needs).length;
  return (
    <section className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="flex items-baseline gap-2">
            <NumberRoll value={rows.length} from={0} className="num text-3xl font-semibold tracking-tight text-ink" />
            <span className="text-[13px] text-ink-2">{rows.length === 1 ? "paper" : "papers"} you're an author on</span>
          </p>
          <p className="mt-0.5 text-xs text-ink-3">{needs ? `${needs} ${needs === 1 ? "needs" : "need"} you now.` : "Nothing needs you now."}</p>
        </div>
        {only && (
          <Button size="xs" variant="ghost" onClick={() => onOnly(null)}>
            <X /> Show all
          </Button>
        )}
      </div>
      <HintGroup>
        <div className="mt-4 flex h-3 gap-1 overflow-hidden rounded-full pointer-coarse:overflow-visible">
          {counts
            .filter((c) => c.n)
            .map((c, i) => (
              <Hint key={c.s} label={`${STATE[c.s].label}: ${c.n}. ${STATE[c.s].note}`}>
                <motion.button
                  type="button"
                  aria-label={`Show only ${STATE[c.s].label.toLowerCase()} (${c.n})`}
                  aria-pressed={only === c.s}
                  onClick={() => onOnly(only === c.s ? null : c.s)}
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1, opacity: only && only !== c.s ? 0.3 : 1 }}
                  transition={{ delay: i * 0.08, duration: 0.6, ease: EASE }}
                  style={{ flexGrow: c.n, transformOrigin: "left" }}
                  className={cn("tap relative h-full basis-0 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring/50", STATE[c.s].bar)}
                />
              </Hint>
            ))}
        </div>
      </HintGroup>
      <ul className="mt-3 flex flex-wrap gap-1.5 pointer-coarse:gap-2">
        {counts.map((c) => (
          <li key={c.s}>
            <button
              type="button"
              disabled={!c.n}
              onClick={() => onOnly(only === c.s ? null : c.s)}
              className={cn(
                "tap relative inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] transition-colors disabled:opacity-40 pointer-coarse:min-h-9",
                only === c.s ? "border-ink bg-ink text-paper" : "border-line text-ink-2 hover:border-line-strong hover:text-ink",
              )}
            >
              <span className={cn("size-2 rounded-full", STATE[c.s].bar)} />
              {STATE[c.s].label}
              <span className="num font-semibold">{c.n}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ── one paper in the list ──────────────────────────────── */

const STOPS = ["Sent", "First check", "Review", "Decision", "Registered"];
function stopOf(r: Row) {
  const { p, state } = r;
  if (p.registration?.payment === "paid") return 5;
  if (state === "accepted" || state === "closed" || state === "linked") return 4;
  if (p.screening === "passed" || p.decision !== "pending") return 2;
  if (state === "changes") return 1;
  return 1;
}

function PaperRow({ r, active, onOpen }: { r: Row; active: boolean; onOpen: () => void }) {
  const { p } = r;
  const stop = stopOf(r);
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-current={active || undefined}
      className={cn(
        "group flex w-full flex-col gap-3 rounded-2xl border bg-surface p-3.5 text-left shadow-card outline-none transition-[border-color,transform] duration-200 hover:-translate-y-px hover:border-line-strong focus-visible:ring-2 focus-visible:ring-ring/50",
        active ? "border-ink" : "border-line",
      )}
    >
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-brand/25 bg-brand-wash text-[10px] font-bold text-brand-ink">{p.edition.mark}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13.5px] font-semibold leading-snug text-ink">{p.title}</span>
          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-ink-3">
            <span className="num">{p.reference}</span>
            <span>{p.type}</span>
            <span>{p.edition.name}</span>
            <span className={cn("rounded-full px-1.5 py-px font-medium", r.mine ? "bg-ink text-paper" : "bg-sunken text-ink-2")}>{r.mine ? "You present" : "Co-author"}</span>
          </span>
        </span>
        <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-medium", STATE[r.state].chip)}>{STATE[r.state].label}</span>
      </div>
      <div className="flex items-center gap-3">
        <ol className="flex flex-1 items-center gap-1" aria-label={`Reached: ${STOPS[Math.max(0, stop - 1)]}`}>
          {STOPS.map((s, i) => (
            <li key={s} className={cn("h-1 flex-1 rounded-full", i < stop ? (r.state === "changes" && i === stop - 1 ? "bg-warn" : "bg-ink") : "bg-sunken")} title={s} />
          ))}
        </ol>
        <span className="shrink-0 text-[10.5px] text-ink-3">
          <RelativeTime date={r.updated} />
        </span>
      </div>
      {r.needs && (
        <span className="flex items-center gap-1.5 rounded-lg bg-warn-wash/60 px-2.5 py-1.5 text-[12px] font-medium text-warn">
          <CircleAlert className="size-3.5" /> {r.needs}
          <ArrowRight className="ml-auto size-3.5 transition-transform group-hover:translate-x-0.5" />
        </span>
      )}
    </button>
  );
}

/* ── the paper in full ──────────────────────────────────── */

function useNarrow() {
  const [narrow, setNarrow] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches);
  useEffect(() => {
    const m = window.matchMedia("(max-width: 767px)");
    const on = () => setNarrow(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return narrow;
}

function PaperSheet({ r, flow, onClose }: { r: Row | null; flow?: PaperFlow; onClose: () => void }) {
  const narrow = useNarrow();
  const [last, setLast] = useState(r);
  useEffect(() => {
    if (r) setLast(r);
  }, [r]);
  const shown = r ?? last;
  return (
    <Sheet open={Boolean(r)} onOpenChange={(o) => !o && onClose()}>
      <SheetPopup side={narrow ? "bottom" : "right"} className={cn(narrow ? "max-h-[92dvh] rounded-t-2xl" : "max-w-lg")}>
        <div className="overflow-y-auto">{shown && <Detail r={shown} flow={flow} />}</div>
      </SheetPopup>
    </Sheet>
  );
}

function Block({ title, tip, children }: { title: string; tip?: ReactNode; children: ReactNode }) {
  return (
    <section className="border-t border-line px-5 py-4">
      <div className="mb-2.5 flex items-center gap-1.5">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-ink-3">{title}</h3>
        {tip && <InfoTip>{tip}</InfoTip>}
      </div>
      {children}
    </section>
  );
}

function Detail({ r, flow }: { r: Row; flow?: PaperFlow }) {
  const [demo] = useDemo();
  const { p } = r;
  const [more, setMore] = useState(false);
  const events = [...p.events].sort((a, b) => b.at.localeCompare(a.at));
  const files = [...(flow?.files ?? [])].sort((a, b) => b.v - a.v);
  return (
    <div className="flex flex-col">
      <header className="px-5 pb-4 pt-5">
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-ink-3">
          <span className={cn("rounded-full px-2 py-0.5 font-medium", STATE[r.state].chip)}>{STATE[r.state].label}</span>
          <span>{p.edition.name}</span>·<span>{p.track}</span>
        </div>
        <h2 className="mt-2 text-[17px] font-semibold leading-snug tracking-tight text-ink">{p.title}</h2>
        <div className="mt-2 flex items-center gap-1 rounded-lg bg-sunken py-1 pl-2.5 pr-1">
          <span className="num min-w-0 flex-1 truncate text-[12px] text-ink-2">{p.reference}</span>
          <CopyButton text={p.reference} label="Copy reference" size="xs" variant="ghost" />
        </div>
        {p.linkedReference&&<p className="mt-3 rounded-xl border border-line bg-paper p-3 text-sm">Linked as co-author to accepted paper <strong>{p.linkedReference}</strong>. Your own submission and files are retained. No separate presenter registration is required.</p>}
        {r.needs && (
          <div className="mt-3 rounded-xl border border-warn/40 bg-warn-wash/40 p-3">
            <p className="text-[13px] font-semibold text-ink">{r.needs}</p>
            <p className="mt-0.5 text-xs text-ink-2">{r.state === "changes" ? "Tick off each note and send the new version on the paper's page." : "Pick your category and pay on the paper's page."}</p>
          </div>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" render={<Link to="/p/$reference" params={{ reference: p.reference }} search={{ from: "papers" } as never} />}>
            {r.state === "changes" ? "Send the revised file" : "Open the paper's page"} <ArrowRight />
          </Button>
          {r.state === "accepted" && r.mine && p.registration?.payment !== "paid" && (
            <Button size="sm" variant="outline" render={<Link to="/p/$reference/register" params={{ reference: p.reference }} search={{ from: "papers" } as never} />}>
              Register
            </Button>
          )}
        </div>
      </header>

      {flow?.ask && flow.ask.notes.length > 0 && (
        <Block title={`Notes from ${flow.ask.from}`} tip="What the organizers asked you to change. Tick and answer each one on the paper's page; they see your answers with the new file.">
          <ul className="flex flex-col gap-1.5">
            {flow.ask.notes.map((n) => (
              <li key={n.id} className="flex items-start gap-2 text-[12.5px] leading-snug text-ink-2">
                <span className={cn("mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border", n.done ? "border-ok bg-ok text-white" : "border-line-strong")}>{n.done && <Check className="size-2.5" strokeWidth={3} />}</span>
                <span className={cn(n.done && "text-ink-3 line-through")}>{n.text}</span>
              </li>
            ))}
          </ul>
        </Block>
      )}

      <Block title="Abstract">
        <p className={cn("text-[12.5px] leading-relaxed text-ink-2", !more && "line-clamp-3")}>{p.abstract}</p>
        <button type="button" onClick={() => setMore((m) => !m)} className="mt-1 text-[11.5px] font-medium text-ink-2 hover:text-ink">
          {more ? "Show less" : "Read all of it"}
        </button>
        <div className="mt-2 flex flex-wrap gap-1">
          {p.keywords.map((k) => (
            <span key={k} className="rounded-full bg-sunken px-2 py-0.5 text-[10.5px] text-ink-2">
              {k}
            </span>
          ))}
        </div>
      </Block>

      <Block title="Authors">
        <ul className="flex flex-col gap-2">
          {p.authors.map((a) => (
            <li key={a.email} className="flex items-center gap-2.5">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-sunken text-[10px] font-semibold text-ink-2">
                {a.name
                  .split(" ")
                  .map((w) => w[0])
                  .join("")
                  .slice(0, 2)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12.5px] text-ink">{a.name}</span>
                <span className="block truncate text-[11px] text-ink-3">{a.institution}</span>
              </span>
              <span className="flex shrink-0 gap-1">
                {a.corresponding && <span className="rounded-full bg-sunken px-1.5 py-px text-[10px] text-ink-2">Corresponding</span>}
                {a.presenting && <span className="rounded-full bg-sunken px-1.5 py-px text-[10px] text-ink-2">Presents</span>}
              </span>
            </li>
          ))}
        </ul>
        {p.origin === "guest" && (
          <p className="mt-2.5 flex items-center gap-1.5 text-[11px] text-ink-3">
            <Mail className="size-3" /> Sent without signing in; matched to your account by your confirmed email.
          </p>
        )}
      </Block>

      {files.length > 0 && (
        <Block title="Files" tip="Every version you sent. The fingerprint (SHA-256) proves which file the organizers have; it changes if one byte changes.">
          <ul className="flex flex-col gap-1.5">
            {files.map((f, i) => (
              <li key={f.v} className="flex items-center gap-2.5 rounded-lg border border-line px-2.5 py-2">
                <FileText className="size-4 shrink-0 text-ink-3" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] text-ink">{f.name}</span>
                  <span className="num block text-[10.5px] text-ink-3">
                    v{f.v} · {(f.size / 1_048_576).toFixed(1)} MB · {fmt(f.at)} · {f.sha.slice(0, 10)}
                  </span>
                </span>
                {i === 0 && <span className="rounded-full bg-ok-wash px-1.5 py-px text-[10px] font-medium text-ok">Current</span>}
                <HintGroup>
                  <Hint label={f.url ? "Download this version" : demo ? "Sample file: there's nothing to download in the demo" : "The conference keeps this copy; it opens from the paper's page"}>
                    <Button size="icon-xs" variant="ghost" aria-label={`Download v${f.v}`} disabled={!f.url} render={f.url ? <a href={f.url} download={f.name} /> : undefined}>
                      <Download />
                    </Button>
                  </Hint>
                </HintGroup>
              </li>
            ))}
          </ul>
        </Block>
      )}

      <Block title="What happened" tip="Each step, newest first, with the email it sent and whether it arrived.">
        <ol className="relative flex flex-col gap-3 before:absolute before:bottom-1 before:left-[5px] before:top-1 before:w-px before:bg-line">
          {events.map((e, i) => (
            <li key={e.id} className="relative flex gap-3 pl-0">
              <span className={cn("relative mt-1 size-[11px] shrink-0 rounded-full border-2 border-surface", i === 0 ? "bg-ink" : "bg-line-strong")} />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-baseline justify-between gap-x-2">
                  <span className="text-[12.5px] font-medium text-ink">{e.title}</span>
                  <span className="text-[10.5px] text-ink-3">
                    <RelativeTime date={e.at} />
                  </span>
                </span>
                {e.body && <span className="mt-0.5 block text-[11.5px] leading-snug text-ink-2">{e.body}</span>}
                {e.email && <EmailMark email={e.email} />}
              </span>
            </li>
          ))}
        </ol>
      </Block>

      <Block title="Write to the organizers" tip="Goes to the organizers' inbox for this conference, and to their email. Their answer comes back to your inbox.">
        <WriteForm p={p} />
      </Block>
    </div>
  );
}

function EmailMark({ email }: { email: NonNullable<PaperEvent["email"]> }) {
  const bad = email.status === "bounced";
  const Icon = bad ? MailX : email.status === "delivered" ? MailCheck : Mail;
  return (
    <span className={cn("mt-1 inline-flex items-center gap-1 rounded-full px-1.5 py-px text-[10.5px]", bad ? "bg-bad-wash text-bad" : "bg-sunken text-ink-3")}>
      <Icon className="size-3" /> "{email.template}" {bad ? "bounced" : email.status}
    </span>
  );
}

export function WriteForm({ p, revision=false }: { p: Paper; revision?:boolean }) {
  const [topic, setTopic] = useState<PaperTopic | null>(revision?"question":null);
  const [text, setText] = useState("");
  const [sent, setSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [demo] = useDemo();
  const token = useTokenGetter();
  const qc = useQueryClient();
  const send = async (t: PaperTopic) => {
    const body = revision ? "Revision request: "+text.trim() : text.trim();
    if (demo) {
      writeToOrganizers(p.reference, t, body, p.edition.name);
      setSent(true);
      toast.success("Sent to the organizers", { description: `${TOPIC_LABEL[t]} about ${p.reference}.` });
      return;
    }
    // Real: a notice to the conference's chairs and organizers, and a receipt in your inbox.
    setSending(true);
    try {
      await messageOrganizers(p.reference, t, body, await token());
      void qc.invalidateQueries({ queryKey: ["me-notifications"] });
      setSent(true);
      toast.success("Sent to the organizers", { description: `${TOPIC_LABEL[t]} about ${p.reference}.` });
    } catch (e) {
      toast.error("Not sent", { description: e instanceof Error ? e.message : "Try again in a minute." });
    } finally {
      setSending(false);
    }
  };
  if (sent)
    return (
      <div className="flex items-start gap-2 rounded-xl bg-ok-wash/50 p-3 text-[12.5px] text-ink-2">
        <Check className="mt-0.5 size-4 shrink-0 text-ok" />
        <span>
          Sent to the {p.edition.name} organizers. {demo ? "It's in this paper's history, and their answer comes to your inbox." : "A receipt is in your inbox, and their answer comes there too."}{" "}
          <button type="button" onClick={() => (setSent(false), setTopic(revision?"question":null), setText(""))} className="font-medium text-ink underline-offset-2 hover:underline">
            Write another
          </button>
        </span>
      </div>
    );
  return (
    <div className="flex flex-col gap-2.5">
      <div className={revision?"hidden":"flex flex-wrap gap-1.5"} role="radiogroup" aria-label="What it's about">
        {(Object.keys(TOPIC_LABEL) as PaperTopic[]).map((t) => (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={topic === t}
            onClick={() => setTopic(t)}
            className={cn("rounded-full border px-2.5 py-1 text-[11.5px] transition-colors", topic === t ? "border-ink bg-ink text-paper" : "border-line text-ink-2 hover:border-line-strong")}
          >
            {TOPIC_LABEL[t]}
          </button>
        ))}
      </div>
      <AnimatePresence initial={false}>
        {topic && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: EASE }} className="overflow-hidden">
            <div className="flex flex-col gap-2">
              {topic === "withdraw" && <p className="rounded-lg bg-warn-wash/50 px-2.5 py-2 text-[11.5px] text-warn">The organizers confirm a withdrawal. Until they do, the paper stays where it is.</p>}
              <Textarea
                rows={3}
                value={text}
                onChange={(e) => setText(e.target.value)}
                aria-label="Your message"
                placeholder={revision?"What needs correcting in your submission?":topic === "authors" ? "Who to add or remove, and their institution and email" : topic === "withdraw" ? "Why you're withdrawing (optional for them, helpful for you)" : "Your question"}
                className="text-[12.5px]"
              />
              <Button
                size="sm"
                className="self-end"
                disabled={text.trim().length < 6 || sending}
                onClick={() => void send(topic)}
              >
                <Send /> Send
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {!topic && (
        <p className="flex items-center gap-1.5 text-[11px] text-ink-3">
          <MessageSquareText className="size-3" /> Pick what it's about to write.
        </p>
      )}
    </div>
  );
}
