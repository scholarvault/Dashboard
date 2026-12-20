/**
 * The stage: what fills the room between the header and the dock.
 *
 * Four views, picked from the ⋯ menu (Adjust view), each person for themselves, kept per browser:
 *   auto     when someone shares, the newest share fills the stage and earlier ones wait in a
 *            stack in the corner (a host's welcome slides give way to the speaker's talk, and
 *            come back with a click). People sit in a rail beside it. With no share: the grid.
 *   side     every share the same size, side by side (one share: as auto).
 *   speaker  whoever is talking fills the stage; everyone else in a strip. Shares wait in the stack.
 *   gallery  everyone the same size. Shares wait in the stack.
 *
 * A host can pin a share for everyone (the room's store, key "pinShare"): it fills every screen,
 * in every view, until a host unpins it or it ends. So a host can put the welcome slides back in
 * front while the speaker wraps up, then stop the speaker's share without the room seeing it go.
 * Anyone can still bring another share forward for themselves from the stack.
 *
 * Built from the kit's own tiles and screen share view; the kit's grid would keep the first share
 * in front and has no way to choose another, so the arrangement is ours.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Columns2, LayoutGrid, MicOff, MonitorUp, Pin, PinOff, Presentation, ScreenShareOff, UserRound } from "lucide-react";
import { roleOf, TimerPill, type StageTimer } from "./host/HostPanel";
import { askToStop } from "./host/stop-share";
import { PresentTools } from "./present/Presenting";
import type { useRealtimeKitClient } from "@cloudflare/realtimekit-react";
import { RtkAudioVisualizer, RtkAvatar, RtkGrid, RtkNameTag, RtkParticipantTile, RtkScreenshareView, RtkSimpleGrid, RtkSpotlightGrid } from "@cloudflare/realtimekit-react-ui";
import { cn } from "@/lib/utils";

type Meeting = NonNullable<ReturnType<typeof useRealtimeKitClient>[0]>;
type Peer = Meeting["self"] | ReturnType<Meeting["participants"]["joined"]["toArray"]>[number];

export type View = "auto" | "side" | "speaker" | "gallery";
export const VIEWS: { id: View; label: string; line: string; icon: React.ElementType }[] = [
  { id: "auto", label: "Auto", line: "Newest presentation in front, others stacked", icon: Presentation },
  { id: "side", label: "Side by side", line: "Every presentation the same size", icon: Columns2 },
  { id: "speaker", label: "Speaker", line: "Whoever is talking, large", icon: UserRound },
  { id: "gallery", label: "Gallery", line: "Everyone the same size", icon: LayoutGrid },
];

const KEY = "sv:stage-view";
export function useView(): [View, (v: View) => void] {
  const [view, setView] = useState<View>(() => {
    const v = typeof localStorage !== "undefined" ? localStorage.getItem(KEY) : null;
    return v === "side" || v === "speaker" || v === "gallery" ? v : "auto";
  });
  const set = (v: View) => {
    setView(v);
    try {
      localStorage.setItem(KEY, v);
    } catch {
      /* private mode */
    }
  };
  return [view, set];
}

