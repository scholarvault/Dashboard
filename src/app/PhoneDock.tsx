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
import { AiMark } from "@/components/brand/ai-mark";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState, type RefObject } from "react";
import { aboutQuestion, askAbout, clearAskAbout, useAskAbout, type AskAbout } from "@/chat/ask-about";
import { useResearcherOverview } from "@/app/real/researcher";
import { ArrowRight, BookOpenCheck, ClipboardCheck, FileText, Home, Inbox, LayoutDashboard, LoaderCircle, MailOpen, Search, Telescope, Trophy } from "lucide-react";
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
  // "Ask AI about this" from a widget, on a phone: the dock grows into Ask, about that widget.
  const about = useAskAbout();
  const dockAbout = about?.target === "dock" ? about : null;
  useEffect(() => {
    if (dockAbout) setAskOpen(true);
  }, [dockAbout?.at]); // eslint-disable-line react-hooks/exhaustive-deps
  // While Ask is open, floating nudges (Finish your profile) step out of its way.
  useEffect(() => {
    document.body.toggleAttribute("data-ask-open", askOpen);
    return () => document.body.removeAttribute("data-ask-open");
  }, [askOpen]);
  const wrap = useRef<HTMLDivElement>(null);
  const { hidden, activity } = useStepAside(wrap, askOpen, page);
  // Things that sit above the dock (the reading pill) drop down while it's away.
  useEffect(() => {
    document.documentElement.toggleAttribute("data-dock-hidden", hidden);
    return () => document.documentElement.removeAttribute("data-dock-hidden");
  }, [hidden]);
  const places = PLACES[role];

  const items: DockItem[] = [
    ...places.map((p) => ({ id: p.id, label: p.label, icon: <p.icon className="size-5" strokeWidth={1.9} />, badge: demo ? p.badge : 0 })),
    // Only researchers have the AI. Organizers and reviewers get Search, which also answers questions about their data.
    ...(role !== "researcher"
      ? [{ id: "search", label: "Search", title: "Search workspace and help", icon: <Search className="size-5" strokeWidth={1.9} /> }]
      : [
    // A running agent shows as a count on Ask; its progress is the first thing in the panel.
    { id: "ask", label: "Ask", title: "Ask ScholarVault AI", badge: agent?.status === "running" ? 1 : 0, icon: <AiMark className="size-5 text-ink-2" active={agent?.status === "running"} />, content: <AskPanel key={dockAbout?.at ?? "page"} role={role} demo={demo} context={pageLabel} about={dockAbout} agent={agent} onDone={() => setAskOpen(false)} /> },
        ]),
  ];

  return (
    <div
      ref={wrap}
      data-hidden={hidden ? "" : undefined}
      aria-hidden={hidden || undefined}
      inert={hidden}
      className="sv-phone-dock pointer-events-none fixed inset-x-0 bottom-0 z-30 px-2 pb-[max(env(safe-area-inset-bottom),10px)] transition-[translate,opacity] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] data-[hidden]:translate-y-[130%] data-[hidden]:opacity-0 motion-reduce:transition-none md:hidden"
    >
      {activity && !askOpen && (
        <button
          type="button"
          className="pointer-events-auto mx-auto mb-1 flex min-h-9 items-center gap-2 rounded-full border border-line bg-surface px-3 text-xs font-medium text-ink shadow-card"
          onClick={() => {
            activity.focus({ preventScroll: true });
            activity.scrollIntoView({ block: "center" });
          }}
        >
          <LoaderCircle className="size-4 text-brand-ink motion-safe:animate-spin" />
          {activity.dataset.svActivity}
          <ArrowRight className="size-3.5 -rotate-90" />
        </button>
      )}
      <MagnifyingDock
        label={`${pageLabel} · dock`}
        items={items}
        value={askOpen ? "ask" : page}
        onValueChange={(id) => (id === "search" ? openSearch() : id !== "ask" && onNav(id))}
        open={askOpen}
        onOpenChange={(o) => {
          setAskOpen(o);
          // Closed without asking: forget the widget, so the next Ask is about the screen again.
          if (!o && dockAbout) window.setTimeout(() => !location.pathname.endsWith("/ask") && clearAskAbout(), 400);
        }}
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
  const [activity, setActivity] = useState<HTMLElement | null>(null);

  // Overlays: watch the DOM, since drawers, sheets and menus portal to <body>.
  useEffect(() => {
    let frame = 0;
    const check = () => {
      frame = 0;
      const open = [...document.querySelectorAll<HTMLElement>(OVERLAY)].some((el) => !dock.current?.contains(el) && !el.closest("[inert]") && el.getClientRects().length > 0);
      setOverlay(open);
      // Only advertise work while its progress view is mounted and reachable.
      setActivity(document.querySelector<HTMLElement>("[data-sv-activity]"));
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
    // Smoothness (13 Dec 2026): the dock only exists below 768 px (md:hidden), so a wide screen skips this
    // entirely, and on phones the reading of scroll sizes happens once per frame, not once per scroll event.
    const phone = window.matchMedia("(max-width: 767.98px)");
    let pending: EventTarget | null = null;
    let frame = 0;
    const onScroll = (e: Event) => {
      if (!phone.matches) return;
      pending = e.target;
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        const target = pending;
        pending = null;
        if (target) read(target);
      });
    };
    const read = (target: EventTarget) => {
      const t = target === document ? document.scrollingElement : (target as HTMLElement | null);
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
    return () => (document.removeEventListener("scroll", onScroll, { capture: true }), cancelAnimationFrame(frame));
  }, [dock]);

  // A new page starts with the dock showing.
  useEffect(() => setScrolledAway(false), [page]);

  return { hidden: !askOpen && (overlay || typing || scrolledAway), activity };
}

