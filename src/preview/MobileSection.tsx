/**
 * Phones: the dock, where AI lives, and how widgets behave at 360 px.
 * AI is not a dock tab. A tap on Ask opens the typed composer in a bottom
 * drawer; a hold starts voice, through Hairline HoldToStart, so a pocket
 * or a scroll never opens the microphone.
 */
import { useState, type ReactNode } from "react";
import { FileText, Home, Inbox, Mic, Sparkles, Telescope } from "lucide-react";
import { HoldToStart } from "@/components/hairline/hold-to-start";
import { PromptComposer } from "@/components/hairline/prompt-composer";
import { cn } from "@/lib/utils";
import { Tag } from "@/widgets/kit";
import { CallsWidget, NextActionsWidget } from "@/widgets/researcher-home";
import { DeadlinesWidget } from "@/widgets/researcher";

export function MobileSection() {
  return (
    <div className="flex flex-col gap-10">
      <div className="max-w-3xl">
        <h2 className="text-xl font-semibold tracking-tight text-ink">On a phone</h2>
        <p className="mt-1 text-sm leading-relaxed text-ink-2">
          A dock with four places at the bottom, in thumb reach. The assistant is not a fifth tab in the middle: it is an Ask button at the dock's right end. Tap it to type; hold it to
          talk. The hold uses Hairline Hold to start, so voice never starts by accident. Widgets stack in one column at their Small size, with the same seven states.
        </p>
      </div>

      <div className="flex flex-wrap justify-center gap-8">
        <Phone caption="Home. Widgets in one column; Ask at the dock's end.">
          <HomeScreen />
        </Phone>
        <Phone caption="Tap Ask: the composer in a bottom drawer.">
          <ComposerScreen />
        </Phone>
        <Phone caption="Hold Ask: voice, after a deliberate hold.">
          <VoiceScreen />
        </Phone>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Plan title="Why not a centre AI tab" points={["A centre tab says AI is a place. It is a tool you use from anywhere, about what is on screen.", "It pushes real places (Papers, Inbox) to the edges.", "The current beta already opens the assistant with a hold, for the same reason."]} />
        <Plan title="The dock" points={["Home · Papers · Conferences · Inbox, then Ask", "Profile and Settings sit behind the avatar, top right", "Organizer workspace: Overview · Submissions · Registrations · Inbox", "Review workspace: Overview · Assignments · Invitations · Inbox"]} />
        <Plan title="What changes from desktop" points={["Sidebar becomes a left drawer (Hairline Sidebar does this below 768 px)", "Widget menu opens as a bottom drawer (coss Drawer)", "Hold to confirm stays for submit, decide and pay", "Agents island sits above the dock"]} />
      </div>
    </div>
  );
}

function Phone({ caption, children }: { caption: string; children: ReactNode }) {
  return (
    <figure className="flex w-[360px] flex-col items-center gap-3">
      <div className="relative h-[740px] w-[360px] overflow-hidden rounded-[44px] border-[10px] border-ink bg-paper shadow-float">
        <div className="absolute left-1/2 top-2 z-30 h-5 w-24 -translate-x-1/2 rounded-full bg-ink" />
        {children}
      </div>
      <figcaption className="text-center text-xs text-ink-3">{caption}</figcaption>
    </figure>
  );
}

function StatusBar() {
  return <div className="flex h-9 shrink-0 items-end justify-between px-6 pb-1 text-[11px] font-semibold text-ink">9:41</div>;
}

function Dock({ active = "home", ask = "idle" }: { active?: string; ask?: "idle" | "open" | "voice" }) {
  const items = [
    { id: "home", label: "Home", icon: Home },
    { id: "papers", label: "Papers", icon: FileText },
    { id: "conf", label: "Conferences", icon: Telescope },
    { id: "inbox", label: "Inbox", icon: Inbox, badge: 3 },
  ];
  return (
    <div className="absolute inset-x-0 bottom-0 z-20 flex items-center gap-2 border-t border-line bg-surface/95 px-3 pb-6 pt-2 backdrop-blur">
      <nav className="flex flex-1 justify-between" aria-label="Dock">
        {items.map((it) => (
          <button key={it.id} type="button" className={cn("relative flex w-14 flex-col items-center gap-0.5 text-[10px] font-medium", active === it.id ? "text-ink" : "text-ink-3")}>
            <it.icon className="size-5" strokeWidth={active === it.id ? 2.2 : 1.8} />
            {it.label}
            {it.badge && <span className="num absolute -top-1 right-2 grid size-4 place-items-center rounded-full bg-brand text-[9px] text-white">{it.badge}</span>}
          </button>
        ))}
      </nav>
      <button
        type="button"
        aria-label="Ask AI: tap to type, hold to talk"
        className={cn(
          "grid size-12 shrink-0 place-items-center rounded-2xl text-primary-foreground shadow-float transition-colors",
          ask === "idle" ? "bg-ink" : ask === "open" ? "bg-brand" : "bg-brand ring-4 ring-brand-wash",
        )}
      >
        {ask === "voice" ? <Mic className="size-5" /> : <Sparkles className="size-5" />}
      </button>
    </div>
  );
}