/** Who is on stage, who is sharing (newest first), and who is talking. */
function useStageRoster(meeting: Meeting) {
  const [, bump] = useState(0);
  const since = useRef(new Map<string, number>());
  useEffect(() => {
    const tick = () => bump((n) => n + 1);
    const maps = [meeting.participants.joined, meeting.participants.active] as unknown as { on(e: string, f: () => void): void; removeListener(e: string, f: () => void): void }[];
    const events = ["participantJoined", "participantLeft", "participantsUpdate", "screenShareUpdate", "stageStatusUpdate", "videoUpdate", "audioUpdate"];
    maps.forEach((m) => events.forEach((e) => m.on(e, tick)));
    const parts = meeting.participants as unknown as { on(e: string, f: () => void): void; removeListener(e: string, f: () => void): void };
    parts.on("activeSpeaker", tick);
    meeting.self.on("screenShareUpdate", tick);
    meeting.self.on("videoUpdate", tick);
    meeting.self.on("audioUpdate", tick);
    const stage = meeting.stage as unknown as { on(e: string, f: () => void): void; removeListener(e: string, f: () => void): void } | undefined;
    stage?.on("stageStatusUpdate", tick);
    return () => {
      maps.forEach((m) => events.forEach((e) => m.removeListener(e, tick)));
      parts.removeListener("activeSpeaker", tick);
      meeting.self.removeListener("screenShareUpdate", tick);
      meeting.self.removeListener("videoUpdate", tick);
      meeting.self.removeListener("audioUpdate", tick);
      stage?.removeListener("stageStatusUpdate", tick);
    };
  }, [meeting]);

  const selfOnStage = meeting.stage?.status === "ON_STAGE";
  const others = meeting.participants.active.toArray() as Peer[];
  const people: Peer[] = selfOnStage ? [...others.filter((p) => p.id !== meeting.self.id), meeting.self] : others;

  // Sharing: everyone joined plus me. Each new share is stamped when we first see it.
  const sharing = [...(meeting.participants.joined.toArray() as Peer[]).filter((p) => p.screenShareEnabled), ...(meeting.self.screenShareEnabled ? [meeting.self] : [])];
  const ids = new Set(sharing.map((p) => p.id));
  for (const id of [...since.current.keys()]) if (!ids.has(id)) since.current.delete(id);
  sharing.forEach((p, i) => !since.current.has(p.id) && since.current.set(p.id, Date.now() + i));
  const shares = sharing.sort((a, b) => (since.current.get(b.id) ?? 0) - (since.current.get(a.id) ?? 0));

  const speakerId = meeting.participants.lastActiveSpeaker;
  const speaker = people.find((p) => p.id === speakerId) ?? people.find((p) => p.id !== meeting.self.id) ?? people[0] ?? null;
  return { people, shares, speaker };
}

/** One person's tile, as the kit's grids draw it. */
function Tile({ p, meeting, className }: { p: Peer; meeting: Meeting; className?: string }) {
  return (
    <RtkParticipantTile participant={p} meeting={meeting} nameTagPosition="bottom-left" className={cn("!h-full !w-full", className)}>
      <RtkAvatar participant={p} size="sm" />
      <RtkNameTag participant={p} meeting={meeting} size="sm">
        <RtkAudioVisualizer participant={p} slot="start" size="sm" />
      </RtkNameTag>
    </RtkParticipantTile>
  );
}

const screenOf = (p: Peer, meeting: Meeting) => (p.id === meeting.self.id ? "Your screen" : `${p.name}'s screen`);

/** What a host can do to a share: pin it for everyone (or unpin), and stop it (not your own: that's on your presenting bar). */
export type ShareControl = { pinned: string | null; pinnedBy?: { name: string; role?: string; mine: boolean }; canHost: boolean; onPin?: (peerId: string | null) => void };

/** "Pinned by Asha Rao · Co-host": whoever pinned it, host or co-host, by name. */
function PinnedBy({ by }: { by?: ShareControl["pinnedBy"] }) {
  const who = by?.name || "a host";
  return (
    <span className={cn(pill, "max-w-72 text-ink-2")} title={`Pinned for everyone by ${who}${by?.role ? ` (${by.role.toLowerCase()})` : ""}`}>
      <Pin className="size-3.5 shrink-0" />
      <span className="truncate">Pinned by {who}</span>
      {by?.role && <span className="shrink-0 text-ink-3">· {by.role}</span>}
    </span>
  );
}

// Smaller on phones, where the stage is narrow.
const pill = "inline-flex h-7 items-center gap-1 rounded-full border border-white/10 bg-[#151412]/80 px-2.5 text-[11px] font-medium text-ink backdrop-blur-xl sm:h-8 sm:gap-1.5 sm:px-3 sm:text-xs";

function ShareActions({ p, meeting, control, compact = false }: { p: Peer; meeting: Meeting; control: ShareControl; compact?: boolean }) {
  const isPinned = control.pinned === p.id;
  const mine = p.id === meeting.self.id;
  if (!control.canHost) return isPinned ? <PinnedBy by={control.pinnedBy} /> : null;
  return (
    <>
      {/* Another host's or co-host's pin: say whose, beside the Unpin they can still use. */}
      {isPinned && !compact && control.pinnedBy && !control.pinnedBy.mine && <PinnedBy by={control.pinnedBy} />}
      <button type="button" onClick={() => control.onPin?.(isPinned ? null : p.id)} aria-pressed={isPinned} className={cn(pill, "hover:bg-white/10", isPinned && "border-transparent bg-[#F1EDE5] text-[#151412] hover:bg-[#F1EDE5]/90")}>
        {isPinned ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}
        {compact ? (isPinned ? "Unpin" : "Pin") : (
          <>
            <span className="sm:hidden">{isPinned ? "Unpin" : "Pin for all"}</span>
            <span className="max-sm:hidden">{isPinned ? "Unpin for everyone" : "Pin for everyone"}</span>
          </>
        )}
      </button>
      {!mine && (
        <button type="button" onClick={() => void askToStop(meeting, p.id)} aria-label={`Stop ${p.name}'s presentation`} className={cn(pill, "hover:bg-bad hover:text-white")}>
          <ScreenShareOff className="size-3.5" /> {compact ? "Stop" : (
            <>
              <span className="sm:hidden">Stop</span>
              <span className="max-sm:hidden">Stop presentation</span>
            </>
          )}
        </button>
      )}
    </>
  );
}