/** What's on the screen right now (the page's main region), for "Explain this screen". */
const screenText = () => {
  const squash = (t: string | null | undefined) => (t ?? "").replace(/\s+/g, " ").trim();
  // A board has no <main>: read each widget as "Title: what it shows", one per line.
  const widgets = [...document.querySelectorAll<HTMLElement>("section.sv-widget")];
  const text = widgets.length
    ? widgets.map((w) => `${squash(w.querySelector("h3")?.textContent)}: ${squash(w.querySelector("[data-widget-body]")?.textContent ?? w.textContent)}`).join("\n")
    : squash(document.querySelector("main")?.textContent);
  return text.slice(0, 4000);
};

/** Starters from your own records (Demo data off): a call closing, your latest paper; then two that always help. */
function useStarters(role: Role, demo: boolean): string[] {
  const ov = useResearcherOverview();
  if (demo || role !== "researcher") return PROMPTS[role];
  const d = ov.data;
  const out: string[] = [];
  const days = (iso: string) => Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
  const call = d?.saved.map((x) => x.edition).concat(d?.open ?? []).find((e) => e.closesAt && days(e.closesAt) >= 0);
  if (call) out.push(`Is ${call.name} a genuine conference?`);
  const paper = d?.submissions[0];
  if (paper) out.push(`What's next for my paper "${paper.title.length > 40 ? `${paper.title.slice(0, 38)}…` : paper.title}"?`);
  out.push("Find a conference I can still submit to", "Audit my references");
  return out.slice(0, 4);
}

function AskPanel({ role, demo, context, about, agent, onDone }: { role: Role; demo: boolean; context: string; about?: AskAbout | null; agent?: LiveActivityData | null; onDone: () => void }) {
  const navigate = useNavigate();
  const starters = useStarters(role, demo);
  // "Explain this screen": what the page shows goes along, and it's answered free (POST /api/chat/about).
  const explainScreen = () => {
    askAbout(context, screenText());
    onDone();
    void navigate({ to: "/$space/$page", params: { space: "research", page: "ask" }, search: { q: aboutQuestion(context) } as never });
  };
  const [text, setText] = useState(about ? aboutQuestion(about.title) : "");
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
      {about ? (
        <div className="flex flex-wrap gap-1.5">
          <Tag className="bg-brand-wash text-brand-ink">{about.title}</Tag>
          <span className="self-center text-[11px] text-ink-3">what it shows goes with your question</span>
        </div>
      ) : (
        <button type="button" onClick={explainScreen} className="flex items-center gap-2 rounded-xl bg-brand-wash/60 px-3 py-2 text-left text-[13px] text-ink transition-colors hover:bg-brand-wash active:scale-[.99]">
          <span className="min-w-0 flex-1">
            <span className="font-medium">Explain this screen</span>
            <span className="block text-[11px] text-ink-3">{context} · free, reads what's shown</span>
          </span>
          <ArrowRight className="size-4 shrink-0 text-brand-ink" />
        </button>
      )}
      {/* One swipeable row of starters, so the panel stays short. */}
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none]">
        {starters.map((s) => (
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
        // 17 Dec 2026: while you speak, the right button sends what you said and the left stops, keeping it to edit.
        dictation
        onStopListening={(said) => {
          voice.stop();
          if (said) setText((t) => (t.trim() ? `${t.trim()} ${said}` : said));
        }}
        muted={voice.muted}
        onMutedChange={voice.setMuted}
        transcript={voice.transcript}
        getLevel={voice.audio.getLevel}
        getSpectrum={voice.audio.getSpectrum}
        error={voice.error || undefined}
        placeholder="Ask, check or draft"
        onSubmit={async (v) => {
          const q = v.trim();
          if (!q) return;
          // The answer lives in Ask AI, with its cards and sources: hand the question over and close the sheet.
          voice.stop();
          setText("");
          onDone();
          void navigate({ to: "/$space/$page", params: { space: "research", page: "ask" }, search: { q } as never });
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
      setError("Voice needs the microphone. Allow it from the lock icon in the address bar, or type your question.");
    }
  };

  const setMuted = (m: boolean) => {
    setMutedState(m);
    stream?.getAudioTracks().forEach((t) => (t.enabled = !m));
  };

  return { state, setState, start, stop, muted, setMuted, transcript, error, audio };
}