function HomeScreen() {
  return (
    <div className="flex h-full flex-col">
      <StatusBar />
      <div className="flex items-center gap-2 px-4 pb-2 pt-1">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] text-ink-3">Saturday, 5 December</p>
          <p className="text-lg font-semibold tracking-tight text-ink">Good morning, Shyam</p>
        </div>
        <span className="grid size-8 place-items-center rounded-full bg-sunken text-xs font-semibold text-ink-2">SR</span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-28">
        <div className="flex flex-col gap-3 [&>section]:shadow-none">
          <div className="flex items-center gap-2 rounded-xl border border-brand/30 bg-brand-wash/50 px-3 py-2.5 text-xs text-brand-ink">
            <Sparkles className="size-4 shrink-0" />
            <span className="flex-1">Two items block your Edge caching paper.</span>
            <span className="font-medium">Fix</span>
          </div>
          <NextActionsWidget />
          <DeadlinesWidget />
          <CallsWidget />
        </div>
      </div>
      <Dock />
    </div>
  );
}

function ComposerScreen() {
  const [v, setV] = useState("");
  return (
    <div className="relative flex h-full flex-col">
      <StatusBar />
      <div className="flex-1 px-4 opacity-40">
        <div className="mt-2 h-6 w-40 rounded bg-line-strong" />
        <div className="mt-4 h-28 rounded-xl border border-line bg-surface" />
        <div className="mt-3 h-28 rounded-xl border border-line bg-surface" />
      </div>
      <div className="absolute inset-0 z-10 bg-ink/20" />
      <div className="absolute inset-x-0 bottom-0 z-20 rounded-t-3xl border-t border-line bg-surface px-3 pb-8 pt-2 shadow-float">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line-strong" />
        <p className="px-1 text-sm font-semibold text-ink">Ask about this screen</p>
        <div className="mt-2 flex flex-wrap gap-1.5 px-1">
          <Tag className="bg-brand-wash text-brand-ink">Home board</Tag>
          <Tag className="bg-brand-wash text-brand-ink">Edge caching paper</Tag>
        </div>
        <div className="mt-2 flex flex-col gap-1.5 px-1">
          {["Why is my paper blocked?", "Is ICDS 2027 safe to submit to?", "Audit Chapter 2 references"].map((s) => (
            <button key={s} type="button" onClick={() => setV(s)} className="rounded-lg border border-line px-3 py-2 text-left text-xs text-ink-2">
              {s}
            </button>
          ))}
        </div>
        <div className="mt-3">
          <PromptComposer value={v} onValueChange={setV} onSubmit={() => setV("")} status="ready" placeholder="Ask, check or draft" />
        </div>
        <p className="mt-2 text-center text-[10px] text-ink-3">coss Drawer (composer pinned above the keyboard) · Hairline PromptComposer</p>
      </div>
    </div>
  );
}

function VoiceScreen() {
  const [active, setActive] = useState(false);
  return (
    <div className="relative flex h-full flex-col">
      <StatusBar />
      <div className="flex flex-1 flex-col justify-end gap-3 px-3 pb-28">
        <p className="px-1 text-xs text-ink-3">Hold the card or the Ask button. Let go early and nothing happens.</p>
        <HoldToStart
          active={active}
          onActiveChange={setActive}
          label="Hold to talk"
          activeLabel="End"
          holdingLabel="Keep holding"
          hint="Hold to start voice"
          palette="solar"
          holdMs={1200}
        >
          <div className="flex flex-col gap-1 p-1">
            <p className="text-sm font-semibold text-ink">{active ? "Listening" : "Talk to your research assistant"}</p>
            <p className="text-xs text-ink-3">{active ? "Ask about anything on your board. Tap End to stop." : "Voice starts only after a deliberate hold, so a pocket or a scroll never opens the mic."}</p>
          </div>
        </HoldToStart>
        <p className="text-center text-[10px] text-ink-3">Hairline HoldToStart · 1.2 s hold</p>
      </div>
      <Dock ask={active ? "voice" : "idle"} />
    </div>
  );
}

function Plan({ title, points }: { title: string; points: string[] }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-4 shadow-card">
      <p className="text-[14px] font-semibold text-ink">{title}</p>
      <ul className="mt-2 flex list-disc flex-col gap-1 pl-4 text-xs leading-relaxed text-ink-2">
        {points.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
    </div>
  );
}
