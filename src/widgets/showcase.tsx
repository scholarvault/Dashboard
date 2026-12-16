/**
 * What a researcher (and a reviewer) shows the world: numbers pulled from
 * several sources and checked against each other, and a showcase of
 * awards, certificates, roles and grants, each marked with how it is
 * verified. Both can be shared as a card, a link or an embed.
 * Sample data for layout review.
 */
import { OrcidConnect } from "@/app/profile/OrcidConnect";
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Award,
  BadgeCheck,
  BookOpenCheck,
  CalendarOff,
  Check,
  ChevronDown,
  Clock3,
  Code2,
  Copy,
  Download,
  FileCheck2,
  GraduationCap,
  HandCoins,
  Lightbulb,
  Link2,
  Medal,
  Mic,
  Paperclip,
  Pin,
  Plus,
  RefreshCw,
  Share2,
  Star,
  Tags,
  Trophy,
  UsersRound,
  X,
} from "lucide-react";
import { DropdownMenu } from "@/components/hairline/dropdown-menu";
import { LiveQR } from "@/components/hairline/live-qr";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { liveState, useMyCertificates, ownNumbers, useOpenAlex, useResearch, useReviewHome } from "@/app/api";
import { useResearcherOverview } from "@/app/real/researcher";
import { useDemo } from "@/app/demo";
import { useNavigate } from "@tanstack/react-router";
import { Meter, Ring, SampleNote, Seg, Source, Tag, Widget, type WidgetState } from "./kit";
import { SOURCES, SourceStack, SourceTile, type SourceId } from "./sources";

/* ── Research in numbers ─────────────────────────────────── */

type MetricId = "papers" | "citations" | "h" | "i10" | "talks" | "ready";

type SourceRead = { id: SourceId; value: string; basis: string; status: "agrees" | "differs" | "missing" | "not connected" | "no data" | "one source" };

const METRICS: { id: MetricId; label: string; value: string; range?: string; feeds: SourceId[]; reads: SourceRead[]; why?: string }[] = [
  {
    id: "papers",
    label: "Papers",
    value: "14",
    range: "12–17 across sources",
    feeds: ["orcid", "openalex", "crossref"],
    reads: [
      { id: "orcid", value: "15", basis: "Works list you keep on ORCID", status: "differs" },
      { id: "openalex", value: "14", basis: "Matched to you by ORCID iD", status: "agrees" },
      { id: "scopus", value: "12", basis: "Indexed journals and proceedings only", status: "differs" },
      { id: "scholar", value: "17", basis: "Includes 2 preprints and a thesis", status: "differs" },
    ],
    why: "One ORCID work is a duplicate of a DOI already counted, so 14 distinct papers.",
  },
  {
    id: "citations",
    label: "Citations",
    value: "212",
    range: "168–264",
    feeds: ["openalex", "crossref", "semantic"],
    reads: [
      { id: "openalex", value: "212", basis: "Citing works with a DOI", status: "agrees" },
      { id: "semantic", value: "205", basis: "Citing works it has parsed", status: "agrees" },
      { id: "scopus", value: "168", basis: "Citations from indexed sources only", status: "differs" },
      { id: "scholar", value: "264", basis: "Includes theses, slides and duplicates", status: "differs" },
      { id: "wos", value: "—", basis: "Needs an institutional subscription", status: "not connected" },
    ],
  },
  {
    id: "h",
    label: "h-index",
    value: "7",
    range: "6–9",
    feeds: ["openalex", "crossref"],
    reads: [
      { id: "scholarvault", value: "7", basis: "Recomputed: 14 DOI-matched works, duplicates merged", status: "agrees" },
      { id: "openalex", value: "7", basis: "Its own count for your author ID", status: "agrees" },
      { id: "scopus", value: "6", basis: "Leaves out 2 conference papers it does not index", status: "differs" },
      { id: "scholar", value: "9", basis: "Self-reported profile; counts preprints separately", status: "differs" },
      { id: "orcid", value: "—", basis: "ORCID holds your works, not citation counts", status: "no data" },
    ],
    why: "We take the citations of each matched paper, sort, and count h. Sources that disagree by more than 2 are named, with the reason.",
  },
  {
    id: "i10",
    label: "i10-index",
    value: "5",
    feeds: ["openalex"],
    reads: [
      { id: "scholarvault", value: "5", basis: "Papers with 10 or more citations", status: "agrees" },
      { id: "scholar", value: "6", basis: "Self-reported profile", status: "differs" },
    ],
  },
  {
    id: "talks",
    label: "Submitted · presented",
    value: "6 · 4",
    feeds: ["scholarvault"],
    reads: [{ id: "scholarvault", value: "6 · 4", basis: "Your submissions and presentation certificates here", status: "agrees" }],
  },
  {
    id: "ready",
    label: "Profile readiness",
    value: "86%",
    feeds: ["scholarvault"],
    reads: [{ id: "scholarvault", value: "86%", basis: "Missing: a Scopus Author ID", status: "agrees" }],
  },
];

