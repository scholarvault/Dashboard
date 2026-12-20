/**
 * Conference announcements (17 Dec 2026). The rows are production's (conference_banners, written by the team there);
 * this app only reads them and draws them fresh:
 *
 *   AnnouncementCard   the card: a tone stripe and soft glow (gold, urgent or neutral), the megaphone with a live
 *                      pulse, the conference's name, the title and line, the action as a pill, how long it runs
 *                      ("8 days left", from ends_at), and a close button when the banner allows closing.
 *   EditionAnnouncement on a conference's public page, under its top bar (the edition's live banner).
 *   HomeAnnouncement   on each workspace's Home: the one banner production would show this person (GET
 *                      /api/real/banners, same audience rules). Closing is kept on this device.
 *
 * Links: production's own paths (/dashboard/conferences/<slug>/submit …) open the matching page here (/c/<slug>/…);
 * other paths go to production, full addresses as they are.
 */
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Megaphone, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { absolute } from "@/app/conference/real-edition";
import { useRealRead } from "@/app/real/researcher";

export type Announce = {
  id?: string;
  title: string;
  body?: string | null;
  action_label?: string | null;
  action_url?: string | null;
  tone?: string | null;
  ends_at?: string | null;
  dismissible?: boolean;
  edition?: { slug?: string | null; name?: string | null } | null;
};

const TONE = {
  gold: { stripe: "bg-[#d8a23a]", glow: "rgba(216,162,58,.16)", tile: "bg-[#f6ead2] text-[#8a5a12] dark:bg-[#3a2e18] dark:text-[#e9c27a]", dot: "bg-[#d8a23a]" },
  urgent: { stripe: "bg-bad", glow: "rgba(190,60,40,.14)", tile: "bg-bad-wash text-bad", dot: "bg-bad" },
  neutral: { stripe: "bg-ink-3", glow: "rgba(120,110,95,.10)", tile: "bg-sunken text-ink-2", dot: "bg-ink-3" },
} as const;