/** Shares not in front, stacked like slides on a desk. Click one to bring it forward (for you). */
function ShareStack({ shares, meeting, onPick, control }: { shares: Peer[]; meeting: Meeting; onPick: (id: string) => void; control: ShareControl }) {
  if (!shares.length) return null;
  const top = shares[0];
  return (
    <div className="pointer-events-none absolute bottom-3 left-3 max-sm:bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-10">
      <div className="relative" style={{ paddingTop: Math.min(shares.length - 1, 2) * 8 }}>
        {shares
          .slice(0, 3)
          .reverse()
          .map((p, i, arr) => {
            const depth = arr.length - 1 - i; // 0 = front
            return (
              <motion.div
                key={p.id}
                layout
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: -depth * 8, scale: 1 - depth * 0.05 }}
                transition={{ type: "spring", stiffness: 400, damping: 30 }}
                className={cn("pointer-events-auto relative w-40 overflow-hidden rounded-xl border border-white/15 bg-[#23211D] shadow-[0_12px_32px_-12px_rgb(0_0_0/0.8)] sm:w-48", depth > 0 && "absolute inset-x-0 bottom-0")}
                style={{ zIndex: 10 - depth }}
              >
                <button type="button" onClick={() => onPick(p.id)} aria-label={`Show ${p.id === meeting.self.id ? "your" : `${p.name}'s`} presentation`} className="group block w-full text-left">
                  <div className="relative aspect-video">
                    {depth === 0 && p.id !== meeting.self.id ? (
                      <RtkScreenshareView participant={p} meeting={meeting} hideFullScreenButton nameTagPosition="bottom-left" className="pointer-events-none !h-full !w-full" />
                    ) : (
                      <span className="grid h-full place-items-center text-ink-3">
                        <MonitorUp className="size-6" />
                      </span>
                    )}
                    <span className="absolute inset-0 grid place-items-center bg-black/0 text-xs font-semibold text-transparent transition group-hover:bg-black/50 group-hover:text-white">Show</span>
                  </div>
                  {depth === 0 && (
                    <span className="flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-ink-2">
                      {control.pinned === p.id ? <Pin className="size-3 shrink-0 text-brand-ink" /> : <MonitorUp className="size-3 shrink-0" />}
                      <span className="truncate">{screenOf(p, meeting)}</span>
                      {p.id === top.id && shares.length > 1 && <span className="shrink-0 text-ink-3">+{shares.length - 1}</span>}
                    </span>
                  )}
                </button>
                {/* Hosts can end a waiting share without bringing it forward first. */}
                {depth === 0 && control.canHost && p.id !== meeting.self.id && (
                  <button type="button" onClick={() => void askToStop(meeting, p.id)} aria-label={`Stop ${p.name}'s presentation`} title="Stop this presentation" className="absolute right-1.5 top-1.5 grid size-7 place-items-center rounded-full bg-[#151412]/85 text-ink hover:bg-bad hover:text-white">
                    <ScreenShareOff className="size-3.5" />
                  </button>
                )}
              </motion.div>
            );
          })}
      </div>
    </div>
  );
}

/** People beside a presentation: a column on wide screens, a row on phones. */
function PeopleRail({ people, meeting }: { people: Peer[]; meeting: Meeting }) {
  if (!people.length) return null;
  return (
    <div className="flex shrink-0 gap-2 overflow-auto [scrollbar-width:none] max-sm:h-24 max-sm:flex-row sm:w-56 sm:flex-col lg:w-64">
      {people.map((p) => (
        <div key={p.id} className="aspect-video shrink-0 overflow-hidden rounded-2xl max-sm:h-full sm:w-full">
          <Tile p={p} meeting={meeting} />
        </div>
      ))}
    </div>
  );
}

