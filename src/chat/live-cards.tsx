/**
 * Cards for live answers. The Worker sends `cards` events with the structured result of a tool (worker/ai.ts
 * `cardsFor`); these draw them, so the answer text can stay to two or three sentences.
 *
 *   conferences  from search_conferences: the conference index, deadline countdown first
 *   venue        from audit_venue: ScholarVault's audit engine. Watch-list detail is calm and folded: a verdict,
 *                one line why, and the evidence behind "Why" (a red banner helps nobody decide)
 *   papers       from search_papers
 *   doi          from resolve_doi
 *   web          from search_web_conferences: open-web results, each with the same evidence row (13 Dec 2026)
 *
 * Generative UI (13 Dec 2026, after openui.com's idea that the answer is an interface, not prose): every card
 * carries its own evidence as small badges worked out by the Worker (`signalsFor` in worker/ai.ts), so the text
 * can stay short and the user can see why without reading it. Badges never guess: no signal, no badge.
 *
 * Pieces: `Ring` (widgets/kit), Hairline `copy-button`, Motion stagger; own layouts.
 */
import { AuditCard, type Audit } from "./audit-card";
import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowRight, ArrowUpRight, BadgeCheck, BookOpen, Check, MessageCircle, Star, CalendarClock, ChevronDown, CircleHelp, Eye, FileText, Globe2, Landmark, List, Mail, MapPin, Quote, Search, ShieldAlert, ShieldCheck, TriangleAlert } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { giveHandoff, HANDOFF_PAGE, type HandoffTool } from "./handoff";
import { Ring } from "@/widgets/kit";
import { CopyButton } from "@/components/hairline/copy-button";
import { cn } from "@/lib/utils";

export type LiveCards = { kind: "audit" | "conferences" | "venue" | "papers" | "doi" | "citations" | "site" | "handoff" | "similarity" | "web" | "journal"; data: unknown };

/** The evidence the Worker worked out for one conference or web result. */
type Signals = { watch_list?: string | null; verified_by_scholarvault?: boolean; academic_host?: boolean; listing_site_only?: boolean; social_only?: boolean; page_checked?: boolean; unconfirmed?: boolean };
type Conf = Signals & { title?: string; category?: string; starts?: string; ends?: string; deadline?: string | null; deadline_state?: string; days_left?: number | null; city?: string; state?: string; country?: string; mode?: string; organiser?: string; url?: string; evidence?: string };
type Venue = {
  query: string;
  domain: string | null;
  status: "flagged" | "verified" | "checked" | "indexed" | "institutional" | "unknown";
  host?: { academic: boolean; what: string } | null;
  trust_score: number | null;
  watch_list: { what: string; type: string; reason: string; bealls_list?: boolean }[];
  verified: { title?: string; acronym?: string; url?: string; trust_score?: number; badge?: string; indexing?: string[] }[];
  last_audit: { result?: string; trust_score?: number; checked?: string } | null;
  index: { title?: string; url?: string; evidence?: string }[];
  /** From reviewers who reviewed for it on ScholarVault; averages only from 5 ratings. */
  reviewer_ratings?: { count: number; overall?: number; process?: number; timeliness?: number; communication?: number; decisions_followed_reviews_pct?: number | null; would_review_again_pct?: number | null; note?: string } | null;
};
type Paper = { id?: string; doi?: string | null; title?: string; authors?: string[] | null; year?: string | number | null; snippet?: string };
type Doi = { doi: string; title?: string | null; publisher?: string | null; container?: string | null; year?: number | null; citations?: number | null; retracted?: boolean | null };

const clip = (t: string, n: number) => {
  const v = t.replace(/\s+/g, " ").trim().replace(/\.\.\.$/, "");
  return v.length > n ? `${v.slice(0, n).replace(/\s+\S*$/, "")}…` : v;
};
const date = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "—");

function Stagger({ i, children, className }: { i: number; children: React.ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.div initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05, duration: 0.25, ease: [0.2, 0.8, 0.2, 1] }} className={className}>
      {children}
    </motion.div>
  );
}

/* ── conferences ──────────────────────────────────────────── */

type Tone = "ok" | "warn" | "bad" | "plain";
const BADGE: Record<Tone, string> = {
  ok: "bg-ok-wash text-ok",
  warn: "bg-warn-wash text-warn",
  bad: "bg-bad-wash text-bad",
  plain: "bg-sunken text-ink-2",
};

/** The evidence row: strongest signal first, at most four, each one a fact the Worker checked. */
function evidenceBadges(s: Signals, evidence?: string): { label: string; tone: Tone; icon: typeof ShieldCheck }[] {
  const out: { label: string; tone: Tone; icon: typeof ShieldCheck }[] = [];
  if (s.watch_list) out.push({ label: "On ScholarVault's watch list", tone: "bad", icon: ShieldAlert });
  if (s.verified_by_scholarvault) out.push({ label: "Verified by ScholarVault", tone: "ok", icon: BadgeCheck });
  if (s.academic_host) out.push({ label: "College's own site", tone: "ok", icon: Landmark });
  if (s.listing_site_only) out.push({ label: "Listing site only", tone: "warn", icon: List });
  if (s.social_only) out.push({ label: "Social post only", tone: "warn", icon: MessageCircle });
  if (s.unconfirmed) out.push({ label: "Page didn't confirm it", tone: "warn", icon: TriangleAlert });
  else if (s.page_checked && !s.verified_by_scholarvault) out.push({ label: "Official page checked", tone: "plain", icon: Eye });
  // Older answers carry only the evidence text.
  if (!out.length && /verif|official/i.test(evidence ?? "")) out.push({ label: "Official page checked", tone: "plain", icon: Eye });
  return out.slice(0, 4);
}

