/**
 * The phone dock (below 768 px), as approved in the design preview: four
 * places in thumb reach, then Ask at the end. Built on Hairline's
 * MagnifyingDock, so the icons swell under the finger, a pad glides to the
 * current place, and Ask grows the dock itself up into the composer.
 *
 * Ask is not a place: it opens over whatever page you are on, about that
 * page. Typing and voice share one Hairline Voice bar.
 *
 * The dock steps aside (slides down) when something else needs the bottom of
 * the screen: an open drawer, sheet, dialog or menu; the keyboard, while a
 * field outside the dock has focus; and while you scroll down to read. It
 * comes back on the first scroll up, at the end of the page, and when the
 * overlay closes. It never hides while Ask is open.
 */
import { useEffect, useRef, useState, type RefObject } from "react";
import { BookOpenCheck, ClipboardCheck, FileText, Home, Inbox, LayoutDashboard, MailOpen, Search, Sparkles, Telescope, Trophy } from "lucide-react";
import type { LiveActivityData } from "@/components/hairline/live-activity";
import { MagnifyingDock, type DockItem } from "@/components/hairline/magnifying-dock";
import { useVoiceAudio, VoiceBar, type VoiceBarState } from "@/components/hairline/voice-bar";
import { Tag } from "@/widgets/kit";
import { openSearch } from "@/app/organizer/ui";
import type { Role } from "@/widgets/catalog";

type Place = { id: string; label: string; icon: typeof Home; badge?: number };

const PLACES: Record<Role, Place[]> = {
  researcher: [
    { id: "home", label: "Home", icon: Home },
    { id: "papers", label: "Papers", icon: FileText },
    { id: "conferences", label: "Conferences", icon: Telescope },
    { id: "inbox", label: "Inbox", icon: Inbox, badge: 3 },
  ],
  reviewer: [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "assignments", label: "Assignments", icon: ClipboardCheck, badge: 3 },
    { id: "invitations", label: "Invitations", icon: MailOpen, badge: 2 },
    { id: "recognition", label: "Record", icon: Trophy },
  ],
  organizer: [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "home", label: "Home", icon: Home },
    { id: "abstracts", label: "Abstracts", icon: BookOpenCheck },
    { id: "inbox", label: "Inbox", icon: Inbox, badge: 3 },
  ],
};

const PROMPTS: Record<Role, string[]> = {
  researcher: ["Why is my paper blocked?", "Is this conference real?", "Audit my references"],
  reviewer: ["Summarise this paper's method", "What should I check first?", "Draft a kind note on a weak point"],
  organizer: [],
};

