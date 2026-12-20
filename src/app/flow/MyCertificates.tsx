/**
 * Certificates, on the researcher's side (/research/certificates).
 *
 *   arrives    the first time a certificate is opened here it comes in as a
 *              Holo Card (React Bits): the certificate itself, with a soft
 *              gold foil that catches the light as it tilts, and the QR on
 *              its back (tap to flip). Without WebGL2, or with less motion,
 *              it develops like a print instead. "card" sound if sounds are on.
 *   the card   a small real certificate, its status, and four actions, the
 *              same on the arrival: Download (PDF), Share (add to the
 *              LinkedIn profile first; then a post on LinkedIn, X, Facebook,
 *              WhatsApp, Telegram, Instagram as an image, email, the phone's
 *              share sheet; copy link; QR), Verify (its public page) and
 *              Request a correction. Each has a hint (components/hint.tsx).
 *   correct    pick what's wrong, say what it should read, add proof if you
 *              have it. The organizers get it in Certificate corrections;
 *              until they answer, the card says so (and it can be withdrawn).
 *              Approved: the corrected one replaces it, the old number points
 *              to the new one. Declined: their answer shows on the card.
 *
 * Components: React Bits HoloCard; Hairline StatusButton, CopyButton,
 * LiveQR, RelativeTime, toast. Sample only.
 */
import { useSearch } from "@tanstack/react-router";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ClipboardCheck, Gavel, Mic, Presentation, Users, ArrowDownWideNarrow, ArrowRight, ArrowUpRight, Award, Building2, ChevronRight, Download, FileCheck2, LayoutGrid, Mail, PencilLine, Rows3, Search, Trophy, QrCode, RotateCcw, Share2, ShieldCheck, Sparkles, Undo2, X } from "lucide-react";
import { CopyButton } from "@/components/hairline/copy-button";
import { EmptyState } from "@/components/hairline/empty-state";
import { NumberRoll } from "@/components/hairline/number-roll";
import { LiveQR } from "@/components/hairline/live-qr";
import { RelativeTime } from "@/components/hairline/relative-time";
import { StatusButton, type ActionStatus } from "@/components/hairline/status-button";
import { toast } from "@/components/hairline/toast-stack";
import { HoloCard } from "@/components/reactbits/holo-card";
import { Hint, HintGroup, InfoTip } from "@/components/hint";
import { BRAND_ICONS } from "@/widgets/brand-icons.generated";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetPopup } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { useDemo } from "@/app/demo";
import { useViewer } from "@/app/conference/viewer";
import { samplePdf } from "@/app/public/CredentialCheck";
import { credentialsFor, credentialUrl, type Credential } from "@/app/public/records";
import { useGetBytes, useMyCertificates, useTokenGetter, type MyCredential } from "@/app/api";
import { useQueryClient } from "@tanstack/react-query";
import { pdfPreview } from "./pdf-preview";
import { certificateBack, certificateFront, certificatePost } from "./certificate-art";
import { openFile } from "./pdf";
import { cue } from "./sound";
import { celebrate, FIELD_LABEL, requestCorrection, useFlow, withdrawCorrection, type Correction, type CorrectionField } from "./store";

const EASE = [0.16, 1, 0.3, 1] as const;
const when = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

type Cat = "presented" | "chaired" | "reviewed" | "awards" | "talks" | "attended";
const CAT_LABEL: Record<Cat, string> = { presented: "Presented", chaired: "Chaired", reviewed: "Reviewed", awards: "Awards", talks: "Talks", attended: "Attended" };
const CAT_ICON: Record<Cat, ReactNode> = { presented: <Presentation />, chaired: <Gavel />, reviewed: <ClipboardCheck />, awards: <Trophy />, talks: <Mic />, attended: <Users /> };
function catOf(c: Credential): Cat {
  const k = c.kind.toLowerCase();
  if (k.includes("award")) return "awards";
  if (k.includes("chair")) return "chaired";
  if (k.includes("review")) return "reviewed";
  if (k.includes("talk") || k.includes("keynote")) return "talks";
  if (k.includes("presentation")) return "presented";
  return "attended";
}
const monthYear = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { month: "short", year: "numeric" });

/**
 * The Certificates page. A collection that stays calm at 1 or 40:
 *   summary    how many, from how many conferences, and a time strip with a
 *              dot per certificate (awards in amber); a dot opens it
 *   new        a certificate not seen yet arrives as a slim banner with its
 *              actions; the Holo Card waits in its panel, one tap away
 *   browse     filter by what it's for (with counts), search, newest or by
 *              conference, grid or list
 *   panel      a certificate opens in a side panel (bottom sheet on phones):
 *              the Holo Card, its details, actions, and its history
 */