const READ_TONE: Record<SourceRead["status"], string> = {
  agrees: "bg-ok-wash text-ok",
  differs: "bg-warn-wash text-warn",
  missing: "bg-bad-wash text-bad",
  "not connected": "bg-sunken text-ink-3",
  "no data": "bg-sunken text-ink-3",
  "one source": "bg-sunken text-ink-2",
};

/**
 * Signed in, the numbers come from OpenAlex (by the ORCID iD on the
 * profile) and from ScholarVault's own records. Only one outside source is
 * read so far, so nothing claims to be cross-checked yet.
 */
function useLiveMetrics() {
  const oa = useOpenAlex();
  const research = useResearch();
  if (!oa.live) return null;
  const state: WidgetState | undefined = oa.error ? "error" : oa.isLoading || !oa.data ? "loading" : oa.data.status === "unavailable" ? "error" : ownNumbers(oa.data) ? "active" : "empty";
  if (oa.data?.status !== "ok") return { state, metrics: [] as typeof METRICS, orcid: oa.data && "orcid" in oa.data ? oa.data.orcid : null };
  const a = oa.data;
  const fromOpenAlex = (value: number | null, basis: string): SourceRead[] => [{ id: "openalex", value: value === null ? "—" : value.toLocaleString("en-IN"), basis, status: value === null ? "no data" : "one source" }];
  const subs = research.data?.submissions.filter((s) => s.stage !== "draft" && s.stage !== "withdrawn").length;
  const presented = research.data?.credentials.filter((c) => c.type === "presentation" || c.type === "speaker").length;
  const metrics: typeof METRICS = [
    { id: "papers", label: "Papers", value: a.works.toLocaleString("en-IN"), range: "OpenAlex", feeds: ["openalex"], reads: fromOpenAlex(a.works, `Works matched to ORCID ${a.orcid}`) },
    { id: "citations", label: "Citations", value: a.citations.toLocaleString("en-IN"), range: "OpenAlex", feeds: ["openalex"], reads: fromOpenAlex(a.citations, "Citing works OpenAlex has linked to you") },
    { id: "h", label: "h-index", value: a.h === null ? "—" : String(a.h), range: "OpenAlex", feeds: ["openalex"], reads: fromOpenAlex(a.h, `OpenAlex's own count for author ${a.author}`) },
    { id: "i10", label: "i10-index", value: a.i10 === null ? "—" : String(a.i10), range: "OpenAlex", feeds: ["openalex"], reads: fromOpenAlex(a.i10, "Papers with 10 or more citations") },
    {
      id: "talks",
      label: "Submitted · presented",
      value: subs === undefined ? "…" : `${subs} · ${presented ?? 0}`,
      range: "ScholarVault",
      feeds: ["scholarvault"],
      reads: [{ id: "scholarvault", value: subs === undefined ? "…" : `${subs} · ${presented ?? 0}`, basis: "Your submissions and presentation certificates here", status: "one source" }],
    },
  ];
  return { state, metrics, orcid: a.orcid };
}

export function ResearchNumbersWidget() {
  const [pick, setPick] = useState<MetricId>("h");
  const live = useLiveMetrics();
  const metrics = live ? live.metrics : METRICS;
  const m = metrics.find((x) => x.id === pick) ?? metrics[0];
  return (
    <Widget
      title="Your research in numbers"
      icon={<GraduationCap />}
      meta={live ? "from OpenAlex · more sources to come" : "4 of 6 sources · cross-checked"}
      span={3}
      skeleton="metric"
      state={live?.state}
      source={live ? "OpenAlex" : "Scopus"}
      working="Syncing Scopus · 2 of 4 sources done"
      actions={live ? undefined : <ShareDialog kind="numbers" />}
      footer={live ? <Source>public data from OpenAlex, by your ORCID iD</Source> : <SampleNote />}
      empty={{ custom: <NumbersEmpty />, title: "", body: "" }}
    >
      {m && (
        // Small: tiles in two columns, sources below. Medium: three columns.
        // Large: tiles on the left, what each source says on the right.
        <div className="flex flex-col gap-3 @3xl:flex-row @3xl:items-stretch @3xl:gap-4">
          <div className="grid grid-cols-2 gap-2 @md:grid-cols-3 @3xl:w-[46%] @3xl:shrink-0 @3xl:content-start">
            {metrics.map((x) => (
              <button
                key={x.id}
                type="button"
                onClick={() => setPick(x.id)}
                aria-pressed={pick === x.id}
                className={cn("flex min-w-0 flex-col gap-0.5 rounded-xl border p-2.5 text-left transition-colors @md:p-3", pick === x.id ? "border-brand bg-brand-wash/40" : "border-line hover:bg-sunken/60")}
              >
                <span className="flex min-w-0 items-center justify-between gap-1 text-[11px] text-ink-3">
                  <span className="truncate">{x.label}</span>
                  <SourceStack ids={x.feeds} className="hidden shrink-0 @sm:inline-flex" />
                </span>
                <span className="num truncate text-xl font-semibold tracking-tight text-ink @md:text-2xl">{x.value}</span>
                {x.id === "ready" ? <Meter value={86} className="mt-1" /> : <span className="truncate text-[11px] text-ink-3">{x.range ?? "one source"}</span>}
              </button>
            ))}
          </div>
          <SourcesPanel m={m} live={Boolean(live)} />
        </div>
      )}
    </Widget>
  );
}

