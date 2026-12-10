/**
 * Design preview: every component and widget the new dashboard will use,
 * shown on its own and then assembled into the desk for each role. This is
 * the real app's code (React, coss ui, Hairline), not a mock-up.
 */
import { useEffect, useState, type ReactNode } from "react";
import { Bell, Check, Moon, Search, Sun, Trash2 } from "lucide-react";
import { LogoMark } from "@/components/brand/logo";
import { EmptyState } from "@/components/hairline/empty-state";
import { HoldToConfirm } from "@/components/hairline/hold-to-confirm";
import { toast, Toaster } from "@/components/hairline/toast-stack";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Kbd } from "@/components/ui/kbd";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ResearchChat } from "@/chat/ResearchChat";
import { cn } from "@/lib/utils";
import { Meter, Ring, STANCE, SplitBar, Tag, VerdictPill, type Stance } from "@/widgets/kit";
import { AuditSection } from "./AuditSection";
import { BoardSection } from "./BoardSection";
import { ConnectorsSection } from "./ConnectorsSection";
import { OrganizerDepthSection } from "./OrganizerDepthSection";
import { LoginSection } from "./LoginSection";
import { Gallery } from "./Gallery";
import { MobileSection } from "./MobileSection";
import { SamplesOnly } from "@/app/api";
import { NavSection } from "./NavSection";
import { StatesSection } from "./StatesSection";
import { ToolsSection } from "./ToolsSection";

const SECTIONS = [
  { id: "foundations", label: "Foundations" },
  { id: "login", label: "Sign in" },
  { id: "states", label: "States" },
  { id: "researcher", label: "Researcher widgets" },
  { id: "organizer", label: "Organizer widgets" },
  { id: "reviewer", label: "Reviewer widgets" },
  { id: "organizer-depth", label: "Organizer in depth" },
  { id: "connectors", label: "Connectors" },
  { id: "board", label: "Board (assembled)" },
  { id: "nav", label: "Navigation and layout" },
  { id: "mobile", label: "Mobile" },
  { id: "chat", label: "AI chat · generative UI" },
  { id: "tools", label: "Tools" },
  { id: "audit", label: "Live app audit" },
] as const;
type SectionId = (typeof SECTIONS)[number]["id"];

const ACCENTS = [
  { id: "ochre", label: "Ochre", color: "#b06e16" },
  { id: "saffron", label: "Saffron", color: "#c4621b" },
  { id: "teal", label: "Teal", color: "#0f766e" },
  { id: "indigo", label: "Indigo", color: "#4b4fd1" },
];