export function MyCertificates() {
  const [demo] = useDemo();
  const v = useViewer();
  const flow = useFlow();
  // Demo data: the samples. Otherwise every certificate issued to this account (GET /api/research/certificates).
  const real = useMyCertificates();
  const all = useMemo<MyCredential[]>(() => (demo ? credentialsFor(v.email, demo) : (real.data?.items ?? [])), [v.email, demo, flow, real.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const current = useMemo(() => all.filter((c) => c.status === "issued").sort((a, b) => b.issuedAt.localeCompare(a.issuedAt)), [all]);
  const fresh = current.find((c) => !flow.celebrated.includes(c.number));
  const [cat, setCat] = useState<Cat | "all">("all");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"newest" | "conference">("newest");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [openNo, setOpenNo] = useState<string | null>(null);
  const {record} = useSearch({strict:false}) as {record?:string};
  useEffect(()=>{ if(typeof record==="string" && record){setCat("all");setQ(record);setOpenNo(record);} },[record]);

  if (!demo && real.live && real.isLoading)
    return <div className="h-48 animate-pulse rounded-2xl border border-line bg-surface shadow-card" aria-busy="true" />;
  if (!demo && real.error)
    return <div className="rounded-2xl border border-line bg-surface p-6 text-center text-[13px] text-ink-2 shadow-card">Your certificates couldn't be loaded: {(real.error as Error).message}</div>;
  if (!current.length)
    return (
      <div className="rounded-2xl border border-line bg-surface py-6 shadow-card">
        <EmptyState
          scene="inbox"
          title="No certificates yet"
          description="When a conference issues one to your email, it arrives here, ready to add to LinkedIn, share or check."
          secondaryAction={{ label: "Find a conference", href: "/research/conferences" }}
        />
      </div>
    );

  const counts = current.reduce<Partial<Record<Cat, number>>>((m, c) => ((m[catOf(c)] = (m[catOf(c)] ?? 0) + 1), m), {});
  const needle = q.trim().toLowerCase();
  const shown = current
    .filter((c) => cat === "all" || catOf(c) === cat)
    .filter((c) => !needle || `${c.kind} ${c.for} ${c.edition.name} ${c.edition.series} ${c.number}`.toLowerCase().includes(needle))
    .sort((a, b) => (sort === "newest" ? b.issuedAt.localeCompare(a.issuedAt) : a.edition.name.localeCompare(b.edition.name) || b.issuedAt.localeCompare(a.issuedAt)));
  const opened = openNo ? all.find((c) => c.number === openNo) ?? null : null;

  return (
    <div className="flex flex-col gap-4">
      <Summary list={current} onOpen={setOpenNo} />
      <AnimatePresence initial={false}>{fresh && <Arrival key={fresh.number} c={fresh} corrections={flow.corrections.filter((x) => x.number === fresh.number)} onOpen={() => setOpenNo(fresh.number)} />}</AnimatePresence>

      <div className="flex flex-col gap-2 md:flex-row md:items-center">
        <div className="-mx-1 flex min-w-0 flex-1 gap-1 overflow-x-auto px-1 pb-1 md:pb-0 [scrollbar-width:none]">
          {(["all", ...(Object.keys(CAT_LABEL) as Cat[]).filter((k) => counts[k])] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={cat === k}
              onClick={() => setCat(k)}
              className={cn("relative inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-xs transition-colors pointer-coarse:h-11", cat === k ? "text-paper" : "text-ink-2 hover:bg-sunken")}
            >
              {cat === k && <motion.span layoutId="cert-cat" className="absolute inset-0 rounded-full bg-ink" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
              <span className="relative">{k === "all" ? "All" : CAT_LABEL[k]}</span>
              <span className={cn("num relative text-[10.5px]", cat === k ? "text-paper/70" : "text-ink-3")}>{k === "all" ? current.length : counts[k]}</span>
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          <label className="relative min-w-0 flex-1 md:w-56 md:flex-none">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 z-10 size-3.5 -translate-y-1/2 text-ink-3" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search title, conference, number" aria-label="Search certificates" className="h-8 pl-8 text-xs" />
          </label>
          <HintGroup>
            <Hint label={sort === "newest" ? "Newest first. Tap to group by conference." : "By conference. Tap for newest first."}>
              <Button size="icon-sm" variant="outline" aria-label="Change the order" onClick={() => setSort((s) => (s === "newest" ? "conference" : "newest"))}>
                {sort === "newest" ? <ArrowDownWideNarrow /> : <Building2 />}
              </Button>
            </Hint>
            <Hint label={view === "grid" ? "Show as a list" : "Show as a grid"}>
              <Button size="icon-sm" variant="outline" aria-label={view === "grid" ? "Show as a list" : "Show as a grid"} onClick={() => setView((x) => (x === "grid" ? "list" : "grid"))}>
                {view === "grid" ? <Rows3 /> : <LayoutGrid />}
              </Button>
            </Hint>
          </HintGroup>
        </div>
      </div>

      {!shown.length ? (
        <div className="rounded-2xl border border-dashed border-line-strong py-4">
          <EmptyState scene="search" title="Nothing matches" description="Try another word, or show every certificate." secondaryAction={{ label: "Clear filters", onAction: () => (setQ(""), setCat("all")) }} />
        </div>
      ) : view === "grid" ? (
        <motion.ul layout className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
          <AnimatePresence initial={false}>
            {shown.map((c) => (
              <motion.li key={c.number} layout initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }} transition={{ duration: 0.25, ease: EASE }}>
                <Tile c={c} asking={flow.corrections.some((x) => x.number === c.number && x.status === "open")} isNew={c.number === fresh?.number} onOpen={() => setOpenNo(c.number)} />
              </motion.li>
            ))}
          </AnimatePresence>
        </motion.ul>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
          {shown.map((c) => (
            <li key={c.number}>
              <ListRow c={c} asking={flow.corrections.some((x) => x.number === c.number && x.status === "open")} onOpen={() => setOpenNo(c.number)} />
            </li>
          ))}
        </ul>
      )}

      <CertSheet c={opened} onClose={() => setOpenNo(null)} replaced={opened ? all.filter((x) => x.supersededBy === opened.number) : []} corrections={opened ? flow.corrections.filter((x) => x.number === opened.number) : []} />
    </div>
  );
}

/* ── summary: the count and a strip of time ──────────────── */

function Summary({ list, onOpen }: { list: Credential[]; onOpen: (n: string) => void }) {
  const editions = new Set(list.map((c) => c.edition.name)).size;
  const times = list.map((c) => new Date(c.issuedAt).getTime());
  const lo = Math.min(...times);
  const hi = Math.max(...times);
  const span = Math.max(1, hi - lo);
  const years: number[] = [];
  for (let y = new Date(lo).getFullYear(); y <= new Date(hi).getFullYear() + 1; y++) years.push(y);
  const yLo = new Date(years[0], 0, 1).getTime();
  const yHi = new Date(years[years.length - 1], 0, 1).getTime();
  const at = (t: number) => ((t - yLo) / Math.max(1, yHi - yLo)) * 100;
  // Certificates issued the same day stack upward instead of hiding each other.
  const seen = new Map<string, number>();
  return (
    <section className="grid gap-4 rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5 md:grid-cols-[auto_1fr] md:items-center md:gap-8">
      <div>
        <p className="flex items-baseline gap-2">
          <NumberRoll value={list.length} from={0} className="num text-3xl font-semibold tracking-tight text-ink" />
          <span className="text-sm text-ink-2">{list.length === 1 ? "certificate" : "certificates"}</span>
        </p>
        <p className="mt-0.5 text-xs text-ink-3">
          from {editions} {editions === 1 ? "conference" : "conferences"} · {monthYear(new Date(lo).toISOString())}
          {span > 1 && ` to ${monthYear(new Date(hi).toISOString())}`}
        </p>
        <p className="mt-2 inline-flex items-center gap-1 text-[11px] text-ink-3">
          <ShieldCheck className="size-3 text-ok" /> Each one checkable by anyone at its own link
        </p>
      </div>
      <div className="min-w-0">
        <HintGroup>
          <div className="relative h-14">
            <div className="absolute inset-x-0 bottom-4 h-px bg-line-strong" />
            {years.map((y) => (
              <span key={y} className="absolute bottom-0 -translate-x-1/2 text-[10px] text-ink-3" style={{ left: `${at(new Date(y, 0, 1).getTime())}%` }}>
                <span className="absolute -top-[9px] left-1/2 h-2 w-px -translate-x-1/2 bg-line-strong" />
                {y}
              </span>
            ))}
            {list.map((c, i) => {
              const day = c.issuedAt.slice(0, 10);
              const stack = seen.get(day) ?? 0;
              seen.set(day, stack + 1);
              const award = catOf(c) === "awards";
              return (
                <Hint key={c.number} label={`${c.kind} · ${c.edition.name} · ${when(c.issuedAt)}`}>
                  <motion.button
                    type="button"
                    aria-label={`Open ${c.kind}, ${c.edition.name}`}
                    onClick={() => onOpen(c.number)}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.05 * i, duration: 0.4, ease: EASE }}
                    className={cn("absolute size-3 -translate-x-1/2 rounded-full border-2 border-surface outline-none ring-offset-1 transition-transform hover:scale-125 focus-visible:ring-2 focus-visible:ring-ring", award ? "bg-[#b7791f]" : "bg-ink")}
                    style={{ left: `${at(new Date(c.issuedAt).getTime())}%`, bottom: 10 + stack * 11 }}
                  />
                </Hint>
              );
            })}
          </div>
        </HintGroup>
      </div>
    </section>
  );
}

/* ── the arrival: slim, with its actions ─────────────────── */

function Arrival({ c, corrections, onOpen }: { c: Credential; corrections: Correction[]; onOpen: () => void }) {
  const art = useArt(c);
  const reduced = useReducedMotion();
  useEffect(() => {
    if (art) cue("card");
  }, [art]);
  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0, marginBottom: -16 }}
      transition={{ duration: 0.5, ease: EASE }}
      className="relative overflow-hidden rounded-2xl border border-brand/30 bg-gradient-to-br from-brand-wash/70 via-surface to-surface shadow-card"
    >
      <div className="flex items-start gap-3 p-4 sm:gap-4 sm:p-5">
        <button type="button" onClick={onOpen} aria-label="Open the certificate" className="group relative w-[68px] shrink-0 outline-none sm:w-[112px]">
          {art ? (
            <img src={art.front} alt="" className={cn("w-full rounded-[6px] border border-line shadow-[0_12px_24px_-14px_rgba(40,30,10,0.55)] transition-transform duration-300 group-hover:-rotate-2 group-hover:scale-[1.03]", !reduced && "sv-develop")} />
          ) : (
            <div className="aspect-[1240/1754] w-full animate-pulse rounded-[6px] bg-sunken" />
          )}
          {!reduced && <span aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-[6px]"><span className="sv-sheen absolute inset-y-0 -left-1/2 w-1/2 bg-gradient-to-r from-transparent via-white/50 to-transparent" /></span>}
        </button>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-brand-wash px-2.5 py-1 text-[11px] font-medium text-brand-ink">
            <Sparkles className="size-3" /> New · issued {when(c.issuedAt)}
          </span>
          <h2 className="text-[17px] font-semibold leading-snug tracking-tight">{c.kind}</h2>
          <p className="text-[13px] leading-relaxed text-ink-2">
            {c.for}. {c.edition.name}, issued by {c.edition.organizer}.
          </p>
          <CertActions c={c} corrections={corrections} />
          <div className="flex flex-wrap gap-3 text-xs">
            <button type="button" onClick={onOpen} className="inline-flex items-center gap-1 font-medium text-ink hover:underline pointer-coarse:min-h-11">
              Open it full size <ArrowRight className="size-3" />
            </button>
            <button type="button" onClick={() => celebrate(c.number)} className="text-ink-3 hover:text-ink pointer-coarse:min-h-11">
              Put it with the others
            </button>
          </div>
        </div>
      </div>
    </motion.section>
  );
}