/** What each source says about one number: a range strip, then one row per source. */
function SourcesPanel({ m, live }: { m: (typeof METRICS)[number]; live: boolean }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-line">
      <div className="flex items-center gap-2 border-b border-line bg-sunken/50 px-3 py-2">
        <BadgeCheck className="size-4 shrink-0 text-ok" />
        <p className="min-w-0 truncate text-[13px] font-medium text-ink">
          {m.label}: {m.value}
          <span className="hidden font-normal text-ink-3 @md:inline"> · what each source says</span>
        </p>
        {!live && (
          <Button size="xs" variant="ghost" className="ml-auto shrink-0" aria-label="Sync now">
            <RefreshCw /> <span className="hidden @md:inline">Sync now</span>
          </Button>
        )}
      </div>
      <RangeStrip reads={m.reads} value={m.value} />
      <ul className="divide-y divide-line">
        {m.reads.map((r) => (
          <li key={r.id} className="flex items-center gap-2.5 px-3 py-2 @md:gap-3">
            <SourceTile id={r.id} size="sm" className="@md:hidden" />
            <SourceTile id={r.id} className="hidden @md:grid" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-medium text-ink">{SOURCES[r.id].name}</p>
              <p className="hidden truncate text-xs text-ink-3 @sm:block">{r.basis}</p>
            </div>
            <span className="num shrink-0 text-right text-[15px] font-semibold text-ink @md:w-12">{r.value}</span>
            <span title={r.status} className={cn("size-2 shrink-0 rounded-full @lg:hidden", DOT_TONE[r.status])} />
            <Tag className={cn("hidden w-24 justify-center @lg:inline-flex", READ_TONE[r.status])}>{r.status}</Tag>
          </li>
        ))}
      </ul>
      {m.why && <p className="mt-auto border-t border-line bg-paper px-3 py-2 text-xs leading-relaxed text-ink-2">{m.why}</p>}
    </div>
  );
}

const DOT_TONE: Record<SourceRead["status"], string> = {
  agrees: "bg-ok",
  differs: "bg-warn",
  missing: "bg-bad",
  "not connected": "bg-line-strong",
  "no data": "bg-line-strong",
  "one source": "bg-ink-3",
};