function Badge({ label, tone, icon: Icon }: { label: string; tone: Tone; icon: typeof ShieldCheck }) {
  return (
    <span className={cn("inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium leading-4", BADGE[tone])}>
      <Icon className="size-3 shrink-0" /> <span className="truncate">{label}</span>
    </span>
  );
}

function DeadlineChip({ c }: { c: Conf }) {
  const days = typeof c.days_left === "number" ? c.days_left : null;
  const closed = c.deadline_state === "closed";
  const urgent = !closed && days !== null && days <= 3;
  return (
    <div className={cn("mt-auto flex items-center justify-between gap-2 rounded-xl px-2.5 py-2", closed ? "bg-sunken/70" : urgent ? "bg-warn-wash" : "bg-ok-wash/50")}>
      <span className="flex min-w-0 items-center gap-1.5 text-[10.5px] text-ink-3">
        <span className={cn("size-1.5 shrink-0 rounded-full", closed ? "bg-ink-3" : urgent ? "bg-warn" : c.deadline ? "bg-ok" : "bg-line-strong")} />
        <span className="truncate">{closed ? `Closed ${date(c.deadline)}` : c.deadline ? `Open · submit by ${date(c.deadline)}` : "Deadline not published"}</span>
      </span>
      <span className={cn("num shrink-0 text-[12px] font-semibold", closed ? "text-ink-3" : urgent ? "text-warn" : "text-ink")}>
        {closed ? "Attend only" : days === null ? "—" : days <= 0 ? "Today" : `${days} day${days === 1 ? "" : "s"} left`}
      </span>
    </div>
  );
}