function useHashSection(): [SectionId, (s: SectionId) => void] {
  const read = () => (SECTIONS.find((s) => `#${s.id}` === window.location.hash)?.id ?? "foundations") as SectionId;
  const [section, setSection] = useState<SectionId>(read);
  useEffect(() => {
    const on = () => setSection(read());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return [section, (s) => (window.location.hash = s)];
}

/** The design preview always shows samples, signed in or not. */
export function PreviewApp() {
  return (
    <SamplesOnly>
      <PreviewBody />
    </SamplesOnly>
  );
}

function PreviewBody() {
  const [section, setSection] = useHashSection();
  const [accent, setAccent] = useState("ochre");
  const [dark, setDark] = useState(false);

  useEffect(() => {
    document.documentElement.dataset.accent = accent;
  }, [accent]);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

  return (
    <div className="min-h-dvh bg-paper text-ink">
      <header className="sticky top-0 z-30 border-b border-line bg-paper/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center gap-4 px-6">
          <LogoMark size={28} />
          <div className="leading-tight">
            <p className="text-[14px] font-semibold tracking-tight">ScholarVault Next</p>
            <p className="text-[11px] text-ink-3">Design preview · components and widgets</p>
          </div>
          <div className="ml-auto flex items-center gap-3">
            <div className="flex items-center gap-1.5" role="radiogroup" aria-label="Accent colour">
              <span className="mr-1 text-xs text-ink-3">Accent</span>
              {ACCENTS.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  role="radio"
                  aria-checked={accent === a.id}
                  aria-label={a.label}
                  title={a.label}
                  onClick={() => setAccent(a.id)}
                  className={cn("size-6 rounded-full border-2 transition-transform hover:scale-110", accent === a.id ? "border-ink" : "border-transparent")}
                  style={{ background: a.color }}
                />
              ))}
            </div>
            <Button size="icon-sm" variant="ghost" aria-label="Toggle dark mode" onClick={() => setDark((d) => !d)}>
              {dark ? <Sun /> : <Moon />}
            </Button>
          </div>
        </div>
        <nav className="mx-auto flex max-w-[1440px] gap-1 overflow-x-auto px-6 pb-2" aria-label="Preview sections">
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSection(s.id)}
              className={cn("h-8 shrink-0 rounded-lg px-3 text-[13px] font-medium transition-colors", section === s.id ? "bg-ink text-primary-foreground" : "text-ink-2 hover:bg-sunken")}
            >
              {s.label}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-[1440px] px-6 py-8">
        {section === "foundations" && <Foundations />}
        {section === "states" && <StatesSection />}
        {section === "researcher" && (
          <Section title="Researcher widgets" lead="Every widget from the prototype catalog and the live app, plus new ones. Each has a state picker; the bar at the top sets them all at once. The tag says where the idea came from; the mono line names the coss and Hairline parts it uses.">
            <Gallery role="researcher" />
          </Section>
        )}
        {section === "organizer" && (
          <Section title="Organizer widgets" lead="Built from the live organizer portal: the edition overview, the decision queue, duplicates, wires to approve, travel grants, acceptance letters, speakers, reviewer invitations, messages, series, the conference-day stage, connections, credentials, audience, trust and the outbox. Anything that emails a person is held, not clicked. Full pages are under Organizer in depth.">
            <Gallery role="organizer" />
          </Section>
        )}
        {section === "reviewer" && (
          <Section title="Reviewer widgets" lead="Matched to the live reviewer portal (four rubric criteria, recommendation, comments to the author and to the chair, conflict declaration), plus what a reviewer shows the world: recognition with badges and ORCID peer-review sync, availability, expertise and feedback from chairs.">
            <Gallery role="reviewer" />
          </Section>
        )}
        {section === "organizer-depth" && <OrganizerDepthSection />}
        {section === "connectors" && <ConnectorsSection />}
        {section === "login" && <LoginSection />}
        {section === "board" && <BoardSection />}
        {section === "nav" && <NavSection />}
        {section === "mobile" && <MobileSection />}
        {section === "chat" && (
          <Section title="AI chat · generative UI" lead="The assistant answers with components: paper cards you can save, a claim meter, a citation audit, a venue verdict. Pick a mode, then try a suggestion.">
            <div className="h-[760px] rounded-2xl border border-line bg-surface p-4 shadow-card">
              <ResearchChat className="h-full" />
            </div>
          </Section>
        )}
        {section === "tools" && <ToolsSection />}
        {section === "audit" && <AuditSection />}
      </main>
      <Toaster position="bottom-center" hotkey="" />
    </div>
  );
}

function Section({ title, lead, children }: { title: string; lead: string; children: ReactNode }) {
  return (
    <section>
      <div className="mb-6 max-w-2xl">
        <h2 className="text-xl font-semibold tracking-tight text-ink">{title}</h2>
        <p className="mt-1 text-sm leading-relaxed text-ink-2">{lead}</p>
      </div>
      {children}
    </section>
  );
}

function Block({ title, note, children, className }: { title: string; note?: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("rounded-xl border border-line bg-surface p-5 shadow-card", className)}>
      <p className="text-[13px] font-semibold text-ink">{title}</p>
      {note && <p className="mt-0.5 text-xs text-ink-3">{note}</p>}
      <div className="mt-4">{children}</div>
    </div>
  );
}

const SWATCHES = [
  ["paper", "Paper", "page"],
  ["surface", "Surface", "cards"],
  ["sunken", "Sunken", "wells, tracks"],
  ["ink", "Ink", "text, primary"],
  ["ink-2", "Ink 2", "secondary text"],
  ["ink-3", "Ink 3", "meta, icons"],
  ["line", "Line", "borders"],
  ["brand", "Accent", "one focus per view"],
  ["ok", "Supported", "verified, resolved"],
  ["warn", "Caution", "needs a look"],
  ["bad", "Risk", "retracted, high risk"],
  ["info", "Info", "links, neutral data"],
];