/** Production's dashboard paths, opened here instead; anything else as production's or as given. */
export function announceLink(url: string | null | undefined): { to: string; internal: boolean } | null {
  if (!url) return null;
  if (/^\/(research|review|organize)(\/[a-z0-9-]+)*\/?$/i.test(url)) return {to:url,internal:true};
  const m = /^\/dashboard\/conferences\/([a-z0-9-]+)(\/(submit|register))?\/?$/i.exec(url);
  if (m) return { to: `/c/${m[1]}${m[3] ? `/${m[3].toLowerCase()}` : ""}`, internal: true };
  if (/^\/c\//.test(url)) return { to: url, internal: true };
  const abs = absolute(url);
  return abs ? { to: abs, internal: false } : null;
}

/** "Ends today", "1 day left", "8 days left"; nothing past the end or without an end. */
function left(ends: string | null | undefined) {
  if (!ends) return null;
  const ms = Date.parse(ends) - Date.now();
  if (!(ms > 0)) return null;
  const days = Math.ceil(ms / 86_400_000);
  return days <= 1 ? "Ends today" : `${days} days left`;
}

export function AnnouncementCard({ a, onClose, className }: { a: Announce; onClose?: () => void; className?: string }) {
  const [expanded,setExpanded] = useState(false);
  const tone = TONE[(a.tone as keyof typeof TONE) ?? "neutral"] ?? TONE.neutral;
  const link = announceLink(a.action_url);
  const time = left(a.ends_at);
  const action = link && a.action_label && (
    <span className="inline-flex min-h-9 max-w-full items-center break-words py-1 gap-1.5 rounded-full bg-ink px-3.5 text-[12.5px] font-medium text-paper transition-transform group-hover/act:translate-x-0.5">
      {a.action_label} <ArrowRight className="size-3.5" />
    </span>
  );
  return (
    <section
      aria-label="Announcement"
      className={cn(
        "relative isolate overflow-hidden rounded-2xl border border-line bg-surface shadow-card animate-[ui-fade-up_.35s_ease-out] motion-reduce:animate-none",
        className,
      )}
    >
      {/* the tone: a stripe on the left and a soft glow behind the icon */}
      <span aria-hidden className={cn("absolute inset-y-0 left-0 w-1", tone.stripe)} />
      <span aria-hidden className="pointer-events-none absolute -left-10 -top-16 -z-10 size-56 rounded-full" style={{ background: `radial-gradient(circle, ${tone.glow}, transparent 70%)` }} />
      <div className="flex items-start gap-3 [overflow-wrap:anywhere] py-3.5 pl-4 pr-11 sm:items-center sm:gap-4 sm:py-4 sm:pl-5">
        <span className={cn("relative grid size-10 shrink-0 place-items-center rounded-xl", tone.tile)}>
          <Megaphone className="size-[18px]" />
          <span aria-hidden className="absolute -right-0.5 -top-0.5 flex size-2.5">
            <span className={cn("absolute inset-0 rounded-full opacity-60 animate-ping motion-reduce:animate-none", tone.dot)} />
            <span className={cn("relative size-2.5 rounded-full ring-2 ring-surface", tone.dot)} />
          </span>
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-x-2 text-[11px] font-medium text-ink-3">
              {a.edition?.name && <span>{a.edition.name}</span>}
              {a.edition?.name && time && <span aria-hidden>·</span>}
              {time && <span className="num">{time}</span>}
            </p>
            <p className="mt-0.5 text-[14px] font-semibold leading-snug tracking-[-0.01em] text-ink">{a.title}</p>
            {a.body && <><p className="mt-0.5 whitespace-pre-line text-[12.5px] leading-relaxed text-ink-2">{!expanded && a.body.length>125 ? a.body.slice(0,122).replace(/\s+\S*$/,"")+"…" : a.body}</p>
            {a.body.length>125 && <button className="min-h-8 text-xs font-medium underline underline-offset-2" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>{expanded?"Show less":"Read full announcement"}</button>}</>}
          </div>
          {action &&
            (link!.internal ? (
              <Link to={link!.to} className="group/act shrink-0 self-start sm:self-center max-w-full">
                {action}
              </Link>
            ) : (
              <a href={link!.to} className="group/act shrink-0 self-start sm:self-center">
                {action}
              </a>
            ))}
        </div>
      </div>
      {onClose && a.dismissible !== false && (
        <button type="button" aria-label="Close the announcement" onClick={onClose} className="absolute right-2 top-2 grid size-8 place-items-center rounded-full text-ink-3 transition-colors hover:bg-sunken hover:text-ink">
          <X className="size-4" />
        </button>
      )}
    </section>
  );
}

const closedKey = (id: string) => `sv:banner-closed:${id}`;
function isClosed(id: string) {
  try {
    return localStorage.getItem(closedKey(id)) === "1";
  } catch {
    return false;
  }
}

/** Home: the banner production would show this person, if any, until they close it. */
export function HomeAnnouncement({ className }: { className?: string }) {
  const q = useRealRead<{ banner: (Announce & { id: string }) | null }>(["banner"], "/real/banners");
  const [closed, setClosed] = useState<string | null>(null);
  const a = q.data?.banner;
  if (!a || closed === a.id || isClosed(a.id)) return null;
  const close = () => {
    try {
      localStorage.setItem(closedKey(a.id), "1");
    } catch {
      /* private mode: closed for this visit */
    }
    setClosed(a.id);
  };
  return <AnnouncementCard key={a.id} a={a} onClose={close} className={className} />;
}

/**
 * A conference's own announcement on its public page (ConferencePage, under the top bar; not on the submit, register
 * or apply forms). Closed stays closed on this device until the organizers post a different one.
 */
export function EditionAnnouncement({ a, slug }: { a: Announce | null | undefined; slug: string }) {
  const key = a ? `sv:announcement-closed:${slug}:${a.title}` : "";
  const [closed, setClosed] = useState(false);
  if (!a || closed) return null;
  try {
    if (localStorage.getItem(key) === "1") return null;
  } catch {
    /* private mode */
  }
  const close = () => {
    try {
      localStorage.setItem(key, "1");
    } catch {
      /* private mode: closed for this visit */
    }
    setClosed(true);
  };
  return (
    <div className="mx-auto w-full max-w-6xl px-4 pt-4 sm:px-6">
      <AnnouncementCard a={a} onClose={close} />
    </div>
  );
}