/** Every source's value on one line, so a spread shows at a glance. Hidden when fewer than two sources give a number. */
function RangeStrip({ reads, value }: { reads: SourceRead[]; value: string }) {
  const nums = reads.flatMap((r) => {
    const n = Number(r.value.replace(/,/g, ""));
    return Number.isFinite(n) && r.value.trim() !== "" ? [{ ...r, n }] : [];
  });
  if (new Set(nums.map((x) => x.n)).size < 2) return null;
  const lo = Math.min(...nums.map((x) => x.n));
  const hi = Math.max(...nums.map((x) => x.n));
  const at = (n: number) => `${6 + ((n - lo) / (hi - lo)) * 88}%`;
  const ours = Number(value.replace(/,/g, ""));
  return (
    <div className="border-b border-line px-3 pb-2 pt-6">
      <div className="relative h-4">
        <span className="absolute inset-x-[6%] top-1/2 h-px -translate-y-1/2 bg-line-strong" />
        {Number.isFinite(ours) && (
          <span className="absolute -top-5 -translate-x-1/2 whitespace-nowrap rounded bg-ink px-1 text-[10px] font-medium text-primary-foreground" style={{ left: at(ours) }}>
            {value}
          </span>
        )}
        {nums.map((x) => (
          <span
            key={x.id}
            title={`${SOURCES[x.id].name}: ${x.value}`}
            className={cn("absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-surface", DOT_TONE[x.status], x.n === ours && "size-3 ring-ink")}
            style={{ left: at(x.n) }}
          />
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-ink-3">
        <span className="num">{lo.toLocaleString("en-IN")}</span>
        <span>spread across sources</span>
        <span className="num">{hi.toLocaleString("en-IN")}</span>
      </div>
    </div>
  );
}

function NumbersEmpty() {
  // 16 Dec 2026: the buttons work. ORCID opens the add-your-iD dialog (checked against ORCID and OpenAlex); "Find me"
  // searches OpenAlex by your profile name. Google Scholar and Scopus have no open API to import from, so they're not
  // offered as buttons; OpenAlex indexes most of the same papers.
  const [open, setOpen] = useState<null | "enter" | "find">(null);
  return (
    <div className="flex flex-col gap-3">
      {/* Placeholder tiles only where there's room; on phones they pushed the widget past its slot. */}
      <div className="hidden grid-cols-3 gap-2 @md:grid @3xl:grid-cols-6">
        {METRICS.map((x) => (
          <div key={x.id} className="flex flex-col gap-1 rounded-xl border border-line p-3">
            <span className="text-[11px] text-ink-3">{x.label}</span>
            <span className="num text-2xl font-semibold text-ink-3">—</span>
            {x.id === "talks" || x.id === "ready" ? (
              <Link to="/$space/$page" params={{ space: "research", page: x.id === "talks" ? "papers" : "profile" }} className="text-left text-[11px] font-medium text-brand-ink hover:underline">
                {x.id === "talks" ? "Track a submission →" : "Finish your profile →"}
              </Link>
            ) : (
              <button type="button" onClick={() => setOpen("enter")} className="text-left text-[11px] font-medium text-brand-ink hover:underline">
                Add ORCID iD →
              </button>
            )}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2 rounded-xl border border-dashed border-line-strong bg-paper p-3 @xl:flex @xl:flex-wrap @xl:items-center">
        <p className="col-span-2 text-[13px] leading-snug text-ink-2 @xl:mr-auto">
          Bring your record in. <span className="text-ink-3">Your ORCID iD brings your papers and citations from OpenAlex, each number checked against the others.</span>
        </p>
        {/* The lead way in, but in the page's own colours: cream with a firm border, ORCID's green iD carrying the brand. */}
        <Button size="sm" variant="outline" className="border-line-strong bg-surface text-[13px] font-semibold text-ink hover:bg-sunken" onClick={() => setOpen("enter")}>
          <SourceTile id="orcid" size="sm" className="border-0 bg-transparent" /> Add your ORCID iD
        </Button>
        <Button size="sm" variant="ghost" className="text-[13px] text-ink-2" onClick={() => setOpen("find")}>
          <SourceTile id="openalex" size="sm" /> Find me in OpenAlex
        </Button>
      </div>
      <OrcidConnect open={open !== null} onOpenChange={(o) => !o && setOpen(null)} tab={open ?? "enter"} />
    </div>
  );
}

/* ── Share ───────────────────────────────────────────────── */

const SHARE_METRICS = ["Papers", "Citations", "h-index", "i10-index", "Talks", "Awards"];

export function ShareDialog({ kind }: { kind: "numbers" | "showcase" | "reviewer" }) {
  const [format, setFormat] = useState<"card" | "badge" | "signature">("card");
  const [show, setShow] = useState<Set<string>>(new Set(["Papers", "Citations", "h-index"]));
  const [sources, setSources] = useState(true);
  const [qr, setQr] = useState(true);
  const [copied, setCopied] = useState(false);
  const title = kind === "numbers" ? "Share your numbers" : kind === "showcase" ? "Share your showcase" : "Share your reviewer record";
  const link = kind === "reviewer" ? "scholarvault.in/r/sample/reviewing" : "scholarvault.in/r/sample";
  return (
    <Dialog>
      <DialogTrigger render={<Button size="xs" variant="outline" aria-label="Share" />}>
        <Share2 /> <span className="hidden @md:inline">Share</span>
      </DialogTrigger>
      <DialogPopup className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>A live card: it updates when your record does, and anyone can check it against the sources.</DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="grid gap-5 sm:grid-cols-[1fr_200px]">
            <div className="grid place-items-center rounded-2xl bg-gradient-to-br from-brand-wash via-paper to-sunken p-5">
              <ShareCard kind={kind} format={format} show={show} sources={sources} qr={qr} />
            </div>
            <div className="flex flex-col gap-4 text-[13px]">
              <div>
                <p className="mb-1.5 text-xs font-medium text-ink-3">Format</p>
                <Seg
                  value={format}
                  onChange={setFormat}
                  options={[
                    { value: "card", label: "Card" },
                    { value: "badge", label: "Badge" },
                    { value: "signature", label: "Email line" },
                  ]}
                />
              </div>
              {kind === "numbers" && (
                <div>
                  <p className="mb-1.5 text-xs font-medium text-ink-3">Show</p>
                  <div className="flex flex-col gap-1.5">
                    {SHARE_METRICS.map((s) => (
                      <label key={s} className="flex items-center gap-2">
                        <Checkbox
                          checked={show.has(s)}
                          onCheckedChange={(v) =>
                            setShow((o) => {
                              const n = new Set(o);
                              if (v) n.add(s);
                              else n.delete(s);
                              return n;
                            })
                          }
                        />
                        {s}
                      </label>
                    ))}
                  </div>
                </div>
              )}
              <label className="flex items-center justify-between gap-2">
                Name the sources <Switch checked={sources} onCheckedChange={setSources} />
              </label>
              <label className="flex items-center justify-between gap-2">
                QR to verify <Switch checked={qr} onCheckedChange={setQr} />
              </label>
            </div>
          </div>
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-line bg-paper px-3 py-2">
            <Link2 className="size-4 text-ink-3" />
            <span className="flex-1 truncate font-mono text-xs text-ink-2">https://{link}</span>
            <Button size="xs" variant="ghost" onClick={() => setCopied(true)}>
              {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy link"}
            </Button>
          </div>
        </DialogPanel>
        <DialogFooter>
          <Button variant="ghost">
            <Code2 /> Copy embed
          </Button>
          <Button variant="outline">
            <SourceTile id="linkedin" size="sm" /> Add to LinkedIn
          </Button>
          <Button>
            <Download /> Download PNG
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function ShareCard({ kind, format, show, sources, qr }: { kind: "numbers" | "showcase" | "reviewer"; format: "card" | "badge" | "signature"; show: Set<string>; sources: boolean; qr: boolean }) {
  const values: Record<string, string> = { Papers: "14", Citations: "212", "h-index": "7", "i10-index": "5", Talks: "4", Awards: "3" };
  const shown = kind === "reviewer" ? [["Reviews", "11"], ["Editions", "3"], ["On time", "100%"]] : SHARE_METRICS.filter((s) => show.has(s)).map((s) => [s, values[s]]);
  if (format === "signature")
    return (
      <p className="rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink-2 shadow-card">
        <span className="font-semibold text-ink">Dr. Sample Researcher</span> · {shown.map(([k, v]) => `${v} ${k.toLowerCase()}`).join(" · ")} ·{" "}
        <span className="text-brand-ink underline">verified on ScholarVault</span>
      </p>
    );
  if (format === "badge")
    return (
      <div className="flex items-center gap-2 rounded-full border border-line bg-surface py-1.5 pl-1.5 pr-3 shadow-card">
        <span className="grid size-7 place-items-center rounded-full bg-ink text-[10px] font-bold text-primary-foreground">SV</span>
        <span className="text-xs font-medium text-ink">{shown.slice(0, 2).map(([k, v]) => `${v} ${k}`).join(" · ")}</span>
        <BadgeCheck className="size-4 text-ok" />
      </div>
    );
  return (
    <div className="w-full max-w-xs rounded-2xl border border-line bg-surface p-4 shadow-float">
      <div className="flex items-center gap-2">
        <span className="grid size-9 place-items-center rounded-full bg-sunken text-xs font-semibold text-ink-2">SR</span>
        <div className="min-w-0 leading-tight">
          <p className="truncate text-[13px] font-semibold text-ink">Dr. Sample Researcher</p>
          <p className="truncate text-[11px] text-ink-3">{kind === "reviewer" ? "Peer reviewer · Applied ML" : "Applied ML · Chennai"}</p>
        </div>
        <BadgeCheck className="ml-auto size-5 shrink-0 text-ok" />
      </div>
      {kind === "showcase" ? (
        <div className="mt-3 flex flex-col gap-1.5">
          {SHOWCASE.filter((s) => s.pinned)
            .slice(0, 3)
            .map((s) => (
              <p key={s.id} className="flex items-center gap-2 text-xs text-ink">
                <s.icon className="size-3.5 text-brand-ink" /> <span className="truncate">{s.title}</span>
              </p>
            ))}
        </div>
      ) : (
        <div className="mt-3 grid grid-cols-3 gap-2">
          {shown.slice(0, 6).map(([k, v]) => (
            <div key={k}>
              <p className="num text-lg font-semibold text-ink">{v}</p>
              <p className="text-[10px] text-ink-3">{k}</p>
            </div>
          ))}
        </div>
      )}
      <div className="mt-3 flex items-end justify-between gap-2 border-t border-line pt-2">
        <div className="text-[10px] leading-snug text-ink-3">
          {sources && (
            <span className="mb-1 flex items-center gap-1">
              <SourceStack ids={kind === "reviewer" ? ["scholarvault", "orcid"] : ["orcid", "openalex", "crossref"]} /> checked across sources
            </span>
          )}
          As of 5 Dec 2026
        </div>
        {qr && <LiveQR value="https://scholarvault.in/r/sample" size={56} label="Verify this card" />}
      </div>
    </div>
  );
}

/* ── Showcase: trophies, awards, certificates, roles ─────── */

type Proof = "issued" | "record" | "orcid" | "evidence" | "self";
const PROOF: Record<Proof, { label: string; tone: string }> = {
  issued: { label: "Issued on ScholarVault", tone: "bg-ok-wash text-ok" },
  record: { label: "On ScholarVault", tone: "bg-ok-wash text-ok" },
  orcid: { label: "From ORCID", tone: "bg-ok-wash text-ok" },
  evidence: { label: "Evidence attached", tone: "bg-info-wash text-info" },
  self: { label: "Self-reported", tone: "bg-sunken text-ink-3" },
};

type Kind = "award" | "certificate" | "role" | "grant" | "patent";
const SHOWCASE: { id: string; kind: Kind; icon: typeof Trophy; title: string; by: string; year: string; proof: Proof; pinned: boolean }[] = [
  { id: "a1", kind: "award", icon: Trophy, title: "Best Paper Award", by: "Responsible AI Summit 2026", year: "2026", proof: "issued", pinned: true },
  { id: "a2", kind: "award", icon: Medal, title: "Young Researcher Award", by: "State science council", year: "2025", proof: "evidence", pinned: true },
  { id: "c1", kind: "certificate", icon: FileCheck2, title: "Certificate of Presentation", by: "AI in Healthcare 2026", year: "2026", proof: "issued", pinned: false },
  { id: "c2", kind: "certificate", icon: BookOpenCheck, title: "Certificate of Peer Review · 11 reviews", by: "3 editions", year: "2026", proof: "issued", pinned: true },
  { id: "r1", kind: "role", icon: Mic, title: "Invited talk", by: "Applied AI Summit 2027", year: "2027", proof: "issued", pinned: false },
  { id: "r2", kind: "role", icon: UsersRound, title: "Session chair", by: "AI in Healthcare 2026", year: "2026", proof: "issued", pinned: false },
  { id: "g1", kind: "grant", icon: HandCoins, title: "Seed research grant", by: "Your university", year: "2024", proof: "evidence", pinned: false },
  { id: "p1", kind: "patent", icon: Lightbulb, title: "Patent filed: low-cost spectroscopy rig", by: "Indian Patent Office", year: "2025", proof: "self", pinned: false },
  { id: "o1", kind: "role", icon: GraduationCap, title: "ORCID: 15 works, 2 employments", by: "ORCID", year: "2026", proof: "orcid", pinned: false },
];

const SHOWCASE_TABS: { value: "all" | Kind; label: string }[] = [
  { value: "all", label: "All" },
  { value: "award", label: "Awards" },
  { value: "certificate", label: "Certificates" },
  { value: "role", label: "Roles" },
  { value: "grant", label: "Grants" },
];

export function ShowcaseWidget() {
  const [demo] = useDemo();
  const certs = useMyCertificates();
  const ov = useResearcherOverview();
  const reviews = useReviewHome();
  const oa = useOpenAlex();
  const navigate = useNavigate();
  // Demo off: your issued certificates (conference_credentials), then what ScholarVault's records and ORCID show
  // (conferences you chair, papers accepted, reviews done, your OpenAlex works); the first three pinned.
  const all: typeof SHOWCASE = demo
    ? SHOWCASE
    : [
        ...(certs.data?.items ?? [])
          .filter((c) => c.status === "issued")
          .map((c) => {
            const k = c.kind.toLowerCase();
            const kind: Kind = k.includes("award") ? "award" : k.includes("chair") || k.includes("speaker") || k.includes("review") ? "role" : "certificate";
            return { id: c.number, kind, icon: kind === "award" ? Trophy : FileCheck2, title: c.kind, by: c.edition.name, year: (c.issuedAt ?? "").slice(0, 4), proof: "issued" as Proof, pinned: false };
          }),
        ...(ov.data?.roles ?? []).filter((r) => !/manager|staff|admin|finance|support/i.test(r.role)).map((r) => ({ id: `role-${r.role}-${r.edition.id}`, kind: "role" as Kind, icon: UsersRound, title: `${r.role.charAt(0).toUpperCase()}${r.role.slice(1).replace(/[_-]/g, " ")}`, by: r.edition.name, year: (r.edition.startsAt ?? "").slice(0, 4), proof: "record" as Proof, pinned: false })),
        ...(ov.data?.submissions ?? []).filter((p) => p.decision === "accepted").map((p) => ({ id: `paper-${p.id}`, kind: "certificate" as Kind, icon: FileCheck2, title: `Paper accepted: ${p.title}`, by: p.edition?.name ?? "", year: (p.edition?.startsAt ?? p.updatedAt).slice(0, 4), proof: "record" as Proof, pinned: false })),
        ...(() => {
          const done = (reviews.data?.items ?? []).filter((a) => a.status === "done");
          return done.length ? [{ id: "reviews", kind: "role" as Kind, icon: BookOpenCheck, title: `Peer review · ${done.length} ${done.length === 1 ? "review" : "reviews"}`, by: [...new Set(done.map((a) => a.conference))].join(", "), year: (done[0].completedAt ?? "").slice(0, 4), proof: "record" as Proof, pinned: false }] : [];
        })(),
        ...(ownNumbers(oa.data) ? [{ id: "orcid", kind: "role" as Kind, icon: GraduationCap, title: `ORCID: ${oa.data.works} works, ${oa.data.citations.toLocaleString("en-IN")} citations`, by: "OpenAlex", year: String(new Date().getFullYear()), proof: "orcid" as Proof, pinned: false }] : []),
      ].map((x, i) => ({ ...x, pinned: i < 3 }));
  const [tab, setTab] = useState<"all" | Kind>("all");
  const [own, setPins] = useState<Set<string> | null>(() => (demo ? new Set(SHOWCASE.filter((s) => s.pinned).map((s) => s.id)) : null));
  const pins = own ?? new Set(all.filter((s) => s.pinned).map((s) => s.id));
  const items = all.filter((s) => tab === "all" || s.kind === tab || (tab === "role" && s.kind === "patent"));
  const pinned = all.filter((s) => pins.has(s.id));
  return (
    <Widget
      title="Showcase"
      icon={<Trophy />}
      meta={`${pins.size} pinned to your public profile`}
      span={2}
      skeleton="tiles"
      source="ORCID"
      actions={demo ? <ShareDialog kind="showcase" /> : undefined}
      footer={demo ? <SampleNote /> : <Source>Your certificates, conference records and ORCID</Source>}
      state={liveState(certs, () => all.length === 0)}
      empty={{ icon: <Trophy />, title: "Nothing to show yet", body: "Certificates you earn here land on your shelf by themselves. Add awards, grants and talks from elsewhere with a file or a link as evidence.", action: "Add an achievement", go: "showcase" }}
    >
      <div className="mb-3 grid grid-cols-3 gap-2">
        {pinned.slice(0, 3).map((s) => (
          <div key={s.id} className="relative flex min-w-0 flex-col items-center gap-1 rounded-xl border border-brand/30 bg-gradient-to-b from-brand-wash/60 to-surface px-1.5 py-2.5 text-center @sm:gap-1.5 @sm:px-2 @sm:py-3">
            <span className="grid size-8 place-items-center rounded-full bg-surface text-brand-ink shadow-card @sm:size-10">
              <s.icon className="size-4 @sm:size-5" />
            </span>
            <p className="line-clamp-2 w-full text-[11px] font-semibold leading-snug text-ink @sm:text-xs">{s.title}</p>
            <p className="w-full truncate text-[10px] text-ink-3">{s.by}</p>
          </div>
        ))}
      </div>
      <div className="flex items-center gap-2">
        {/* Wide: the filter in view. Narrow: one tap-to-open menu. */}
        <Seg className="hidden w-max @md:inline-flex" value={tab} onChange={setTab} options={SHOWCASE_TABS} />
        <DropdownMenu
          label="Show"
          trigger={
            <button type="button" className="tap relative inline-flex h-7 items-center gap-1 rounded-lg bg-sunken px-2.5 text-xs font-medium text-ink-2 @md:hidden">
              {SHOWCASE_TABS.find((t) => t.value === tab)?.label}
              <span className="tabular-nums text-ink-3">{items.length}</span>
              <ChevronDown className="size-3.5 text-ink-3" />
            </button>
          }
          items={SHOWCASE_TABS.map((t) => ({ id: t.value, label: t.label, icon: tab === t.value ? <Check /> : <span />, onSelect: () => setTab(t.value) }))}
        />
        <span className="flex-1" />
        <Button size="xs" variant="ghost" className="shrink-0" onClick={() => navigate({ to: "/$space/$page", params: { space: "research", page: "showcase" } })}>
          <Plus /> Add
        </Button>
      </div>
      <ul className="mt-2 divide-y divide-line">
        {items.map((s) => (
          <li key={s.id} className="flex items-center gap-3 py-2">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-sunken text-ink-2">
              <s.icon className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-medium text-ink">{s.title}</p>
              <p className="truncate text-xs text-ink-3">
                {s.by} · {s.year}
              </p>
            </div>
            <Tag className={cn("hidden @md:inline-flex", PROOF[s.proof].tone)}>
              {s.proof === "evidence" && <Paperclip className="size-3" />}
              {PROOF[s.proof].label}
            </Tag>
            <button
              type="button"
              aria-label={pins.has(s.id) ? "Unpin from profile" : "Pin to profile"}
              aria-pressed={pins.has(s.id)}
              onClick={() =>
                setPins(() => {
                  const n = new Set(pins);
                  if (n.has(s.id)) n.delete(s.id);
                  else if (n.size < 6) n.add(s.id);
                  return n;
                })
              }
              className={cn("tap relative grid size-7 place-items-center rounded-md hover:bg-sunken", pins.has(s.id) ? "text-brand" : "text-ink-3")}
            >
              <Pin className="size-4" fill={pins.has(s.id) ? "currentColor" : "none"} />
            </button>
          </li>
        ))}
      </ul>
    </Widget>
  );
}

/* ── Reviewer: recognition, availability, expertise, feedback ── */

const BADGES = [
  { id: "first", label: "First review", got: true, icon: Star },
  { id: "ten", label: "10 reviews", got: true, icon: Medal },
  { id: "ontime", label: "Always on time", got: true, icon: Clock3 },
  { id: "trusted", label: "Chair-rated helpful", got: true, icon: BadgeCheck },
  { id: "25", label: "25 reviews", got: false, icon: Trophy },
];

export function ReviewerRecognitionWidget() {
  const [orcid, setOrcid] = useState(true);
  return (
    <Widget
      title="Recognition"
      icon={<Award />}
      meta="verifiable · identities of authors never shown"
      span={2}
      skeleton="tiles"
      source="ORCID"
      actions={<ShareDialog kind="reviewer" />}
      footer={<SampleNote />}
      empty={{ icon: <Award />, title: "Your first review earns your first badge", body: "Each completed review adds a certificate, counts toward badges and can be sent to the peer-review section of your ORCID record." }}
    >
      <div className="flex flex-wrap items-center gap-4">
        <Ring value={100} tone="ok" size={64}>
          <span className="num text-base font-semibold text-ink">11</span>
        </Ring>
        <dl className="grid flex-1 grid-cols-3 gap-2 text-xs">
          {[
            ["3", "editions"],
            ["100%", "on time"],
            ["4.6", "chair rating"],
          ].map(([v, l]) => (
            <div key={l}>
              <dt className="num text-lg font-semibold text-ink">{v}</dt>
              <dd className="text-ink-3">{l}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {BADGES.map((b) => (
          <span
            key={b.id}
            className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs", b.got ? "border-brand/30 bg-brand-wash/50 font-medium text-brand-ink" : "border-dashed border-line-strong text-ink-3")}
          >
            <b.icon className="size-3.5" /> {b.label}
            {!b.got && <span className="text-[10px]">· 14 to go</span>}
          </span>
        ))}
      </div>
      <div className="mt-3 flex flex-col gap-2 rounded-xl border border-line bg-paper p-3 text-[13px]">
        <label className="flex items-center gap-2.5">
          <SourceTile id="orcid" size="sm" />
          <span className="flex-1">Send each review to my ORCID peer-review section</span>
          <Switch checked={orcid} onCheckedChange={setOrcid} />
        </label>
        <p className="flex items-center gap-2.5 text-ink-2">
          <SourceTile id="wos" size="sm" />
          <span className="flex-1">Web of Science reviewer recognition</span>
          <Button size="xs" variant="outline">
            Export CSV
          </Button>
        </p>
      </div>
    </Widget>
  );
}

export function AvailabilityWidget() {
  const [taking, setTaking] = useState(true);
  const [cap, setCap] = useState<"1" | "2" | "3" | "5">("2");
  return (
    <Widget title="Availability" icon={<CalendarOff />} meta="organizers see only yes or no" locked={{ reason: "Set after your first accepted invitation", action: "See invitations" }}>
      <label className="flex items-center justify-between gap-2 text-[13px] font-medium text-ink">
        Taking new reviews
        <Switch checked={taking} onCheckedChange={setTaking} />
      </label>
      <div className={cn("mt-3 flex flex-col gap-3 transition-opacity", !taking && "pointer-events-none opacity-40")}>
        <div>
          <p className="mb-1.5 text-xs text-ink-3">At most, per month</p>
          <Seg
            value={cap}
            onChange={setCap}
            options={[
              { value: "1", label: "1" },
              { value: "2", label: "2" },
              { value: "3", label: "3" },
              { value: "5", label: "5" },
            ]}
          />
        </div>
        <div>
          <p className="mb-1.5 text-xs text-ink-3">Away</p>
          <div className="flex flex-wrap gap-1.5">
            <Tag className="bg-sunken text-ink-2">
              20 Dec – 4 Jan <X className="size-3" />
            </Tag>
            <Button size="xs" variant="ghost">
              <Plus /> Add dates
            </Button>
          </div>
        </div>
      </div>
      {!taking && <p className="mt-2 text-xs text-ink-3">Paused. Open reviews stay with you; no new invitations arrive.</p>}
    </Widget>
  );
}

const EXPERTISE: { k: string; from: "orcid" | "you" | "reviews"; n?: number }[] = [
  { k: "Federated learning", from: "orcid" },
  { k: "Crop yield models", from: "reviews", n: 3 },
  { k: "Edge computing", from: "orcid" },
  { k: "Graph neural networks", from: "you" },
  { k: "Remote sensing", from: "reviews", n: 2 },
];

export function ExpertiseWidget() {
  return (
    <Widget title="Expertise" icon={<Tags />} meta="how papers are matched to you" source="ORCID" empty={{ icon: <Tags />, title: "Tell us what you review", body: "We suggest topics from your ORCID works. Organizers match papers to these, and only these.", action: "Suggest from ORCID" }}>
      <div className="flex flex-wrap gap-1.5">
        {EXPERTISE.map((e) => (
          <span key={e.k} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-xs text-ink">
            {e.from === "orcid" ? <SourceTile id="orcid" size="sm" className="size-3.5 text-[6px]" /> : e.from === "reviews" ? <BookOpenCheck className="size-3.5 text-ink-3" /> : <Plus className="size-3.5 text-ink-3" />}
            {e.k}
            {e.n && <span className="num text-ink-3">{e.n}</span>}
          </span>
        ))}
      </div>
      <div className="mt-3 flex gap-2">
        <Input size="sm" placeholder="Add a topic" />
        <Button size="sm" variant="outline">
          Add
        </Button>
      </div>
      <p className="mt-2 text-[11px] text-ink-3">ORCID tiles are suggested from your works; the book marks topics of reviews you finished.</p>
    </Widget>
  );
}

export function ChairFeedbackWidget() {
  return (
    <Widget title="Feedback from chairs" icon={<BadgeCheck />} meta="anonymous, after decisions" empty={{ icon: <BadgeCheck />, title: "No feedback yet", body: "After a decision, the chair can rate how useful your review was. Ratings feed your Chair-rated badge, never your identity." }}>
      <div className="flex items-center gap-3">
        <p className="num text-3xl font-semibold text-ink">4.6</p>
        <div className="flex-1 text-xs text-ink-3">
          <div className="mb-1 flex gap-0.5 text-brand">
            {[0, 1, 2, 3, 4].map((i) => (
              <Star key={i} className="size-3.5" fill={i < 4 ? "currentColor" : "none"} />
            ))}
          </div>
          from 9 ratings · 3 editions
        </div>
      </div>
      <ul className="mt-3 flex flex-col gap-2 text-xs text-ink-2">
        <li className="rounded-lg bg-sunken/60 p-2">"Specific about the missing baseline; authors fixed it in revision."</li>
        <li className="rounded-lg bg-sunken/60 p-2">"Clear recommendation that matched the scores."</li>
      </ul>
      <Source>Ratings 1–5 from the chair's decision screen · sample</Source>
    </Widget>
  );
}