/* ── in the collection ───────────────────────────────────── */

function StatusChip({ asking }: { asking: boolean }) {
  if (asking)
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-warn-wash/70 px-1.5 py-0.5 text-[10.5px] font-medium text-warn">
        <PencilLine className="size-2.5" /> Correction asked
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-ok-wash/70 px-1.5 py-0.5 text-[10.5px] font-medium text-ok">
      <ShieldCheck className="size-2.5" /> Valid
    </span>
  );
}

function Tile({ c, asking, isNew, onOpen }: { c: Credential; asking: boolean; isNew: boolean; onOpen: () => void }) {
  const award = catOf(c) === "awards";
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex h-full w-full flex-col overflow-hidden rounded-2xl border border-line bg-surface text-left shadow-card outline-none transition-[transform,border-color,box-shadow] duration-200 ease-[cubic-bezier(.16,1,.3,1)] hover:-translate-y-0.5 hover:border-line-strong hover:shadow-[0_14px_30px_-18px_rgba(40,30,10,0.45)] focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      <div className="relative grid place-items-center bg-[radial-gradient(120%_90%_at_50%_0%,var(--color-paper),var(--color-sunken))] px-3 pb-3 pt-4">
        <TilePicture c={c} className="transition-transform duration-300 ease-[cubic-bezier(.16,1,.3,1)] group-hover:-rotate-[1.5deg] group-hover:scale-[1.04]" />
        {award && (
          <span className="absolute right-2 top-2 grid size-6 place-items-center rounded-full bg-[#b7791f] text-white shadow-sm">
            <Trophy className="size-3" />
          </span>
        )}
        {isNew && <span className="absolute left-2 top-2 rounded-full bg-brand px-1.5 py-0.5 text-[10px] font-medium text-white">New</span>}
      </div>
      <div className="flex flex-1 flex-col gap-1 p-3">
        <p className="line-clamp-2 text-[13px] font-semibold leading-snug text-ink">{c.kind}</p>
        <p className="line-clamp-2 text-[11.5px] leading-snug text-ink-2">{c.for}</p>
        <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1.5">
          <StatusChip asking={asking} />
          <span className="text-[10.5px] text-ink-3">
            {c.edition.name} · {monthYear(c.issuedAt)}
          </span>
        </div>
      </div>
    </button>
  );
}