const BACK: Record<View, string> = { auto: "auto", side: "side by side", speaker: "speaker", gallery: "gallery" };

/** A phone held upright (17 Dec 2026): tiles take the screen's shape, as video calls do, instead of 16:9 letterboxes. */
function usePortraitPhone() {
  const q = "(max-width: 640px) and (orientation: portrait)";
  const [on, setOn] = useState(() => typeof window !== "undefined" && window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const sync = () => setOn(m.matches);
    m.addEventListener("change", sync);
    return () => m.removeEventListener("change", sync);
  }, []);
  return on;
}

/** The visible screen as "W:H" while `on` (follows rotation and the address bar), else null. */
function useScreenShape(on: boolean) {
  const read = () => (typeof window === "undefined" ? null : `${Math.round(window.innerWidth)}:${Math.round(window.innerHeight)}`);
  const [shape, setShape] = useState<string | null>(() => (on ? read() : null));
  useEffect(() => {
    if (!on) return setShape(null);
    const sync = () => setShape(read());
    sync();
    window.addEventListener("resize", sync);
    return () => window.removeEventListener("resize", sync);
  }, [on]);
  return shape;
}

/** Leave the kit's participant tile mounted. The linework is decorative.
 * Only the audio visualizer responds to sound from the current participant. */
function AudioSpotlight({ person, title, timer }: { person: Peer; title: string; timer: StageTimer }) {
  const role = roleOf(person);
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl [container-type:size]">
      <div className="sv-audio-spotlight absolute inset-0 flex flex-col items-center justify-center bg-[radial-gradient(ellipse_at_center,#21352f,#111513_70%)] text-center text-[#f9f5e9]">
        <svg viewBox="0 0 400 400" aria-hidden className="absolute size-[min(112cqw,86cqh)]" fill="none" stroke="#e7c589">
          {Array.from({ length: 30 }, (_, i) => (
            <ellipse key={i} cx="200" cy="200" rx={134 + i * 1.65} ry={112 + i * 0.88} transform={`rotate(${i * 5.8} 200 200)`} opacity={0.12 + i / 140} strokeWidth=".65" />
          ))}
        </svg>
        <div className="relative flex w-[min(70cqw,43cqh)] flex-col items-center">
          <div className="mb-[2cqh] flex items-center gap-2 text-[#f1d298]">
            {person.audioEnabled ? <RtkAudioVisualizer participant={person} size="sm" /> : <MicOff className="size-4" aria-label="Muted" />}
            <span className="text-[11px] font-semibold uppercase tracking-[.15em]">{role ?? "On stage"}</span>
          </div>
          <p className="line-clamp-2 text-balance text-[clamp(18px,4cqh,36px)] font-semibold leading-tight tracking-tight [overflow-wrap:anywhere]">{person.name}</p>
          <p className="mt-2 line-clamp-2 text-balance text-[clamp(12px,2cqh,16px)] text-white/75 [overflow-wrap:anywhere]">{title}</p>
          {timer && <div className="mt-[2cqh]" aria-hidden><TimerPill timer={timer} /></div>}
        </div>
      </div>
    </div>
  );
}

