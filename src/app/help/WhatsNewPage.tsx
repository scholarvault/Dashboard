/**
 * What's new (/<space>/new). Opening it marks the latest update as seen,
 * which clears the sidebar dot and the after-update notice.
 *
 *   pill      Hairline Announcement pill: the newest thing, opening into
 *             a card with a way to try it
 *   deck      Hairline Card deck: this update's highlights, one card each,
 *             to flick through (the same three the notice lists)
 *   history   Hairline Changelog trace: everything, newest first, filtered
 *             by New, Improved or Fixed, each entry linkable
 *
 * Data: ./releases.tsx.
 */
import { useEffect } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { AnnouncementPill } from "@/components/hairline/announcement-pill";
import { CardDeck } from "@/components/hairline/card-deck";
import { ChangelogTrace } from "@/components/hairline/changelog-trace";
import { entriesFor, highlightsFor, markSeen, RELEASE, type Highlight, type Space } from "./releases";
import { useParams } from "@tanstack/react-router";
import { useIsAdmin } from "@/app/api";
import { HighlightArt } from "./HighlightArt";

const when = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });

export function WhatsNewPage() {
  useEffect(() => markSeen("opened"), []);
  // Each workspace sees its own highlights and changelog; admin-only ones only for the platform admin.
  const params = useParams({ strict: false }) as { space?: string };
  const space = (["research", "review", "organize"].includes(params.space ?? "") ? params.space : "research") as Space;
  const admin = useIsAdmin() === true;
  const highlights = highlightsFor(space, admin);
  const entries = entriesFor(space);
  const top = highlights[0] ?? RELEASE.highlights[0];
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      {/* Latest update */}
      <section className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="flex min-w-0 flex-col justify-center gap-4 p-5 sm:p-7">
            <AnnouncementPill
              badge="New"
              more="What it does"
              card={
                <div className="flex flex-col gap-2 p-4 text-left">
                  <p className="text-[13px] font-semibold text-ink">{top.title}</p>
                  <p className="text-[12.5px] leading-relaxed text-ink-2">{top.line}</p>
                  <Link to="/$space/$page" params={{ space: top.space, page: top.page }} className="inline-flex items-center gap-1 text-[12px] font-medium text-ink underline decoration-line-strong underline-offset-2 hover:decoration-ink">
                    {top.cta} <ArrowRight className="size-3" />
                  </Link>
                </div>
              }
              className="self-center sm:self-start"
            >
              {top.title}
            </AnnouncementPill>
            <div>
              <p className="text-[11.5px] font-medium text-ink-3">
                {RELEASE.name} · {when(RELEASE.date)}
              </p>
              <h2 className="mt-1 text-[24px] font-semibold leading-tight tracking-tight text-ink sm:text-[28px]">{highlights.length === 1 ? "One new thing, ready to try" : `${["", "One", "Two", "Three", "Four", "Five"][highlights.length] ?? highlights.length} new things, ready to try`}</h2>
              <p className="mt-2 max-w-md text-[13px] leading-relaxed text-ink-2">The newest ScholarVault. What shipped in this release, and where to try it.</p>
            </div>
            <ol className="flex flex-col gap-1">
              {highlights.map((h, i) => (
                <li key={h.id}>
                  <Link to="/$space/$page" params={{ space: h.space, page: h.page }} className="group -mx-2 flex items-center gap-3 rounded-xl px-2 py-1.5 transition-colors hover:bg-sunken/70">
                    <span className="num grid size-6 shrink-0 place-items-center rounded-full bg-sunken text-[11px] font-semibold text-ink-2">{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-ink">{h.title}</span>
                    <ArrowRight className="size-3.5 shrink-0 text-ink-3 transition-transform group-hover:translate-x-0.5" />
                  </Link>
                </li>
              ))}
            </ol>
          </div>
          <div className="border-t border-line bg-sunken/50 py-6 lg:border-l lg:border-t-0">
            <CardDeck<Highlight> items={highlights} getLabel={(h) => h.title} label="This update" height={330} renderCard={(h, s) => <DeckCard h={h} active={s.active} />} />
            <p className="mt-3 text-center text-[11px] text-ink-3">Flick a card, or use the arrow keys</p>
          </div>
        </div>
      </section>

      {/* Everything */}
      <section className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-6">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-[15px] font-semibold text-ink">Everything that shipped</h2>
          <span className="text-[11.5px] text-ink-3">Newest first</span>
        </div>
        <ChangelogTrace entries={entries} initialCount={6} locales="en-IN" />
      </section>
    </div>
  );
}

function DeckCard({ h, active }: { h: Highlight; active: boolean }) {
  const Icon = h.icon;
  return (
    <div className="flex h-full flex-col">
      <HighlightArt art={h.art} className="h-[46%] shrink-0" />
      <div className="flex flex-1 flex-col gap-1.5 p-4">
        <span className="flex items-center gap-1.5 text-[11px] font-medium text-ink-3">
          <Icon className="size-3.5" /> New
        </span>
        <p className="text-[14px] font-semibold leading-snug text-ink">{h.title}</p>
        <p className="line-clamp-3 text-[12px] leading-relaxed text-ink-2">{h.line}</p>
        <Link
          to="/$space/$page"
          params={{ space: h.space, page: h.page }}
          tabIndex={active ? 0 : -1}
          onPointerDown={(e) => e.stopPropagation()}
          className="mt-auto inline-flex items-center gap-1 self-start text-[12px] font-medium text-ink underline decoration-line-strong underline-offset-2 hover:decoration-ink"
        >
          {h.cta} <ArrowRight className="size-3" />
        </Link>
      </div>
    </div>
  );
}