export function PhoneDock({ role, page, pageLabel, demo, onNav, agent }: { role: Role; page: string; pageLabel: string; demo: boolean; onNav: (id: string) => void; agent?: LiveActivityData | null }) {
  const [askOpen, setAskOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const hidden = useStepAside(wrap, askOpen, page);
  // Things that sit above the dock (the reading pill) drop down while it's away.
  useEffect(() => {
    document.documentElement.toggleAttribute("data-dock-hidden", hidden);
    return () => document.documentElement.removeAttribute("data-dock-hidden");
  }, [hidden]);
  const places = PLACES[role];
  const here = places.some((p) => p.id === page) ? page : places[0].id;

  const items: DockItem[] = [
    ...places.map((p) => ({ id: p.id, label: p.label, icon: <p.icon className="size-5" strokeWidth={1.9} />, badge: demo ? p.badge : 0 })),
    // Organizers have no AI chat: the last slot is Search, which also answers questions about their data.
    ...(role === "organizer"
      ? [{ id: "search", label: "Search", title: "Search or ask", icon: <Search className="size-5" strokeWidth={1.9} /> }]
      : [
    // A running agent shows as a count on Ask; its progress is the first thing in the panel.
    { id: "ask", label: "Ask", title: "Ask about this screen", badge: agent?.status === "running" ? 1 : 0, icon: <Sparkles className="size-5 text-brand" strokeWidth={1.9} />, content: <AskPanel role={role} context={pageLabel} agent={agent} onDone={() => setAskOpen(false)} /> },
        ]),
  ];

  return (
    <div
      ref={wrap}
      data-hidden={hidden ? "" : undefined}
      aria-hidden={hidden || undefined}
      inert={hidden}
      className="pointer-events-none fixed inset-x-0 bottom-0 z-30 px-2 pb-[max(env(safe-area-inset-bottom),10px)] transition-[translate,opacity] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] data-[hidden]:translate-y-[130%] data-[hidden]:opacity-0 motion-reduce:transition-none md:hidden"
    >
      <MagnifyingDock
        label={`${pageLabel} · dock`}
        items={items}
        value={askOpen ? "ask" : here}
        onValueChange={(id) => (id === "search" ? openSearch() : id !== "ask" && onNav(id))}
        open={askOpen}
        onOpenChange={setAskOpen}
        size={42}
        magnification={1.45}
        panelWidth={360}
        className="[&>*]:pointer-events-auto"
      />
    </div>
  );
}

/** Overlays that own the screen while open. The sidebar drawer sets aria-modal; menus and listboxes may sit near the bottom. */
const OVERLAY = '[aria-modal="true"], [role="dialog"][data-open], [role="alertdialog"], [role="menu"], [role="listbox"]';
const FIELD = 'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="button"]):not([type="submit"]), textarea, select, [contenteditable="true"]';

/** Whether the dock should step aside. See the note at the top of the file. */
function useStepAside(dock: RefObject<HTMLElement | null>, askOpen: boolean, page: string) {
  const [overlay, setOverlay] = useState(false);
  const [typing, setTyping] = useState(false);
  const [scrolledAway, setScrolledAway] = useState(false);

  // Overlays: watch the DOM, since drawers, sheets and menus portal to <body>.
  useEffect(() => {
    let frame = 0;
    const check = () => {
      frame = 0;
      const open = [...document.querySelectorAll<HTMLElement>(OVERLAY)].some((el) => !dock.current?.contains(el) && !el.closest("[inert]") && el.getClientRects().length > 0);
      setOverlay(open);
    };
    const queue = () => (frame ||= requestAnimationFrame(check));
    const mo = new MutationObserver(queue);
    mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-modal", "data-open", "role", "inert", "hidden"] });
    check();
    return () => (mo.disconnect(), cancelAnimationFrame(frame));
  }, [dock]);

  // Keyboard: a focused field outside the dock means the keyboard is up.
  useEffect(() => {
    const update = () => {
      const el = document.activeElement as HTMLElement | null;
      setTyping(!!el && el.matches(FIELD) && !dock.current?.contains(el));
    };
    // On focusout the next field isn't focused yet; look once it is.
    const later = () => setTimeout(update, 0);
    document.addEventListener("focusin", update);
    document.addEventListener("focusout", later);
    return () => {
      document.removeEventListener("focusin", update);
      document.removeEventListener("focusout", later);
    };
  }, [dock]);

  // Reading: down hides, up shows; the top and the end of a page show it.
  useEffect(() => {
    const last = new WeakMap<EventTarget, number>();
    const onScroll = (e: Event) => {
      const t = e.target === document ? document.scrollingElement : (e.target as HTMLElement | null);
      if (!t || !(t instanceof HTMLElement) || dock.current?.contains(t)) return;
      if (t.scrollHeight - t.clientHeight < 120) return; // a short strip (chips, tabs) is not the page
      const y = t.scrollTop;
      const prev = last.get(t) ?? 0; // pages open at the top
      const d = y - prev;
      if (Math.abs(d) < 6) return;
      last.set(t, y);
      const atEnd = y + t.clientHeight >= t.scrollHeight - 8;
      setScrolledAway(y > 64 && d > 0 && !atEnd);
    };
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => document.removeEventListener("scroll", onScroll, { capture: true });
  }, [dock]);

  // A new page starts with the dock showing.
  useEffect(() => setScrolledAway(false), [page]);

  return !askOpen && (overlay || typing || scrolledAway);
}

function AskPanel({ role, context, agent, onDone }: { role: Role; context: string; agent?: LiveActivityData | null; onDone: () => void }) {
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const voice = useVoice();
  return (
    <div className="flex flex-col gap-2.5 p-1 text-left">
      {agent?.status === "running" && (
        <div className="rounded-lg border border-line bg-sunken/60 px-3 py-2">
          <div className="flex items-center gap-2 text-xs">
            <span className="size-3 shrink-0 animate-spin rounded-full border-[1.5px] border-ink-3/30 border-t-ink-2 motion-reduce:animate-none" />
            <span className="font-medium text-ink">{agent.title ?? agent.label}</span>
            {agent.progress !== undefined && <span className="ml-auto tabular-nums text-ink-3">{Math.round(agent.progress * 100)}%</span>}
          </div>
          {agent.progress !== undefined && (
            <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-line">
              <div className="h-full rounded-full bg-brand" style={{ width: `${agent.progress * 100}%` }} />
            </div>
          )}
          {agent.detail && <p className="mt-1.5 text-[11px] text-ink-3">{agent.detail}</p>}
        </div>
      )}
      <div className="flex flex-wrap gap-1.5">
        <Tag className="bg-brand-wash text-brand-ink">{context}</Tag>
      </div>
      {/* One swipeable row of starters, so the panel stays short. */}
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none]">
        {PROMPTS[role].map((s) => (
          <button key={s} type="button" onClick={() => setText(s)} className="shrink-0 whitespace-nowrap rounded-full border border-line px-3 py-1.5 text-xs text-ink-2 transition-colors hover:bg-sunken active:scale-[.98]">
            {s}
          </button>
        ))}
      </div>
      {/* Type, or tap the wave to talk: Hairline Voice bar. */}
      <VoiceBar
        layout="bar"
        className="!min-h-[96px]"
        palette="theme"
        showAttach={false}
        value={text}
        onValueChange={setText}
        state={voice.state}
        onStateChange={voice.setState}
        onVoiceStart={voice.start}
        onCancel={voice.stop}
        muted={voice.muted}
        onMutedChange={voice.setMuted}
        transcript={voice.transcript}
        getLevel={voice.audio.getLevel}
        getSpectrum={voice.audio.getSpectrum}
        error={voice.error || undefined}
        placeholder="Ask, check or draft"
        onSubmit={async (v) => {
          // The bar shows Thinking while this runs; state is ours, so we hand it back to idle.
          voice.setState("thinking");
          await new Promise((r) => setTimeout(r, 900));
          voice.stop();
          setText("");
          setNote(`Asked: "${v.trim().slice(0, 60)}". The assistant is not connected in this build yet, so no answer comes back.`);
        }}
      />
      {note && (
        <p className="text-[11px] text-ink-3">
          {note}{" "}
          <button type="button" className="underline underline-offset-2" onClick={() => (setNote(""), onDone())}>
            Close
          </button>
        </p>
      )}
    </div>
  );
}