function ListRow({ c, asking, onOpen }: { c: Credential; asking: boolean; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="@container flex w-full items-center gap-3 px-3 py-2.5 text-left outline-none transition-colors hover:bg-paper focus-visible:bg-paper sm:px-4">
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg border [&_svg]:size-4", catOf(c) === "awards" ? "border-[#b7791f]/30 bg-[#b7791f]/10 text-[#b7791f]" : "border-line bg-paper text-ink-2")}>{CAT_ICON[catOf(c)]}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-[13px] font-medium text-ink">{c.kind}</span>
        </span>
        <span className="block truncate text-[11.5px] text-ink-3">{c.for}</span>
      </span>
      <span className="hidden w-28 shrink-0 text-xs text-ink-2 @lg:block">{c.edition.name}</span>
      <span className="num hidden w-40 shrink-0 truncate text-[11px] text-ink-3 @2xl:block">{c.number}</span>
      <span className="hidden w-20 shrink-0 text-xs text-ink-3 @md:block">{monthYear(c.issuedAt)}</span>
      <StatusChip asking={asking} />
      <ChevronRight className="size-4 shrink-0 text-ink-3" />
    </button>
  );
}

/* ── the panel: one certificate, all of it ───────────────── */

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

function CertSheet({ c, onClose, replaced, corrections }: { c: Credential | null; onClose: () => void; replaced: Credential[]; corrections: Correction[] }) {
  const narrow = useNarrow();
  // Keep the last certificate while the panel slides shut.
  const [last, setLast] = useState<Credential | null>(c);
  useEffect(() => {
    if (c) setLast(c);
  }, [c]);
  const shown = c ?? last;
  return (
    <Sheet open={Boolean(c)} onOpenChange={(o) => !o && onClose()}>
      <SheetPopup side={narrow ? "bottom" : "right"} className={cn(narrow ? "max-h-[92dvh] rounded-t-2xl" : "max-w-lg")}>
        {shown && <CertDetail c={shown} replaced={replaced} corrections={corrections} />}
      </SheetPopup>
    </Sheet>
  );
}

function CertDetail({ c, replaced, corrections }: { c: Credential; replaced: Credential[]; corrections: Correction[] }) {
  const art = useArt(c);
  const holo = useMemo(canHolo, []);
  const open = corrections.find((x) => x.status === "open");
  const declined = corrections.find((x) => x.status === "declined");
  const history = [
    { at: c.issuedAt, text: `Issued by ${c.edition.organizer}` },
    ...replaced.map((r) => ({ at: c.issuedAt, text: `Replaces ${r.number}, corrected` })),
    ...corrections.map((x) => ({ at: x.at, text: x.status === "open" ? "Correction asked" : x.status === "approved" ? "Correction made" : x.status === "declined" ? "Correction not made" : "Correction withdrawn" })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="grid place-items-center bg-[radial-gradient(120%_90%_at_50%_0%,var(--color-paper),var(--color-sunken))] px-6 pb-5 pt-8">
        <div className={art?.landscape ? "w-[min(360px,82vw)]" : "w-[min(240px,62vw)]"}>
          {!art ? (
            <div className="aspect-[1240/1754] w-full animate-pulse rounded-xl bg-line" />
          ) : holo ? (
            <HoloCard image={art.front} backImage={art.back} alt={`${c.kind} for ${c.recipient}, ${c.number}.${art.back ? " Tap to see the back." : ""}`} preset="gold" intensity={0.32} edgeSparkle={0.35} glare={0.3} frame={2.5} foilColor="#d8c49a" radius={10} tiltMax={10} width={art.landscape ? 360 : 240} className="w-full" />
          ) : (
            <img src={art.front} alt={`${c.kind} for ${c.recipient}`} className="w-full rounded-lg border border-line shadow-card" />
          )}
        </div>
        {holo && art && <p className="mt-2 text-[11px] text-ink-3">{art.back ? "Tilt it. Tap to see the back, with its QR." : "Tilt it. The QR to check it is printed on the certificate."}</p>}
      </div>
      <div className="flex flex-col gap-4 p-4 sm:p-5">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wide text-ink-3">{c.edition.series}</p>
          <h2 className="mt-0.5 text-lg font-semibold leading-snug tracking-tight">{c.kind}</h2>
          <p className="mt-0.5 text-[13px] text-ink-2">{c.for}</p>
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 rounded-xl border border-line bg-paper p-3 text-xs">
          <div>
            <dt className="text-ink-3">Conference</dt>
            <dd className="text-ink">{c.edition.name}</dd>
          </div>
          <div>
            <dt className="text-ink-3">Held</dt>
            <dd className="text-ink">
              {c.edition.dates} · {c.edition.mode}
            </dd>
          </div>
          <div>
            <dt className="text-ink-3">Issued</dt>
            <dd className="text-ink">{when(c.issuedAt)}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-ink-3">Number</dt>
            <dd className="flex items-center gap-1">
              <span className="num truncate text-ink">{c.number}</span>
              <CopyButton text={c.number} label="Copy number" size="xs" variant="ghost" onCopySuccess={() => cue("copied")} />
            </dd>
          </div>
        </dl>
        {open && (
          <div className="flex flex-col gap-2 rounded-xl border border-warn/40 bg-warn-wash/40 p-3 sm:flex-row sm:items-center">
            <PencilLine className="size-4 shrink-0 text-warn" />
            <p className="min-w-0 flex-1 text-xs text-ink-2">
              <span className="font-medium text-ink">Correction asked</span> <RelativeTime date={open.at} />: {open.items.map((i) => `${(i.label ?? FIELD_LABEL[i.field]).toLowerCase()} → “${i.should}”`).join("; ")}. {c.edition.organizer} usually answer within three working days.
            </p>
            <Button size="xs" variant="ghost" onClick={() => (withdrawCorrection(open.id), toast("Correction withdrawn", { description: "Nothing changed on the certificate." }))}>
              <Undo2 /> Withdraw
            </Button>
          </div>
        )}
        {!open && declined && (
          <p className="rounded-xl bg-sunken px-3 py-2 text-xs text-ink-2">
            <span className="font-medium text-ink">Correction not made.</span> {c.edition.organizer}: “{declined.answer}”
          </p>
        )}
        <CertActions c={c} corrections={corrections} />
        <div>
          <p className="mb-2 text-xs font-medium text-ink">History</p>
          <ol className="relative flex flex-col gap-2.5 border-l border-line pl-4">
            {history.map((h, i) => (
              <li key={i} className="relative text-xs">
                <span className="absolute -left-[21px] top-1 size-2 rounded-full border-2 border-surface bg-ink-3" />
                <span className="text-ink">{h.text}</span> <span className="text-ink-3">· {when(h.at)}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}

/* ── the art, drawn once per certificate ─────────────────── */

const canHolo = () => {
  if (typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  try {
    return Boolean(document.createElement("canvas").getContext("webgl2"));
  } catch {
    return false;
  }
};

const ART = new Map<string, Promise<{ front: string; back?: string; landscape?: boolean }>>();
/**
 * What the certificate looks like. A real one is its own issued PDF, first page, at its own shape (portrait or
 * landscape); the back with the QR is drawn only for portrait ones, where it matches. Samples are drawn.
 */
function useArt(c: MyCredential) {
  const [art, setArt] = useState<{ front: string; back?: string; landscape?: boolean } | null>(null);
  const bytes = useGetBytes();
  useEffect(() => {
    let live = true;
    const key = `${c.number}|${c.recipient}|${c.kind}|${c.for}|${c.hasPdf ? "pdf" : "drawn"}`;
    if (!ART.has(key))
      ART.set(
        key,
        c.hasPdf
          ? pdfPreview(c.number, () => bytes(`/research/certificates/${encodeURIComponent(c.number)}/pdf`)).then(async (p) => ({ front: p.url, landscape: p.landscape, back: p.landscape ? undefined : await certificateBack(c) }))
          : Promise.all([certificateFront(c), certificateBack(c)]).then(([front, back]) => ({ front, back })),
      );
    void ART.get(key)!.then((a) => live && setArt(a)).catch(() => live && setArt(null));
    return () => {
      live = false;
    };
  }, [c, bytes]);
  return art;
}

/** A tile's picture: the real certificate when there is one, at its own shape; otherwise the drawn miniature. */
function TilePicture({ c, className }: { c: MyCredential; className?: string }) {
  const art = useArt(c);
  if (!c.hasPdf) return <MiniCertificate c={c} className={className} />;
  if (!art) return <div className="aspect-[1.414/1] w-[150px] animate-pulse rounded-[4px] bg-line" />;
  return <img src={art.front} alt="" className={cn("rounded-[4px] border border-line object-contain shadow-[0_10px_20px_-14px_rgba(40,30,10,0.45)]", art.landscape ? "w-[150px]" : "w-[104px]", className)} />;
}

/** The certificate itself, small: what's printed on it, as it's printed. */
export function MiniCertificate({ c, highlight = [] as CorrectionField[], className }: { c: Credential; highlight?: CorrectionField[]; className?: string }) {
  const mark = (f: CorrectionField, node: ReactNode) => (highlight.includes(f) ? <mark className="rounded-[2px] bg-warn-wash px-0.5 text-ink">{node}</mark> : node);
  return (
    <div className={cn("relative aspect-[1/1.414] w-[104px] shrink-0 overflow-hidden rounded-[4px] border border-line bg-[#fbf8f1] p-[7px] text-center shadow-[0_1px_0_rgba(0,0,0,0.04),0_10px_20px_-14px_rgba(40,30,10,0.45)]", className)} aria-hidden>
      <div className="flex h-full flex-col items-center border border-ink/70 p-[3px]">
        <div className="flex h-full w-full flex-col items-center border border-line px-1 pt-2">
          <p className="w-full truncate text-[3.6px] uppercase tracking-[0.18em] text-ink-3">{c.edition.series}</p>
          <p className="mt-1.5 text-[5px] font-semibold uppercase leading-tight tracking-[0.12em]">{mark("kind", c.kind)}</p>
          <p className="mt-2 text-[3.8px] text-ink-3">Awarded to</p>
          <p className="text-[8px] font-semibold leading-tight">{mark("recipient", c.recipient)}</p>
          <p className="mt-1 line-clamp-3 text-[4px] leading-snug text-ink-2">{mark("for", c.for)}</p>
          <p className="mt-1 text-[3.6px] text-ink-3">
            {c.edition.name} · {mark("dates", c.edition.dates)}
          </p>
          <span className="mt-auto mb-1.5 grid size-5 place-items-center rounded-full border border-[#b7791f] text-[2.6px] font-semibold tracking-wider text-[#b7791f]">OK</span>
          <p className="num mb-1 w-full truncate text-left text-[3.4px] text-ink-3">{c.number}</p>
        </div>
      </div>
    </div>
  );
}

/* ── actions ─────────────────────────────────────────────── */

type Panel = "share" | "correct" | null;

/** The four actions and the panel each one opens, the same on the arrival and on the card. */
function CertActions({ c, corrections }: { c: Credential; corrections: Correction[] }) {
  const [panel, setPanel] = useState<Panel>(null);
  const correcting = corrections.some((x) => x.status === "open");
  return (
    <div className="flex flex-col">
      <Actions c={c} panel={panel} onPanel={setPanel} correcting={correcting} />
      <AnimatePresence initial={false}>
        {panel && (
          <motion.div key={panel} initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.35, ease: EASE }} className="overflow-hidden">
            <div className="pt-3">{panel === "share" ? <SharePanel c={c} /> : (c as MyCredential).corrections ? <RealCorrection c={c as MyCredential} onDone={() => setPanel(null)} /> : <CorrectionForm c={c} onDone={() => setPanel(null)} />}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Actions({ c, panel, onPanel, correcting }: { c: Credential; panel: Panel; onPanel: (p: Panel) => void; correcting: boolean }) {
  const [dl, setDl] = useState<ActionStatus>("idle");
  const bytes = useGetBytes();
  const [demo] = useDemo();
  const toggle = (p: "share" | "correct") => onPanel(panel === p ? null : p);
  return (
    <HintGroup>
      <div className="flex flex-wrap items-center gap-2">
        {!demo && !(c as MyCredential).hasPdf ? <span className="self-center text-xs text-ink-2">Issued PDF unavailable</span> : <Hint label="A print-ready PDF of this certificate, with its QR code.">
          <StatusButton
            size="sm"
            status={dl}
            icon={<Download className="size-3.5" />}
            labels={{ idle: "Download PDF", pending: "Preparing", success: "Downloaded", error: "Try again" }}
            resetAfter={1800}
            onReset={() => setDl("idle")}
            onClick={async () => {
              setDl("pending");
              try {
                if ((c as MyCredential).hasPdf) {
                  // The issued PDF itself, exactly as the organizer issued it.
                  const buf = await bytes(`/research/certificates/${encodeURIComponent(c.number)}/pdf`);
                  openFile(new Uint8Array(buf), `${c.number}.pdf`, "download");
                } else if (demo) {
                  await new Promise((r) => setTimeout(r, 600));
                  openFile(samplePdf(c), `${c.number}-sample.pdf`, "download");
                }
                setDl("success");
              } catch {
                setDl("error");
              }
            }}
          />
        </Hint>}
        <Hint label="Add it to your LinkedIn profile, post it, or send its link.">
          <Button size="sm" variant={panel === "share" ? "secondary" : "outline"} onClick={() => toggle("share")} aria-expanded={panel === "share"}>
            <Share2 /> Share
          </Button>
        </Hint>
        <Hint label="Opens its public page in a new tab. Anyone can check there that it's real and still valid.">
          <Button size="sm" variant="outline" render={<Link to="/v/$number" params={{ number: c.number }} target="_blank" />}>
            <FileCheck2 /> Verify
          </Button>
        </Hint>
{/* Samples keep requests on this device; real certificates send them to the organizers. */}
        {(demo || (c as MyCredential).corrections) && (
                  <Hint label={correcting ? "The organizers have your request. You'll get a notification when they answer." : "Something printed wrong? Ask the organizers to fix it and re-issue."}>
          <Button size="sm" variant={panel === "correct" ? "secondary" : "ghost"} onClick={() => toggle("correct")} aria-expanded={panel === "correct"} disabled={correcting}>
            <PencilLine /> {correcting ? "Correction asked" : "Request a correction"}
          </Button>
        </Hint>
        )}
      </div>
    </HintGroup>
  );
}

function linkFor(c: Credential) {
  return `${location.origin}${credentialUrl(c.number)}`;
}

/** A brand mark from the open icon packs (scripts/gen-brand-icons.mjs). X is drawn in the text colour, so it reads in dark mode. */
function Mark({ id, className }: { id: string; className?: string }) {
  const icon = BRAND_ICONS[id];
  if (!icon) return null;
  const body = id === "x" ? icon.body.replace(/fill="#[0-9a-fA-F]+"/, 'fill="currentColor"') : icon.body;
  return <svg viewBox={icon.viewBox} className={className} aria-hidden dangerouslySetInnerHTML={{ __html: body }} />;
}

const canShareFiles = () => {
  try {
    return typeof navigator !== "undefined" && "canShare" in navigator && navigator.canShare({ files: [new File([""], "x.png", { type: "image/png" })] });
  } catch {
    return false;
  }
};

function SharePanel({ c }: { c: Credential }) {
  const url = linkFor(c);
  const issued = new Date(c.issuedAt);
  const [text, setText] = useState(`I received a ${c.kind.toLowerCase()} at ${c.edition.name} (${c.edition.series}). Anyone can check it here:`);
  const [busy, setBusy] = useState(false);
  const phone = useMemo(canShareFiles, []);
  const post = `${text.trim()} ${url}`;
  const linkedInAdd = `https://www.linkedin.com/profile/add?${new URLSearchParams({ startTask: "CERTIFICATION_NAME", name: `${c.kind}, ${c.edition.name}`, organizationName: c.edition.organizer.trim() || c.edition.series, issueYear: String(issued.getFullYear()), issueMonth: String(issued.getMonth() + 1), certUrl: url, certId: c.number })}`;

  /** Instagram has no web link: on a phone the certificate goes to the share sheet as an image; elsewhere it's saved, square, for posting. */
  const toInstagram = async () => {
    setBusy(true);
    try {
      const blob = await certificatePost(c);
      const file = new File([blob], `${c.number}.png`, { type: "image/png" });
      await navigator.clipboard?.writeText(post).catch(() => {});
      if (phone) await navigator.share({ files: [file], text: post }).catch(() => {});
      else {
        openFile(URL.createObjectURL(blob), `${c.number}-post.png`, "download");
        toast("Square image saved", { description: "Post it from the Instagram app. The caption with its link is copied, ready to paste." });
      }
    } finally {
      setBusy(false);
    }
  };

  const targets: { id: string; label: string; hint: string; href?: string; onClick?: () => void }[] = [
    { id: "linkedin", label: "LinkedIn", hint: "A LinkedIn post with the link", href: `https://www.linkedin.com/sharing/share-offsite/?${new URLSearchParams({ url })}` },
    { id: "x", label: "X", hint: "A post on X with your words and the link", href: `https://x.com/intent/post?${new URLSearchParams({ text: post })}` },
    { id: "facebook", label: "Facebook", hint: "A Facebook post with the link", href: `https://www.facebook.com/sharer/sharer.php?${new URLSearchParams({ u: url })}` },
    { id: "whatsapp", label: "WhatsApp", hint: "Send to a chat or your status", href: `https://wa.me/?${new URLSearchParams({ text: post })}` },
    { id: "telegram", label: "Telegram", hint: "Send to a chat or channel", href: `https://t.me/share/url?${new URLSearchParams({ url, text: text.trim() })}` },
    { id: "instagram", label: "Instagram", hint: phone ? "Opens your share sheet with the certificate image. The caption is copied." : "Saves a square image to post from the app. The caption is copied.", onClick: toInstagram },
  ];

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-line bg-paper p-3">
      {/* The best one first: on the profile, where it stays. */}
      <a href={linkedInAdd} target="_blank" rel="noopener noreferrer" className="group flex items-center gap-3 rounded-xl border border-line bg-surface p-3 transition-colors hover:border-line-strong">
        <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[#0a66c2]/8">
          <Mark id="linkedin" className="size-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-semibold text-ink">Add to your LinkedIn profile</span>
          <span className="block text-[11.5px] leading-snug text-ink-3">Opens "Licences and certifications" with the name, organizer, date, number and check link filled in. You press Save there.</span>
        </span>
        <ArrowUpRight className="size-4 shrink-0 text-ink-3 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
      </a>

      <div className="rounded-xl border border-line bg-surface p-3">
        <div className="flex items-center gap-1.5">
          <p className="text-xs font-medium text-ink">Post about it</p>
          <InfoTip>X, WhatsApp, Telegram and email use your words below. LinkedIn and Facebook take only the link; they show the certificate's preview card.</InfoTip>
        </div>
        <Textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} aria-label="What you'll post" className="mt-2 text-xs" />
        <HintGroup>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {targets.map((t) => {
              const inner = (
                <>
                  <span className="grid size-10 place-items-center rounded-full border border-line bg-paper transition-[transform,border-color] duration-200 group-hover:-translate-y-0.5 group-hover:border-line-strong group-active:scale-95">
                    <Mark id={t.id} className="size-[18px] text-ink" />
                  </span>
                  <span className="text-[10.5px] text-ink-2">{t.label}</span>
                </>
              );
              const cls = "group flex w-14 flex-col items-center gap-1 outline-none focus-visible:[&>span:first-child]:ring-2 focus-visible:[&>span:first-child]:ring-ring/50";
              return (
                <Hint key={t.id} label={t.hint}>
                  {t.href ? (
                    <a href={t.href} target="_blank" rel="noopener noreferrer" className={cls}>
                      {inner}
                    </a>
                  ) : (
                    <button type="button" onClick={t.onClick} disabled={busy} className={cls}>
                      {inner}
                    </button>
                  )}
                </Hint>
              );
            })}
            <Hint label="An email with your words and the link">
              <a href={`mailto:?${new URLSearchParams({ subject: `${c.kind}, ${c.edition.name}`, body: post }).toString().replace(/\+/g, "%20")}`} className="group flex w-14 flex-col items-center gap-1 outline-none">
                <span className="grid size-10 place-items-center rounded-full border border-line bg-paper text-ink-2 transition-transform duration-200 group-hover:-translate-y-0.5">
                  <Mail className="size-[18px]" />
                </span>
                <span className="text-[10.5px] text-ink-2">Email</span>
              </a>
            </Hint>
            {typeof navigator !== "undefined" && "share" in navigator && (
              <Hint label="Your device's own share sheet">
                <button type="button" onClick={() => navigator.share({ title: `${c.kind}, ${c.edition.name}`, text: text.trim(), url }).catch(() => {})} className="group flex w-14 flex-col items-center gap-1 outline-none">
                  <span className="grid size-10 place-items-center rounded-full border border-line bg-paper text-ink-2 transition-transform duration-200 group-hover:-translate-y-0.5">
                    <Share2 className="size-[18px]" />
                  </span>
                  <span className="text-[10.5px] text-ink-2">More</span>
                </button>
              </Hint>
            )}
          </div>
        </HintGroup>
      </div>

      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-center">
        <div className="flex min-w-0 flex-col gap-1.5">
          <div className="flex items-center gap-1 rounded-lg bg-sunken px-2 py-1.5">
            <span className="num min-w-0 flex-1 truncate text-[11px] text-ink-2">{url}</span>
            <CopyButton text={url} label="Copy link" showLabel size="xs" variant="ghost" onCopySuccess={() => cue("copied")} />
          </div>
          <p className="text-[11px] leading-snug text-ink-3">The link shows the live record: if it's ever replaced or revoked, whoever opens it sees that, not an old copy.</p>
        </div>
        <div className="flex flex-col items-center gap-1 justify-self-center">
          <LiveQR value={url} size={96} label={`QR code for ${c.number}`} />
          <span className="inline-flex items-center gap-1 text-[10px] text-ink-3">
            <QrCode className="size-3" /> Scan to check
          </span>
        </div>
      </div>
    </div>
  );
}

/* ── asking for a correction ─────────────────────────────── */

const FIELDS: CorrectionField[] = ["recipient", "kind", "for", "dates", "other"];
const valueOf = (c: Credential, f: CorrectionField) => (f === "recipient" ? c.recipient : f === "kind" ? c.kind : f === "for" ? c.for : f === "dates" ? c.edition.dates : "");

function CorrectionForm({ c, onDone }: { c: Credential; onDone: () => void }) {
  const [picked, setPicked] = useState<CorrectionField[]>([]);
  const [should, setShould] = useState<Partial<Record<CorrectionField, string>>>({});
  const [why, setWhy] = useState("");
  const [proof, setProof] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState<ActionStatus>("idle");

  const toggle = (f: CorrectionField) => {
    setError("");
    setPicked((p) => (p.includes(f) ? p.filter((x) => x !== f) : [...p, f]));
    setShould((s) => (f in s ? s : { ...s, [f]: valueOf(c, f) }));
  };

  const submit = async () => {
    if (!picked.length) return setError("Pick what's wrong first.");
    for (const f of picked) {
      const v = (should[f] ?? "").trim();
      if (f === "other" ? v.length < 8 : !v || v === valueOf(c, f)) return setError(f === "other" ? "Say what's wrong, in a sentence." : `Write how “${FIELD_LABEL[f].toLowerCase()}” should read.`);
    }
    setStatus("pending");
    await new Promise((r) => setTimeout(r, 800));
    requestCorrection({ number: c.number, recipient: c.recipient, items: picked.map((f) => ({ field: f, now: valueOf(c, f), should: (should[f] ?? "").trim() })), why: why.trim(), proof: proof?.name });
    setStatus("success");
    cue("sent");
    toast.success("Sent to the organizers", { description: `${c.edition.organizer} will check it. You'll get a notification when they answer.` });
    setTimeout(onDone, 700);
  };

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-line bg-paper p-3">
      <div className="flex items-start gap-2">
        <p className="min-w-0 flex-1 text-xs text-ink-2">Pick what's wrong and write how it should read. The organizers check it, then re-issue the certificate or tell you why not. The current one stays valid until then.</p>
        <span className="hidden text-[10px] text-ink-3 sm:block">Preview</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap gap-1.5">
            {FIELDS.map((f) => (
              <button key={f} type="button" aria-pressed={picked.includes(f)} onClick={() => toggle(f)} className={cn("rounded-full border px-3 py-1 text-xs", picked.includes(f) ? "border-ink bg-ink text-paper" : "border-line bg-surface text-ink-2 hover:bg-sunken")}>
                {FIELD_LABEL[f]}
              </button>
            ))}
          </div>
          {picked.map((f) => (
            <label key={f} className="flex flex-col gap-1 rounded-lg border border-line bg-surface p-2.5">
              <span className="text-[11px] font-medium text-ink">{FIELD_LABEL[f]}</span>
              {f !== "other" && (
                <span className="text-[11px] text-ink-3">
                  Now: <span className="text-ink-2 line-through decoration-ink-3/60">{valueOf(c, f)}</span>
                </span>
              )}
              {f === "other" ? (
                <Textarea rows={2} value={should[f] ?? ""} onChange={(x) => setShould((s) => ({ ...s, [f]: x.target.value }))} placeholder="What's wrong, and what it should say" />
              ) : (
                <Input value={should[f] ?? ""} onChange={(x) => (setShould((s) => ({ ...s, [f]: x.target.value })), setError(""))} aria-label={`${FIELD_LABEL[f]} should read`} className="h-8 text-xs" />
              )}
            </label>
          ))}
        </div>
        <MiniCertificate c={{ ...c, recipient: (picked.includes("recipient") && should.recipient) || c.recipient, kind: (picked.includes("kind") && should.kind) || c.kind, for: (picked.includes("for") && should.for) || c.for, edition: { ...c.edition, dates: (picked.includes("dates") && should.dates) || c.edition.dates } }} highlight={picked} className="hidden w-[132px] sm:block" />
      </div>
      <label className="flex flex-col gap-1">
        <span className="text-xs font-medium text-ink">
          Anything the organizers should know <span className="font-normal text-ink-3">(optional)</span>
        </span>
        <Textarea rows={2} value={why} onChange={(x) => setWhy(x.target.value)} placeholder="e.g. My name is spelled as on my passport." />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-line-strong px-2.5 py-1.5 text-xs text-ink-2 hover:bg-sunken">
          <input type="file" accept=".pdf,image/*" className="sr-only" onChange={(x) => setProof(x.target.files?.[0] ?? null)} />
          <Award className="size-3.5 text-ink-3" /> {proof ? proof.name : "Attach proof (optional)"}
        </label>
        {proof && (
          <button type="button" aria-label="Remove the proof" onClick={() => setProof(null)} className="tap relative grid size-6 place-items-center rounded-md text-ink-3 hover:bg-sunken">
            <X className="size-3.5" />
          </button>
        )}
      </div>
      {error && <p className="text-[11px] text-bad">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <StatusButton size="sm" status={status} onClick={submit} disabled={status === "pending"} icon={<ArrowRight className="size-3.5" />} labels={{ idle: "Send to the organizers", pending: "Sending", success: "Sent", error: "Try again" }} />
        <Button size="sm" variant="ghost" onClick={onDone}>
          <RotateCcw /> Cancel
        </Button>
      </div>
    </div>
  );
}

/**
 * Ask the organizers to fix a real certificate (POST /api/credentials/:number/correction-request, ported). The
 * organizers answer from Certificates → Corrections; a fix is a reissued certificate that replaces this one.
 */
function RealCorrection({ c, onDone }: { c: MyCredential; onDone: () => void }) {
  const token = useTokenGetter();
  const qc = useQueryClient();
  const [type, setType] = useState<"correction" | "download_problem" | "certificate_problem">("correction");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const open = (c.corrections ?? []).find((x) => x.status === "open" || x.status === "in_review");
  const last = (c.corrections ?? [])[0];
  if (open)
    return (
      <p className="rounded-xl bg-sunken p-3 text-[13px] text-ink-2">
        Your request from {new Date(open.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })} is {open.status === "in_review" ? "being looked at" : "with the organizers"}. You'll get a notification when they answer.
      </p>
    );
  const send = async () => {
    if (message.trim().length < 10) return void toast.error("Say what should change, in a sentence");
    setBusy(true);
    try {
      const t = await token();
      const r = await fetch(`/api/credentials/${encodeURIComponent(c.number)}/correction-request`, { method: "POST", headers: { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) }, body: JSON.stringify({ requestType: type, message: message.trim() }) });
      const j = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) throw new Error(j.error ?? String(r.status));
      toast.success("Sent to the organizers", { description: "They'll fix it and reissue the certificate, or tell you why not." });
      void qc.invalidateQueries({ queryKey: ["my-certificates"] });
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "The request wasn't sent");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col gap-2">
      {last && last.status !== "open" && (
        <p className="text-[12px] text-ink-3">
          Last request: {last.status}
          {last.resolution_note ? ` · "${last.resolution_note}"` : ""}
        </p>
      )}
      <div className="flex flex-wrap gap-1">
        {(
          [
            ["correction", "Something is printed wrong"],
            ["download_problem", "It won't download"],
            ["certificate_problem", "Another problem"],
          ] as const
        ).map(([id, label]) => (
          <button key={id} type="button" onClick={() => setType(id)} className={cn("h-8 rounded-full px-3 text-xs", type === id ? "bg-ink text-paper" : "bg-sunken text-ink-2")}>
            {label}
          </button>
        ))}
      </div>
      <Textarea rows={3} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="What's wrong and what it should say, e.g. My name should read Dharini R. Kumar" />
      <Button size="sm" className="self-start" disabled={busy} onClick={() => void send()}>
        Send to the organizers
      </Button>
    </div>
  );
}