function ConferenceCard({ c, i }: { c: Conf; i: number }) {
  const where = [c.city, c.country].filter(Boolean).join(", ");
  const badges = evidenceBadges(c, c.evidence);
  const bad = Boolean(c.watch_list);
  return (
    <Stagger i={i} className="w-[min(280px,calc(100vw-4.5rem))] shrink-0 snap-start sm:w-auto">
      <a
        href={c.url || undefined}
        target="_blank"
        rel="noreferrer"
        className={cn(
          "group flex h-full flex-col gap-2 rounded-2xl border p-3.5 shadow-card transition-[transform,border-color] hover:-translate-y-0.5",
          bad ? "border-bad/25 bg-bad-wash/30 hover:border-bad/40" : "border-line bg-surface hover:border-line-strong",
        )}
      >
        <div className="flex items-center gap-1.5">
          {c.category && <span className="truncate rounded-full bg-sunken px-2 py-0.5 text-[10px] font-medium text-ink-2">{c.category}</span>}
          {c.mode && <span className="shrink-0 text-[10px] capitalize text-ink-3">{c.mode}</span>}
          <ArrowUpRight className="ml-auto size-3.5 shrink-0 text-ink-3 opacity-0 transition-opacity group-hover:opacity-100 pointer-coarse:opacity-100" />
        </div>
        <p className="line-clamp-2 text-[13px] font-semibold leading-snug text-ink">{c.title}</p>
        <div className="flex flex-col gap-1 text-[11.5px] text-ink-3">
          {where && (
            <span className="flex items-center gap-1.5">
              <MapPin className="size-3 shrink-0" /> <span className="truncate">{where}</span>
            </span>
          )}
          <span className="flex items-center gap-1.5">
            <CalendarClock className="size-3 shrink-0" /> {date(c.starts)}
            {c.ends && c.ends !== c.starts ? `–${date(c.ends)}` : ""}
            {c.starts ? <span className="text-ink-3">{new Date(c.starts).getFullYear()}</span> : null}
          </span>
        </div>
        {badges.length > 0 && (
          <div className="flex flex-wrap gap-1" aria-label="Evidence">
            {badges.map((b) => (
              <Badge key={b.label} {...b} />
            ))}
          </div>
        )}
        {bad && <p className="text-[11px] leading-snug text-bad">Don't pay or submit until you have checked it.</p>}
        <DeadlineChip c={c} />
        {c.organiser && <p className="truncate text-[10.5px] text-ink-3">{c.organiser}</p>}
      </a>
    </Stagger>
  );
}

function Conferences({ list }: { list: Conf[] }) {
  // Open deadlines first, then attend-only; a watch-listed event never leads the row.
  const rank = (c: Conf) => (c.watch_list ? 2 : c.deadline_state === "closed" ? 1 : 0);
  const sorted = [...list].sort((a, b) => rank(a) - rank(b) || (a.days_left ?? 999) - (b.days_left ?? 999));
  const open = list.filter((c) => c.deadline_state === "open").length;
  return (
    <section aria-label="Conferences from the ScholarVault index">
      <p className="mb-2 flex items-center gap-1.5 text-[11px] font-medium text-ink-3">
        <Globe2 className="size-3.5" /> {list.length} from the ScholarVault index{open && open < list.length ? ` · ${open} still open to submit` : ""}
      </p>
      <div className="-mx-1 flex snap-x gap-2.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0" data-no-drag>
        {sorted.map((c, i) => (
          <ConferenceCard key={`${c.title}-${i}`} c={c} i={i} />
        ))}
      </div>
    </section>
  );
}

/* ── the open web ─────────────────────────────────────────── */

type WebResult = Signals & { title?: string; url?: string; domain?: string | null; snippet?: string };

function WebResults({ data }: { data: { query?: string; results: WebResult[] } }) {
  return (
    <Stagger i={0}>
      <section aria-label="Conferences found on the web" className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
        <div className="flex items-center gap-2 border-b border-line px-3.5 py-2.5">
          <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-sunken text-ink-2">
            <Search className="size-3.5" />
          </span>
          <div className="min-w-0">
            <p className="text-[12.5px] font-semibold text-ink">Found on the open web</p>
            <p className="truncate text-[10.5px] text-ink-3">Not in ScholarVault's index yet. Each one checked against our watch list.</p>
          </div>
        </div>
        <ul className="divide-y divide-line">
          {data.results.map((r, i) => {
            const badges = evidenceBadges(r);
            const bad = Boolean(r.watch_list);
            return (
              <li key={`${r.url}-${i}`} className={cn(bad && "bg-bad-wash/25")}>
                <a href={r.url} target="_blank" rel="noreferrer" className="group flex flex-col gap-1 px-3.5 py-2.5 hover:bg-sunken/40">
                  <span className="flex items-start gap-2">
                    <span className="line-clamp-2 min-w-0 flex-1 text-[12.5px] font-medium leading-snug text-ink">{r.title || r.domain}</span>
                    <ArrowUpRight className="mt-0.5 size-3.5 shrink-0 text-ink-3" />
                  </span>
                  <span className="truncate font-mono text-[10.5px] text-ink-3">{r.domain}</span>
                  {r.snippet && <span className="line-clamp-2 text-[11.5px] leading-snug text-ink-2">{r.snippet}</span>}
                  <span className="flex flex-wrap gap-1 pt-0.5">
                    {badges.length ? badges.map((b) => <Badge key={b.label} {...b} />) : <Badge label="No record either way" tone="plain" icon={CircleHelp} />}
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
        <p className="border-t border-line bg-sunken/40 px-3.5 py-2 text-[10.5px] leading-snug text-ink-3">Web results are leads, not verdicts. Run a full conference check before you pay.</p>
      </section>
    </Stagger>
  );
}

/* ── venue verdict ────────────────────────────────────────── */

const VERDICT = {
  flagged: { label: "On our watch list", tone: "bad" as const, icon: ShieldAlert, wash: "border-bad/20 bg-bad-wash/40", line: "Don't pay or submit until you have checked it yourself." },
  verified: { label: "Verified by ScholarVault", tone: "ok" as const, icon: ShieldCheck, wash: "border-ok/25 bg-ok-wash/40", line: "Checked by our team against its organisers and records." },
  checked: { label: "Audited before", tone: "brand" as const, icon: Eye, wash: "border-line bg-surface", line: "Our audit engine scored this site when someone checked it." },
  institutional: { label: "On a college's own site", tone: "ok" as const, icon: Landmark, wash: "border-ok/20 bg-surface", line: "Not in our records yet, but run from an institution's own website: a strong sign it is genuine." },
  indexed: { label: "In the conference index", tone: "brand" as const, icon: Globe2, wash: "border-line bg-surface", line: "Listed, not yet audited. A full check takes a minute." },
  unknown: { label: "No record yet", tone: "warn" as const, icon: CircleHelp, wash: "border-line bg-surface", line: "We have not seen this venue. Run a full conference check." },
};

/** Why the verdict is what it is: each line a record the audit engine found, strongest first. */
function venueReasons(v: Venue): { text: string; tone: Tone }[] {
  const out: { text: string; tone: Tone }[] = [];
  for (const w of v.watch_list.slice(0, 2)) out.push({ text: `${w.reason ? clip(w.reason, 140) : "Reported to ScholarVault"}${w.bealls_list ? " · on Beall's list" : ""}`, tone: "bad" });
  const best = v.verified[0];
  if (best) out.push({ text: `Verified by ScholarVault${best.title ? `: ${best.title}` : ""}${best.badge ? ` (${best.badge} badge)` : ""}`, tone: "ok" });
  if (v.host?.academic) out.push({ text: v.host.what, tone: "ok" });
  if (v.last_audit) out.push({ text: `Audited ${date(v.last_audit.checked)}: ${v.last_audit.result ?? "scored"}${typeof v.last_audit.trust_score === "number" ? `, ${v.last_audit.trust_score}/100` : ""}`, tone: (v.last_audit.trust_score ?? 50) >= 60 ? "ok" : "warn" });
  if (v.index[0]) out.push({ text: `In the conference index${v.index[0].evidence ? `: ${v.index[0].evidence}` : ""}`, tone: /^unverified/i.test(v.index[0].evidence ?? "") ? "warn" : "plain" });
  if (!out.length) out.push({ text: "No watch-list entry, no verification and no earlier audit for this name or site.", tone: "plain" });
  return out;
}

const REASON_DOT: Record<Tone, string> = { ok: "bg-ok", warn: "bg-warn", bad: "bg-bad", plain: "bg-ink-3" };

function VenueCard({ v }: { v: Venue }) {
  const [open, setOpen] = useState(false);
  const meta = VERDICT[v.status] ?? VERDICT.unknown;
  const best = v.verified[0];
  const score = v.trust_score;
  const reasons = venueReasons(v);
  const shown = open ? reasons : reasons.slice(0, 3);
  return (
    <Stagger i={0}>
      <div className={cn("overflow-hidden rounded-2xl border shadow-card", meta.wash)}>
        <div className="flex items-center gap-3 p-3.5">
          {typeof score === "number" ? (
            <Ring value={score} size={52} stroke={5} tone={meta.tone}>
              <span className="num text-[13px] font-semibold text-ink">{score}</span>
            </Ring>
          ) : (
            <span className={cn("grid size-[52px] shrink-0 place-items-center rounded-full", meta.tone === "bad" ? "bg-bad-wash text-bad" : meta.tone === "ok" ? "bg-ok-wash text-ok" : "bg-sunken text-ink-3")}>
              <meta.icon className="size-5" />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold", meta.tone === "bad" ? BADGE.bad : meta.tone === "ok" ? BADGE.ok : meta.tone === "warn" ? BADGE.warn : BADGE.plain)}>
              <meta.icon className="size-3" /> {meta.label}
            </span>
            <p className="mt-1 truncate font-mono text-[11px] text-ink-3">{v.domain ?? v.query}</p>
            <p className="mt-0.5 text-[11.5px] leading-snug text-ink-2">{meta.line}</p>
          </div>
        </div>
        <ul className="flex flex-col gap-1.5 border-t border-line/70 px-3.5 py-2.5" aria-label="Why">
          {shown.map((r, i) => (
            <li key={i} className="flex items-start gap-2 text-[11.5px] leading-snug text-ink-2">
              <span className={cn("mt-[5px] size-1.5 shrink-0 rounded-full", REASON_DOT[r.tone])} />
              <span className="min-w-0">{r.text}</span>
            </li>
          ))}
        </ul>
        {v.reviewer_ratings && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line/70 px-3.5 py-2 text-[11.5px]">
            {typeof v.reviewer_ratings.overall === "number" ? (
              <>
                <span className="inline-flex items-center gap-1 font-medium text-ink">
                  <Star className="size-3.5 fill-current text-brand" />
                  <span className="num">{v.reviewer_ratings.overall.toFixed(1)}</span>/5 from its reviewers
                </span>
                <span className="num text-ink-3">{v.reviewer_ratings.count} ratings</span>
                {typeof v.reviewer_ratings.would_review_again_pct === "number" && <span className="num text-ink-3">{v.reviewer_ratings.would_review_again_pct}% would review again</span>}
                {typeof v.reviewer_ratings.decisions_followed_reviews_pct === "number" && <span className="num text-ink-3">decisions followed reviews {v.reviewer_ratings.decisions_followed_reviews_pct}%</span>}
              </>
            ) : (
              <span className="text-ink-3">A few of its reviewers have rated it. The average shows from 5 ratings.</span>
            )}
          </div>
        )}
        {best && (best.badge || best.indexing?.length) ? (
          <div className="flex flex-wrap gap-1.5 border-t border-line/70 px-3.5 py-2">
            {(best.indexing ?? []).slice(0, 4).map((x) => (
              <span key={x} className="rounded-full bg-surface px-2 py-0.5 text-[10.5px] text-ink-3 shadow-card">
                {x}
              </span>
            ))}
          </div>
        ) : null}
        <div className="flex items-center gap-2 border-t border-line/70 px-3.5 py-2">
          {reasons.length > 3 && (
            <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="tap relative inline-flex items-center gap-1 text-[11.5px] font-medium text-ink-2 hover:text-ink">
              {open ? "Less" : `${reasons.length - 3} more`} <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} />
            </button>
          )}
          <a href={`/research/venue?q=${encodeURIComponent(v.domain ?? v.query)}`} className="ml-auto inline-flex items-center gap-1 text-[11.5px] font-medium text-ink hover:underline">
            Full conference check <ArrowUpRight className="size-3.5" />
          </a>
        </div>
      </div>
    </Stagger>
  );
}

/* ── papers and DOIs ──────────────────────────────────────── */

/** Does the answer cite this paper? By DOI, or by the first author's surname with the year. */
function cited(p: Paper, answer: string): boolean {
  if (!answer) return false;
  const a = answer.toLowerCase();
  if (p.doi && a.includes(p.doi.toLowerCase())) return true;
  const surname = (p.authors?.[0] ?? "").trim().split(/\s+/).pop()?.toLowerCase();
  return Boolean(surname && surname.length > 3 && a.includes(surname) && (!p.year || a.includes(String(p.year))));
}

function Papers({ list, answer }: { list: Paper[]; answer: string }) {
  const [all, setAll] = useState(false);
  // The papers the answer talks about come first and say so; the rest wait under "more".
  const ranked = list.map((p) => ({ p, inAnswer: cited(p, answer) })).sort((a, b) => Number(b.inAnswer) - Number(a.inAnswer));
  const shown = all ? ranked : ranked.slice(0, Math.max(3, Math.min(5, ranked.filter((r) => r.inAnswer).length || 4)));
  return (
    <section aria-label="Papers" className="flex flex-col gap-2">
      {shown.map(({ p, inAnswer }, i) => (
        <Stagger key={`${p.doi ?? p.title}-${i}`} i={i}>
          <div className={cn("flex gap-3 rounded-2xl border bg-surface p-3 shadow-card", inAnswer ? "border-line-strong" : "border-line")}>
            <span className="num grid size-8 shrink-0 place-items-center rounded-lg bg-sunken text-[12px] font-semibold text-ink-2">{i + 1}</span>
            <div className="min-w-0 flex-1">
              <div className="mb-1 flex flex-wrap items-center gap-1">
                {p.year && <span className="num rounded-full bg-sunken px-2 py-0.5 text-[10px] font-medium text-ink-2">{p.year}</span>}
                {inAnswer && <Badge label="In the answer" tone="ok" icon={Check} />}
                {!p.doi && <Badge label="No DOI" tone="plain" icon={FileText} />}
              </div>
              {p.doi ? (
                <a href={`https://doi.org/${p.doi}`} target="_blank" rel="noreferrer" className="line-clamp-2 text-[13px] font-medium leading-snug text-ink hover:underline">
                  {p.title}
                </a>
              ) : (
                <p className="line-clamp-2 text-[13px] font-medium leading-snug text-ink">{p.title}</p>
              )}
              <p className="mt-0.5 truncate text-[11px] text-ink-3">
                {(p.authors ?? []).slice(0, 3).join(", ")}
                {(p.authors?.length ?? 0) > 3 ? " et al." : ""}
              </p>
              {p.snippet && <p className="mt-1 line-clamp-2 text-[11.5px] leading-snug text-ink-2">{p.snippet}</p>}
              {p.doi && (
                <div className="mt-1.5 flex min-w-0 items-center gap-1.5">
                  <span className="truncate font-mono text-[10.5px] text-ink-3">{p.doi}</span>
                  <CopyButton text={p.doi} label="Copy DOI" size="xs" variant="ghost" />
                </div>
              )}
            </div>
          </div>
        </Stagger>
      ))}
      {ranked.length > shown.length || all ? (
        <button type="button" onClick={() => setAll((a) => !a)} className="tap relative w-fit px-1 py-1 text-[11.5px] font-medium text-ink-2 hover:text-ink">
          {all ? "Fewer papers" : `${ranked.length - shown.length} more papers`}
        </button>
      ) : null}
    </section>
  );
}

function DoiCard({ d }: { d: Doi }) {
  return (
    <Stagger i={0}>
      <div className={cn("flex gap-3 rounded-2xl border p-3 shadow-card", d.retracted ? "border-bad/25 bg-bad-wash/40" : "border-line bg-surface")}>
        <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", d.retracted ? "bg-bad-wash text-bad" : "bg-ok-wash text-ok")}>
          {d.retracted ? <ShieldAlert className="size-4" /> : <ShieldCheck className="size-4" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-[13px] font-medium leading-snug text-ink">{d.title ?? d.doi}</p>
          <p className="mt-0.5 truncate text-[11px] text-ink-3">{[d.container, d.publisher, d.year].filter(Boolean).join(" · ")}</p>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px]">
            <span className={cn("font-medium", d.retracted ? "text-bad" : "text-ok")}>{d.retracted ? "Retracted" : "Resolves, not retracted"}</span>
            {typeof d.citations === "number" && <span className="num text-ink-3">{d.citations.toLocaleString("en-IN")} citations</span>}
            <a href={`https://doi.org/${d.doi}`} target="_blank" rel="noreferrer" className="font-mono text-ink-2 hover:underline">
              {d.doi}
            </a>
          </p>
        </div>
      </div>
    </Stagger>
  );
}

/* ── journal (OpenAlex source) ─────────────────────────────── */

type Journal = { id?: string; name?: string; issn?: string | null; publisher?: string | null; works?: number; openAccess?: boolean; apcUsd?: number | null; type?: string };

/**
 * A journal or series as OpenAlex knows it (16 Dec 2026): publisher, ISSN, size, open access and the APC, with what
 * isn't checked here (Scopus, UGC CARE) said plainly. The first is the closest match; others fold under it.
 */
function JournalCards({ list }: { list: Journal[] }) {
  const [first, ...rest] = list;
  if (!first) return null;
  const fact = (label: string, value: React.ReactNode) => (
    <div className="min-w-0 rounded-lg bg-sunken/60 px-2.5 py-1.5">
      <p className="text-[10.5px] text-ink-3">{label}</p>
      <p className="num truncate text-[12.5px] font-medium text-ink">{value}</p>
    </div>
  );
  return (
    <Stagger i={0}>
      <div className="rounded-2xl border border-line bg-surface p-3 shadow-card">
        <div className="flex items-start gap-3">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-sunken text-ink-2">
            <BookOpen className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13.5px] font-semibold leading-snug text-ink">{first.name}</p>
            <p className="truncate text-[11px] text-ink-3">{[first.publisher, first.issn ? `ISSN ${first.issn}` : null, first.type].filter(Boolean).join(" · ")}</p>
          </div>
          {first.openAccess && <span className="shrink-0 rounded-full bg-ok-wash px-2 py-0.5 text-[10.5px] font-semibold text-ok">Open access</span>}
        </div>
        <div className="mt-2.5 grid grid-cols-3 gap-1.5">
          {fact("Works indexed", typeof first.works === "number" ? first.works.toLocaleString("en-IN") : "—")}
          {fact("APC", typeof first.apcUsd === "number" && first.apcUsd > 0 ? `US$${first.apcUsd.toLocaleString("en-IN")}` : first.openAccess ? "Not listed" : "None listed")}
          {fact("Source", "OpenAlex")}
        </div>
        <p className="mt-2 text-[10.5px] leading-snug text-ink-3">Scopus and UGC CARE aren't checked here: confirm on Scopus's source list and care.ugc.ac.in before you count on them.</p>
        {rest.length > 0 && (
          <details className="mt-2 text-[11.5px] text-ink-2">
            <summary className="cursor-pointer text-ink-3">{rest.length} similar name{rest.length === 1 ? "" : "s"}</summary>
            <ul className="mt-1 flex flex-col gap-0.5">
              {rest.map((j) => (
                <li key={j.id ?? j.name} className="truncate">
                  {j.name} <span className="text-ink-3">· {[j.publisher, j.issn].filter(Boolean).join(" · ")}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </Stagger>
  );
}

/** Several journals side by side: publisher, open access and APC, cheapest first where an APC is listed. */
function JournalCompare({ list }: { list: Journal[] }) {
  const rows = [...list].sort((a, b) => (a.apcUsd ?? Number.MAX_SAFE_INTEGER) - (b.apcUsd ?? Number.MAX_SAFE_INTEGER)).slice(0, 8);
  return (
    <Stagger i={0}>
      <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
        <div className="flex items-center gap-2 border-b border-line px-3 py-2">
          <BookOpen className="size-3.5 text-ink-3" />
          <span className="text-[12px] font-medium text-ink-2">{rows.length} journals compared</span>
          <span className="ml-auto text-[10.5px] text-ink-3">OpenAlex · APC in US$</span>
        </div>
        <ul className="divide-y divide-line">
          {rows.map((j) => (
            <li key={j.id ?? j.name} className="flex items-center gap-3 px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium text-ink">{j.name}</p>
                <p className="truncate text-[11px] text-ink-3">{[j.publisher, j.issn ? `ISSN ${j.issn}` : null].filter(Boolean).join(" · ")}</p>
              </div>
              {j.openAccess && <span className="hidden shrink-0 rounded-full bg-ok-wash px-1.5 py-px text-[10px] font-semibold text-ok sm:inline">OA</span>}
              <span className="num w-16 shrink-0 text-right text-[12.5px] font-medium text-ink">{typeof j.apcUsd === "number" && j.apcUsd > 0 ? j.apcUsd.toLocaleString("en-IN") : "—"}</span>
            </li>
          ))}
        </ul>
        <p className="border-t border-line px-3 py-2 text-[10.5px] leading-snug text-ink-3">Scopus and UGC CARE aren't checked here: confirm each on Scopus's source list and care.ugc.ac.in.</p>
      </div>
    </Stagger>
  );
}

/* ── citation audit ───────────────────────────────────────── */

type CiteRef = { n: number; wrote: string; status: "ok" | "differs" | "retracted" | "missing"; doi?: string | null; retraction?: string | null; fields?: string[]; note?: string | null };
type Cite = { total: number; ok: number; differs: number; retracted: number; missing: number; refs: CiteRef[] };
const CITE_TONE = { ok: "bg-ok", differs: "bg-warn", retracted: "bg-bad", missing: "bg-ink-3" } as const;
const CITE_LABEL = { ok: "Resolved", differs: "Details differ", retracted: "Retracted", missing: "Not found" } as const;

function Citations({ c }: { c: Cite }) {
  const [all, setAll] = useState(false);
  const worst = [...c.refs].sort((a, b) => ["retracted", "missing", "differs", "ok"].indexOf(a.status) - ["retracted", "missing", "differs", "ok"].indexOf(b.status));
  const shown = all ? worst : worst.filter((r) => r.status !== "ok").slice(0, 5);
  return (
    <Stagger i={0}>
      <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
        <div className="flex items-center gap-3 p-3.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-sunken text-ink-2">
            <Quote className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold text-ink">
              <span className="num">{c.ok}</span> of <span className="num">{c.total}</span> references are clean
            </p>
            <div className="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-sunken">
              {(["ok", "differs", "retracted", "missing"] as const).map((k) => (
                <span key={k} className={CITE_TONE[k]} style={{ width: `${(c[k] / Math.max(1, c.total)) * 100}%` }} />
              ))}
            </div>
          </div>
        </div>
        <ul className="divide-y divide-line border-t border-line">
          {shown.map((r) => (
            <li key={r.n} className="flex items-start gap-2.5 px-3.5 py-2">
              <span className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", CITE_TONE[r.status])} />
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-[12px] leading-snug text-ink-2">
                  <span className="num mr-1 text-ink-3">{r.n}.</span>
                  {/* The line as written, without its own leading "1." or "[1]" (the number is already shown). */}
                  {r.wrote.replace(/^\s*(?:\[\d+\]|\d+[.)])\s*/, "")}
                </p>
                <p className="text-[10.5px] text-ink-3">
                  {CITE_LABEL[r.status]}
                  {r.status === "differs" && r.fields?.length ? `: ${r.fields.join(", ")}` : ""}
                  {r.retraction ? ` · ${r.retraction}` : ""}
                  {r.note ? ` · ${r.note}` : ""}
                </p>
              </div>
            </li>
          ))}
          {!shown.length && <li className="px-3.5 py-2 text-[12px] text-ok">Every reference resolves in Crossref, none retracted.</li>}
        </ul>
        {c.total > shown.length && (
          <button type="button" onClick={() => setAll((a) => !a)} className="tap relative w-full border-t border-line px-3.5 py-2 text-left text-[11.5px] font-medium text-ink-2 hover:text-ink">
            {all ? "Show problems only" : `Show all ${c.total}`}
          </button>
        )}
      </div>
    </Stagger>
  );
}

/* ── a website, read once ─────────────────────────────────── */

type Site = { url: string; title?: string; claims: string[]; fees: string[]; contacts: string[]; free_email_contacts: boolean; named_people: number; pressure_phrase: string | null; error?: string };

function SiteCard({ s }: { s: Site }) {
  if (s.error)
    return (
      <Stagger i={0}>
        <p className="flex items-start gap-2 rounded-2xl border border-warn/30 bg-warn-wash/50 px-3.5 py-2.5 text-[12px] leading-snug text-warn">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
          <span>
            <span className="block font-mono text-[11px] opacity-80">{s.url}</span>
            {s.error}
          </span>
        </p>
      </Stagger>
    );
  const flags = [s.pressure_phrase && `Says "${s.pressure_phrase}"`, s.free_email_contacts && "Contact by free email address", s.named_people < 3 && "Few named people on the page"].filter(Boolean) as string[];
  return (
    <Stagger i={0}>
      <div className="rounded-2xl border border-line bg-surface p-3.5 shadow-card">
        <p className="flex items-center gap-1.5 text-[11px] font-medium text-ink-3">
          <Globe2 className="size-3.5" /> Read from the site just now
        </p>
        <p className="mt-1 truncate text-[13px] font-semibold text-ink">{s.title || s.url}</p>
        <p className="truncate font-mono text-[10.5px] text-ink-3">{s.url}</p>
        <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
          <div>
            <p className="text-[10.5px] font-medium uppercase tracking-wide text-ink-3">It claims</p>
            <div className="mt-1 flex flex-wrap gap-1">
              {s.claims.length ? s.claims.map((c) => <span key={c} className="rounded-full bg-sunken px-2 py-0.5 text-[10.5px] text-ink-2">{c}</span>) : <span className="text-[11.5px] text-ink-3">No indexing claims</span>}
            </div>
            <p className="mt-1 text-[10.5px] text-ink-3">Claims on a site are not proof.</p>
          </div>
          <div>
            <p className="text-[10.5px] font-medium uppercase tracking-wide text-ink-3">Fees and contacts</p>
            <p className="mt-1 text-[11.5px] text-ink-2">{s.fees.length ? s.fees.join(" · ") : "No fees shown"}</p>
            {s.contacts[0] && (
              <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-ink-3">
                <Mail className="size-3 shrink-0" /> {s.contacts.slice(0, 2).join(", ")}
              </p>
            )}
          </div>
        </div>
        {flags.length > 0 && (
          <ul className="mt-2.5 flex flex-col gap-1 border-t border-line pt-2">
            {flags.map((f) => (
              <li key={f} className="flex items-center gap-1.5 text-[11.5px] text-warn">
                <TriangleAlert className="size-3.5 shrink-0" /> {f}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Stagger>
  );
}

/* ── continue in a tool ───────────────────────────────────── */

type Hand = { tool: HandoffTool; title?: string | null; text?: string | null };

function HandoffCard({ h }: { h: Hand }) {
  const navigate = useNavigate();
  const target = HANDOFF_PAGE[h.tool];
  if (!target) return null;
  const go = () => {
    giveHandoff(h);
    if (h.tool === "venue" && h.text) void navigate({ to: "/$space/$page", params: { space: "research", page: "venue" }, search: { q: h.text } as never });
    else void navigate({ to: "/$space/$page", params: { space: "research", page: target.page } });
  };
  return (
    <Stagger i={0}>
      <button
        type="button"
        onClick={go}
        className="group flex w-full items-center gap-3 rounded-2xl border border-ink/80 bg-ink px-3.5 py-3 text-left text-paper shadow-card transition-transform active:scale-[0.99]"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-semibold">Continue in {target.label}</span>
          <span className="block truncate text-[11.5px] opacity-70">{h.title || (h.text ? h.text.slice(0, 90) : "Opens the tool")}</span>
        </span>
        <ArrowRight className="size-4 shrink-0 transition-transform group-hover:translate-x-0.5" />
      </button>
    </Stagger>
  );
}

/* ── similarity check ─────────────────────────────────────── */

type Sim = {
  probes: number;
  share: number;
  matches: { sentence: string; overlap: number; source: { title: string; doi: string | null; year: number | null; venue: string | null; url: string } }[];
  sources: { title: string; url: string; year: number | null; sentences: number }[];
  note: string;
};

function SimilarityCard({ r }: { r: Sim }) {
  const tone = r.share >= 30 ? "bad" : r.share >= 10 ? "warn" : "ok";
  return (
    <Stagger i={0}>
      <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
        <div className="flex items-center gap-3 p-3.5">
          <Ring value={Math.max(r.share, r.share ? 4 : 0)} size={52} stroke={5} tone={tone}>
            <span className="num text-[12px] font-semibold text-ink">{r.share}%</span>
          </Ring>
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-semibold text-ink">
              {r.matches.length ? `${r.matches.length} of ${r.probes} checked sentences match published work` : `No word-for-word overlap in ${r.probes} checked sentences`}
            </p>
            <p className="mt-0.5 text-[11.5px] leading-snug text-ink-3">Similarity self-check against published abstracts. Not an AI detector.</p>
          </div>
        </div>
        {r.matches.length > 0 && (
          <ul className="divide-y divide-line border-t border-line">
            {r.matches.map((m, i) => (
              <li key={i} className="px-3.5 py-2.5">
                <p className="text-[12px] leading-snug text-ink-2">
                  <mark className="rounded bg-warn-wash px-0.5 text-ink">{m.sentence}</mark>
                </p>
                <a href={m.source.url} target="_blank" rel="noreferrer" className="mt-1 flex items-center gap-1.5 text-[11px] text-ink-3 hover:text-ink">
                  <span className={cn("num shrink-0 font-semibold", m.overlap >= 70 ? "text-bad" : "text-warn")}>{m.overlap}%</span>
                  <span className="truncate">
                    {m.source.title}
                    {m.source.year ? ` · ${m.source.year}` : ""}
                  </span>
                  <ArrowUpRight className="size-3 shrink-0" />
                </a>
              </li>
            ))}
          </ul>
        )}
        <p className="border-t border-line bg-sunken/40 px-3.5 py-2 text-[11px] leading-snug text-ink-3">{r.note}</p>
      </div>
    </Stagger>
  );
}

/** Two searches in one turn draw one set of cards: papers and conferences merge, repeats dropped. */
function merged(cards: LiveCards[]): LiveCards[] {
  const out: LiveCards[] = [];
  for (const c of cards) {
    const prev = out.find((x) => x.kind === c.kind);
    // Several journal lookups (a "where should I publish" answer): one comparison of each lookup's best match.
    if (prev && c.kind === "journal" && Array.isArray(c.data)) {
      const p = prev as LiveCards & { compare?: Journal[] };
      const firstOf = (d: unknown) => (Array.isArray(d) ? (d[0] as Journal | undefined) : undefined);
      p.compare = p.compare ?? [firstOf(p.data)].filter(Boolean) as Journal[];
      const next = firstOf(c.data);
      if (next && !p.compare.some((j) => (j.id ?? j.name) === (next.id ?? next.name))) p.compare.push(next);
      continue;
    }
    if (prev && (c.kind === "papers" || c.kind === "conferences") && Array.isArray(prev.data) && Array.isArray(c.data)) {
      const key = (x: { doi?: string | null; title?: string }) => (x.doi ?? x.title ?? "").toLowerCase();
      const seen = new Set((prev.data as { doi?: string | null; title?: string }[]).map(key));
      prev.data = [...prev.data, ...(c.data as { doi?: string | null; title?: string }[]).filter((x) => !seen.has(key(x)))];
    } else out.push({ ...c, data: Array.isArray(c.data) ? [...c.data] : c.data });
  }
  return out;
}

export function LiveCardsView({ cards, answer = "", onAsk }: { cards: LiveCards[]; answer?: string; onAsk?: (text: string) => void }) {
  if (!cards.length) return null;
  return (
    <div className="flex flex-col gap-3">
      {merged(cards).map((c, i) => {
        // The conference audit (16 Dec 2026): the full card, and the older record card is not shown beside it.
        if (c.kind === "audit") return <AuditCard key={i} a={c.data as Audit} onAsk={onAsk} />;
        if (c.kind === "venue" && cards.some((x) => x.kind === "audit")) return null;
        if (c.kind === "conferences") return <Conferences key={i} list={c.data as Conf[]} />;
        // A venue with no ScholarVault record says little next to a journal card: show the journal instead.
        if (c.kind === "venue" && (c.data as Venue & { status?: string }).status === "unknown" && cards.some((x) => x.kind === "journal")) return null;
        if (c.kind === "venue") return <VenueCard key={i} v={c.data as Venue} />;
        if (c.kind === "journal") {
          const compare = (c as LiveCards & { compare?: Journal[] }).compare;
          return compare && compare.length > 1 ? <JournalCompare key={i} list={compare} /> : <JournalCards key={i} list={c.data as Journal[]} />;
        }
        if (c.kind === "web") return <WebResults key={i} data={c.data as { query?: string; results: WebResult[] }} />;
        if (c.kind === "papers") return <Papers key={i} list={c.data as Paper[]} answer={answer} />;
        if (c.kind === "doi") return <DoiCard key={i} d={c.data as Doi} />;
        if (c.kind === "citations") return <Citations key={i} c={c.data as Cite} />;
        if (c.kind === "similarity") return <SimilarityCard key={i} r={c.data as Sim} />;
        if (c.kind === "site") return <SiteCard key={i} s={c.data as Site} />;
        if (c.kind === "handoff") return <HandoffCard key={i} h={c.data as Hand} />;
        return null;
      })}
    </div>
  );
}