/* The microphone for the Voice bar: real mic levels drive the wave; words come
 * from the browser's own speech recognition where it has one. Nothing is
 * recorded or uploaded by ScholarVault. */
type Recognition = { continuous: boolean; interimResults: boolean; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onerror: (() => void) | null; start: () => void; stop: () => void };

function useVoice() {
  const [state, setState] = useState<VoiceBarState>("idle");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [muted, setMutedState] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [error, setError] = useState("");
  const rec = useRef<Recognition | null>(null);
  const audio = useVoiceAudio(stream);

  const stop = () => {
    rec.current?.stop();
    rec.current = null;
    stream?.getTracks().forEach((t) => t.stop());
    setStream(null);
    setTranscript("");
    setState("idle");
  };

  const start = async () => {
    setError("");
    setTranscript("");
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      setStream(s);
      setState("listening");
      const W = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
      const R = W.SpeechRecognition ?? W.webkitSpeechRecognition;
      if (R) {
        const r = new R();
        r.continuous = true;
        r.interimResults = true;
        r.onresult = (e) => setTranscript(Array.from(e.results, (x) => x[0].transcript).join(" "));
        r.onerror = () => {};
        r.start();
        rec.current = r;
      }
    } catch {
      setState("idle");
      setError("The microphone is blocked. Allow it in the browser, or type instead.");
    }
  };

  const setMuted = (m: boolean) => {
    setMutedState(m);
    stream?.getAudioTracks().forEach((t) => (t.enabled = !m));
  };

  return { state, setState, start, stop, muted, setMuted, transcript, error, audio };
}