function Foundations() {
  const [checked, setChecked] = useState(true);
  return (
    <div className="flex flex-col gap-10">
      <Section title="Colour" lead="Warm white paper, white surfaces, ink for text and primary actions. One accent, used for focus: the active item, the live step, the one number that matters. Status colours carry meaning only.">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {SWATCHES.map(([token, name, use]) => (
            <div key={token} className="overflow-hidden rounded-xl border border-line bg-surface">
              <div className="h-16 border-b border-line" style={{ background: `var(--${token})` }} />
              <div className="px-3 py-2">
                <p className="text-[13px] font-medium text-ink">{name}</p>
                <p className="text-[11px] text-ink-3">{use}</p>
                <p className="font-mono text-[10px] text-ink-3">--{token}</p>
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Type" lead="Inter for everything, Geist Mono for DOIs, IDs and timings. Tabular figures for numbers. No serif, no italics.">
        <div className="grid gap-4 lg:grid-cols-2">
          <Block title="Scale">
            <div className="flex flex-col gap-3">
              <p className="text-2xl font-semibold tracking-tight">Page title · 24/600</p>
              <p className="text-xl font-semibold tracking-tight">Section · 20/600</p>
              <p className="text-[15px] font-semibold">Card title · 15/600</p>
              <p className="text-[13px] font-semibold">Widget title · 13/600</p>
              <p className="text-sm text-ink-2">Body · 14/400. Answers come back as papers, checks and verdicts.</p>
              <p className="text-xs text-ink-3">Meta · 12/400 · last run 2h ago</p>
              <p className="font-mono text-[11px] text-ink-3">doi:10.1038/d41586-019-03759-y</p>
            </div>
          </Block>
          <Block title="Numbers" note="Figures are the loudest thing in a widget; labels stay quiet.">
            <div className="grid grid-cols-3 gap-4">
              {[
                ["44", "references"],
                ["3", "retracted"],
                ["0.38", "venue risk"],
              ].map(([v, l]) => (
                <div key={l}>
                  <p className="num text-3xl font-semibold tracking-tight">{v}</p>
                  <p className="text-xs text-ink-3">{l}</p>
                </div>
              ))}
            </div>
          </Block>
        </div>
      </Section>

      <Section title="Buttons" lead="coss ui buttons. Ink for the one primary action; outline and ghost for the rest. Anything destructive or final needs a hold, not a click.">
        <div className="grid gap-4 lg:grid-cols-3">
          <Block title="Variants">
            <div className="flex flex-wrap gap-2">
              <Button>Run check</Button>
              <Button variant="outline">Open evidence</Button>
              <Button variant="secondary">Save</Button>
              <Button variant="ghost">Cancel</Button>
              <Button variant="destructive-outline">Remove</Button>
              <Button variant="link">Learn more</Button>
            </div>
          </Block>
          <Block title="Sizes and states">
            <div className="flex flex-wrap items-center gap-2">
              <Button size="xs">Extra small</Button>
              <Button size="sm">Small</Button>
              <Button>Default</Button>
              <Button size="lg">Large</Button>
              <Button loading>Checking</Button>
              <Button disabled>Disabled</Button>
              <Button size="icon" variant="outline" aria-label="Search">
                <Search />
              </Button>
            </div>
          </Block>
          <Block title="Hold to confirm" note="Hairline. For submit, delete, pay.">
            <div className="flex flex-wrap gap-3">
              <HoldToConfirm onConfirm={() => new Promise((r) => setTimeout(r, 600))} labels={{ idle: "Hold to submit" }} />
              <HoldToConfirm onConfirm={() => new Promise((r) => setTimeout(r, 600))} icon={<Trash2 className="size-4" />} labels={{ idle: "Hold to delete" }} />
            </div>
          </Block>
        </div>
      </Section>

      <Section title="Inputs" lead="coss ui inputs on Base UI: keyboard and screen-reader complete.">
        <div className="grid gap-4 lg:grid-cols-3">
          <Block title="Text">
            <div className="flex flex-col gap-3">
              <Input placeholder="Paste a DOI, a URL or a title" />
              <Textarea placeholder="Paste an abstract to polish" rows={3} />
            </div>
          </Block>
          <Block title="Choices">
            <div className="flex flex-col gap-3 text-sm">
              <label className="flex items-center gap-2">
                <Checkbox checked={checked} onCheckedChange={(v) => setChecked(Boolean(v))} /> Include preprints
              </label>
              <label className="flex items-center gap-2">
                <Switch defaultChecked /> Email me new papers on my topics
              </label>
              <p className="flex items-center gap-1.5 text-xs text-ink-3">
                Open search <Kbd>Ctrl</Kbd>
                <Kbd>K</Kbd>
              </p>
            </div>
          </Block>
          <Block title="Toasts" note="Hairline toast stack, bottom centre.">
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => toast.success("Saved to your library.")}>
                <Check /> Success
              </Button>
              <Button size="sm" variant="outline" onClick={() => toast("Paper hidden.", { action: { label: "Undo", onClick: () => {} } })}>
                With undo
              </Button>
              <Button size="sm" variant="outline" onClick={() => toast.error("Crossref did not answer. Try again.")}>
                Error
              </Button>
            </div>
          </Block>
        </div>
      </Section>

      <Section title="Status language" lead="The same marks everywhere: venue verdicts, citation stance, tags, meters and rings.">
        <div className="grid gap-4 lg:grid-cols-3">
          <Block title="Verdicts">
            <div className="flex flex-wrap gap-2">
              <VerdictPill verdict="verified" />
              <VerdictPill verdict="caution" />
              <VerdictPill verdict="risk" />
              <VerdictPill verdict="pending" />
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {(Object.keys(STANCE) as Stance[]).map((s) => (
                <span key={s} className={cn("inline-flex h-5 items-center rounded-md px-1.5 text-[11px] font-medium", STANCE[s].wash, STANCE[s].text)}>
                  {STANCE[s].label}
                </span>
              ))}
              <Tag>Open access</Tag>
              <Badge variant="outline">Beta</Badge>
            </div>
          </Block>
          <Block title="Meters">
            <div className="flex flex-col gap-3">
              <Meter value={72} />
              <Meter value={100} tone="ok" />
              <Meter value={40} tone="warn" />
              <SplitBar
                parts={[
                  { value: 9, className: "bg-ok", label: "Supporting" },
                  { value: 3, className: "bg-warn", label: "Mixed" },
                  { value: 1, className: "bg-bad", label: "Contrasting" },
                ]}
              />
            </div>
          </Block>
          <Block title="Rings">
            <div className="flex gap-4">
              <Ring value={9} tone="ok">
                <span className="num text-sm font-semibold">9%</span>
              </Ring>
              <Ring value={60} tone="warn">
                <span className="num text-sm font-semibold">3/5</span>
              </Ring>
              <Ring value={38} tone="bad">
                <span className="num text-xs font-semibold">0.38</span>
              </Ring>
            </div>
          </Block>
        </div>
      </Section>

      <Section title="Empty states" lead="When there is no data, say so and offer the next step. Never fill a widget with invented numbers.">
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="rounded-xl border border-line bg-surface p-4 shadow-card">
            <EmptyState scene="inbox" title="No alerts yet" description="Follow a topic and new papers land here." action={{ label: "Follow a topic", icon: <Bell className="size-4" /> }} />
          </div>
          <div className="rounded-xl border border-line bg-surface p-4 shadow-card">
            <EmptyState scene="search" title="No papers match" description="Try fewer filters or a broader phrase." secondaryAction={{ label: "Clear filters" }} />
          </div>
          <div className="rounded-xl border border-line bg-surface p-4 shadow-card">
            <EmptyState scene="done" title="All references resolve" description="44 of 44 found, none retracted." />
          </div>
        </div>
      </Section>
    </div>
  );
}