export function Stage({ meeting, view, control, title, timer }: { meeting: Meeting; view: View; control: ShareControl; title: string; timer: StageTimer }) {
  const portrait = usePortraitPhone();
  const { people, shares, speaker } = useStageRoster(meeting);
  // An upright phone with one person on stage: the tile takes the screen's own shape, so the video fills it edge to
  // edge (FaceTime-like). Two or more share the screen in tall 9:16 tiles.
  const screen = useScreenShape(portrait && people.length <= 1);
  const shape = portrait ? (screen ?? "9:16") : "16:9";
  const [picked, setPicked] = useState<string | null>(null);
  const newest = shares[0]?.id ?? null;
  const pinned = shares.find((s) => s.id === control.pinned) ? control.pinned : null;
  // A new share, a new pin, or a new view each start fresh: a pick lasts until one of them changes.
  useEffect(() => setPicked(null), [newest, view, pinned]);

  // A pinned share that ends unpins itself (a host's client clears the key).
  const shareIds = shares.map((s) => s.id).join(",");
  const seen = useRef(new Set<string>());
  useEffect(() => {
    const now = new Set(shares.map((s) => s.id));
    if (control.canHost && control.pinned && seen.current.has(control.pinned) && !now.has(control.pinned)) control.onPin?.(null);
    seen.current = now;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- shareIds stands for the list
  }, [shareIds, control.pinned, control.canHost]);

  const front = shares.find((s) => s.id === picked) ?? shares.find((s) => s.id === pinned) ?? shares[0] ?? null;
  const sideBySide = view === "side" && shares.length > 1 && !pinned && !picked;
  const presenting = !!front && !sideBySide && (view === "auto" || view === "side" || !!picked || !!pinned);
  const waiting = useMemo(() => shares.filter((s) => !presenting || s.id !== front?.id), [shares, presenting, front]);
  const pick = (id: string) => setPicked(id);
  // While you present, your presenting bar (Presenting.tsx) sits at the top: these buttons go below it.
  const top = shares.some((s) => s.id === meeting.self.id) ? "top-12 sm:top-16 max-sm:top-[calc(6.5rem+env(safe-area-inset-top))]" : "top-3 max-sm:top-[calc(3.75rem+env(safe-area-inset-top))]";

  if (sideBySide)
    return (
      <div className="flex h-full min-h-0 gap-2 max-sm:flex-col">
        <div className={cn("grid min-h-0 min-w-0 flex-1 gap-2", shares.length === 2 ? "sm:grid-cols-2" : "grid-cols-2")}>
          {shares.slice(0, 4).map((p) => (
            <div key={p.id} data-present-frame className="relative min-h-0 overflow-hidden rounded-2xl bg-[#151412]">
              <RtkScreenshareView participant={p} meeting={meeting} nameTagPosition="bottom-left" className="!h-full !w-full" />
              {p.id === meeting.self.id && <PresentTools />}
              <div className={cn("absolute right-14 z-10 flex gap-1.5", top)}>
                <ShareActions p={p} meeting={meeting} control={control} compact />
              </div>
            </div>
          ))}
        </div>
        <PeopleRail people={people} meeting={meeting} />
      </div>
    );

  if (presenting && front)
    return (
      <div className="flex h-full min-h-0 gap-2 max-sm:flex-col">
        <div data-present-frame className="relative min-h-0 min-w-0 flex-1 overflow-hidden rounded-2xl bg-[#151412]">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={front.id} initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} className="h-full w-full">
              <RtkScreenshareView participant={front} meeting={meeting} nameTagPosition="bottom-left" className="!h-full !w-full" />
            </motion.div>
          </AnimatePresence>
          {front.id === meeting.self.id && <PresentTools />}
          <ShareStack shares={waiting} meeting={meeting} onPick={pick} control={control} />
          {/* Top right, left of the kit's full-screen button; hands sit top left, your presenting bar top centre. */}
          <div className={cn("absolute right-14 z-10 flex flex-wrap justify-end gap-1.5", top)}>
            {picked && (picked !== (pinned ?? newest) || view !== "auto") && (
              <button type="button" onClick={() => setPicked(null)} className={cn(pill, "hover:bg-white/10")}>
                {pinned ? "Back to the pinned presentation" : view === "auto" ? "Back to the newest" : `Back to ${BACK[view]}`}
              </button>
            )}
            <ShareActions p={front} meeting={meeting} control={control} />
          </div>
        </div>
        <PeopleRail people={people} meeting={meeting} />
      </div>
    );

  return (
    <div className="relative h-full w-full">
      {view === "speaker" && people.length > 1 && speaker ? (
        <RtkSpotlightGrid participants={people.filter((p) => p.id !== speaker.id)} pinnedParticipants={[speaker]} meeting={meeting} aspectRatio={shape} className="h-full w-full" />
      ) : view === "gallery" && people.length ? (
        <RtkSimpleGrid participants={people} meeting={meeting} aspectRatio={shape} className="h-full w-full" />
      ) : (
        <RtkGrid aspectRatio={shape} className="h-full w-full" />
      )}
      {shares.length === 0 && people.length === 1 && speaker?.videoEnabled === false && (
        <AudioSpotlight person={speaker} title={title} timer={timer} />
      )}
      <ShareStack shares={waiting} meeting={meeting} onPick={pick} control={control} />
    </div>
  );
}
