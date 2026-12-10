/**
 * Navigation and layout, for discussion: the proposed menu per workspace,
 * three layout options as wireframes, where every control lives, and where
 * each page of the live app moves to.
 */
import { useState, type ReactNode } from "react";
import { Award, ChevronRight, FileText, Mic, Quote, ShieldCheck, Sparkles, Telescope } from "lucide-react";
import { CommandPalette } from "@/components/hairline/command-palette";
import type { SidebarItem } from "@/components/hairline/sidebar";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { FOOTER, MIGRATION, STAGE_RULE, WORKSPACES, navFor } from "@/shell/nav";
import { Tag } from "@/widgets/kit";
import type { Role } from "@/widgets/catalog";

export function NavSection() {
  const [liveDay, setLiveDay] = useState(false);
  return (
    <div className="flex flex-col gap-12">
      <Part
        title="Menu, per workspace"
        lead="One sidebar, three workspaces. Home, Ask AI and Inbox stay at the top; every other category is a group that opens and closes, like the prototype (Participate, Research tools, Library). Click a group to fold it. The organizer keeps Reach and integrations as its own group."
      >
        <label className="mb-4 inline-flex items-center gap-2.5 rounded-lg border border-line bg-surface px-3 py-2 text-[13px] text-ink shadow-card">
          <Switch checked={liveDay} onCheckedChange={setLiveDay} />
          Simulate conference day
          <span className="text-xs text-ink-3">· watch Virtual Stage appear</span>
        </label>
        <div className="grid items-start gap-4 lg:grid-cols-3">
          {(["researcher", "organizer", "reviewer"] as Role[]).map((r) => (
            <MenuTree key={r} role={r} liveDay={liveDay} />
          ))}
        </div>
      </Part>

      <Part
        title="Should Virtual Stage be in the menu?"
        lead="Not as a permanent row. It is the video stage, used on conference day; a row that is dead 360 days a year teaches people to ignore the menu. It appears when it matters, with a live dot, and the rest of the year it is one search away."
      >
        <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-card">
          <table className="w-full text-left text-sm">
            <thead className="bg-sunken/60 text-xs text-ink-3">
              <tr>
                <th className="px-4 py-2.5 font-medium">Workspace</th>
                <th className="px-4 py-2.5 font-medium">Shown when</th>
                <th className="px-4 py-2.5 font-medium">Where</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {STAGE_RULE.map((r) => (
                <tr key={r.who} className="align-top">
                  <td className="whitespace-nowrap px-4 py-2.5 font-medium text-ink">
                    <span className="inline-flex items-center gap-2">
                      <Mic className="size-4 text-ink-3" />
                      {r.who}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-ink-2">{r.when}</td>
                  <td className="px-4 py-2.5 text-xs text-ink-2">{r.where}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Part>

      <Part title="Layout options" lead="Three ways to arrange the shell. A is what the Board page shows. B is the pattern on most dashboards on Mobbin (Plain, Asana, Linear). C drops the sidebar.">
        <div className="grid gap-4 lg:grid-cols-3">
          <Option
            letter="A"
            title="Sidebar, board, slide-over assistant"
            pick
            pros={["Every page one click away, labelled", "Board gets the full width; the assistant slides over instead of squeezing it", "Hairline Sidebar collapses to icons and becomes a drawer below 768 px"]}
            cons={["Sidebar takes 240 px on laptops (collapsible)"]}
          >
            <Wire sidebar="full" assistant />
          </Option>
          <Option
            letter="B"
            title="Icon rail and section list"
            pros={["Workspaces as icons on a 56 px rail; the list shows the current workspace only", "Scales to many organizer workspaces"]}
            cons={["Two columns of chrome before content", "Icons alone are hard to learn for occasional users"]}
          >
            <Wire sidebar="rail" />
          </Option>
          <Option letter="C" title="Top navigation" pros={["Most room for the board", "Familiar from older portals"]} cons={["Seven tools do not fit a top bar; they hide in a menu", "Workspace switching is buried"]}>
            <Wire sidebar="top" />
          </Option>
        </div>
      </Part>

      <Part title="Where every control lives" lead="The same thing is in one place only. The live app has the plan in three places (crown, gift, Settings) and notifications in two; here each has one home.">
        <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-card">
          <table className="w-full text-left text-sm">
            <thead className="bg-sunken/60 text-xs text-ink-3">
              <tr>
                <th className="px-4 py-2.5 font-medium">Place</th>
                <th className="px-4 py-2.5 font-medium">Holds</th>
                <th className="px-4 py-2.5 font-medium">Component</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {PLACEMENTS.map(([place, holds, comp]) => (
                <tr key={place}>
                  <td className="whitespace-nowrap px-4 py-2.5 font-medium text-ink">{place}</td>
                  <td className="px-4 py-2.5 text-ink-2">{holds}</td>
                  <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] text-ink-3">{comp}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Part>

      <Part title="Search and commands" lead="Ctrl K opens one palette for pages, papers, conferences and actions. Typing a question hands it to the assistant. Try it: press Ctrl K or click the field.">
        <div className="rounded-xl border border-line bg-surface p-5 shadow-card">
          <CommandPalette
            hotkey="mod+k"
            showTrigger
            triggerLabel="Search or ask"
            placeholder="Search pages, papers, conferences, or ask"
            items={[
              { id: "check", label: "Check a conference", group: "Tools", icon: <ShieldCheck className="size-4" />, keywords: ["verify", "predatory"] },
              { id: "audit", label: "Audit references", group: "Tools", icon: <Quote className="size-4" /> },
              { id: "ask", label: "Ask the assistant", group: "Tools", icon: <Sparkles className="size-4" />, shortcut: ["A"] },
              { id: "papers", label: "Papers", group: "Go to", icon: <FileText className="size-4" />, shortcut: ["G", "P"] },
              { id: "conf", label: "Conferences", group: "Go to", icon: <Telescope className="size-4" />, shortcut: ["G", "C"] },
              { id: "certs", label: "Certificates", group: "Go to", icon: <Award className="size-4" /> },
            ]}
          />
        </div>
      </Part>

      <Part title="Where each live page moves" lead="From the read-only audit of app.scholarvault.in. Every page has a home in the new menu.">
        <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-card">
          <table className="w-full text-left text-sm">
            <thead className="bg-sunken/60 text-xs text-ink-3">
              <tr>
                <th className="px-4 py-2.5 font-medium">Live app</th>
                <th className="px-4 py-2.5 font-medium">New home</th>
                <th className="px-4 py-2.5 font-medium">Why</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {MIGRATION.map((m) => (
                <tr key={m.now}>
                  <td className="px-4 py-2.5">
                    <p className="font-medium text-ink">{m.now}</p>
                    <p className="font-mono text-[10px] text-ink-3">{m.path}</p>
                  </td>
                  <td className="px-4 py-2.5 text-brand-ink">{m.goes}</td>
                  <td className="px-4 py-2.5 text-xs text-ink-2">{m.why}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Part>
    </div>
  );
}

const PLACEMENTS: [string, string, string][] = [
  ["Sidebar top", "Workspace switcher: Research, Review, each organizer series, Institution (soon), create, join with code", "Hairline Sidebar"],
  ["Under the switcher", "Search or ask, Ctrl K", "Hairline CommandPalette"],
  ["Sidebar body", "Home, Ask AI, Inbox, then collapsible groups (one level, like the prototype)", "Hairline Sidebar group rows"],
  ["Sidebar foot", "Plan and credits card, Help, What's new, Settings", "Hairline Sidebar notice"],
  ["User menu", "Profile, Plan, Settings, Invite, Theme, Install app, Shortcuts, Sign out", "Hairline Sidebar userMenu"],
  ["Top bar left", "Workspace and page title", "—"],
  ["Top bar middle", "Auto-arrange and its Why, on boards only", "coss Switch, Hairline AnnouncementPill"],
  ["Top bar right", "Add widget, Edit layout, Inbox bell, Assistant", "coss Sheet, Hairline NotificationBell"],
  ["Widget header", "Ask AI about this, and the menu: size, pin, move, refresh, open, settings, hide", "coss Menu"],
  ["Board foot", "Agents island: what is running now", "Hairline LiveActivity"],
  ["Right edge", "Assistant, slides over the board", "Hairline PromptComposer + generative parts"],
  ["Phones", "Bottom dock with four places; AI on a hold, not a tab", "see the Mobile page"],
];

function MenuTree({ role, liveDay }: { role: Role; liveDay: boolean }) {
  const ws = WORKSPACES.find((w) => w.id === role)!;
  const sections = navFor(role, { liveDay, stageScheduled: liveDay });
  const [closed, setClosed] = useState<Set<string>>(() => new Set(role === "researcher" ? ["tools"] : []));
  const toggle = (id: string) =>
    setClosed((c) => {
      const n = new Set(c);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  return (
    <div className="rounded-xl border border-line bg-surface p-3 shadow-card">
      <div className="mb-2 flex items-center gap-2 rounded-lg bg-sunken px-2.5 py-2">
        <span className="grid size-6 place-items-center rounded-md bg-ink text-[11px] font-bold text-primary-foreground">{ws.name[0]}</span>
        <div className="leading-tight">
          <p className="text-[13px] font-semibold text-ink">{ws.name}</p>
          <p className="text-[11px] text-ink-3">{ws.detail}</p>
        </div>
      </div>
      {sections.map((s) => (
        <ul key={s.id} className="mb-1.5 border-b border-line pb-1.5 last:border-0">
          {s.items.map((it) => (it.items ? <Group key={it.id} item={it} open={!closed.has(it.id)} onToggle={() => toggle(it.id)} /> : <Leaf key={it.id} item={it} />))}
        </ul>
      ))}
      <div className="mt-1 border-t border-line pt-2">
        {FOOTER.map((it) => {
          const Icon = it.icon!;
          return (
            <p key={it.id} className="flex h-7 items-center gap-2.5 px-2 text-xs text-ink-3">
              <Icon className="size-3.5" /> {it.label}
            </p>
          );
        })}
      </div>
    </div>
  );
}

function Leaf({ item, nested }: { item: SidebarItem; nested?: boolean }) {
  const Icon = item.icon!;
  return (
    <li className={cn("flex h-8 items-center gap-2.5 rounded-md px-2 text-[13px]", item.dot ? "bg-bad-wash/60 font-medium text-bad" : "text-ink-2", nested && "pl-3")}>
      {!nested && <Icon className={cn("size-4", item.dot ? "text-bad" : "text-ink-3")} />}
      <span className="flex-1 truncate">{item.label}</span>
      {item.dot && <span className="size-2 animate-pulse rounded-full bg-bad" />}
      {item.badge ? <span className="num rounded-full bg-sunken px-1.5 text-[11px] text-ink-2">{item.badge}</span> : null}
    </li>
  );
}

function Group({ item, open, onToggle }: { item: SidebarItem; open: boolean; onToggle: () => void }) {
  const Icon = item.icon!;
  const total = item.items!.reduce((n, c) => n + (c.badge ?? 0), 0);
  const live = item.items!.some((c) => c.dot);
  return (
    <li>
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-[13px] font-medium text-ink hover:bg-sunken">
        <Icon className="size-4 text-ink-3" />
        <span className="flex-1 truncate text-left">{item.label}</span>
        {!open && live && <span className="size-2 rounded-full bg-bad" />}
        {!open && total > 0 && <span className="num text-[11px] text-ink-3">{total}</span>}
        <ChevronRight className={cn("size-3.5 text-ink-3 transition-transform", open && "rotate-90")} />
      </button>
      <div className="grid transition-[grid-template-rows] duration-200" style={{ gridTemplateRows: open ? "1fr" : "0fr" }}>
        <ul className="ml-[17px] overflow-hidden border-l border-line pl-1.5">
          {item.items!.map((c) => (
            <Leaf key={c.id} item={c} nested />
          ))}
        </ul>
      </div>
    </li>
  );
}

function Option({ letter, title, pros, cons, pick, children }: { letter: string; title: string; pros: string[]; cons: string[]; pick?: boolean; children: ReactNode }) {
  return (
    <div className={cn("flex flex-col overflow-hidden rounded-xl border bg-surface shadow-card", pick ? "border-brand" : "border-line")}>
      <div className="border-b border-line bg-paper p-4">{children}</div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="flex items-center gap-2">
          <span className="grid size-6 place-items-center rounded-md bg-ink text-xs font-bold text-primary-foreground">{letter}</span>
          <p className="text-[14px] font-semibold text-ink">{title}</p>
          {pick && <Tag className="ml-auto bg-brand-wash text-brand-ink">Recommended</Tag>}
        </div>
        <ul className="flex flex-col gap-1 text-xs text-ink-2">
          {pros.map((p) => (
            <li key={p} className="flex gap-1.5">
              <span className="text-ok">+</span>
              {p}
            </li>
          ))}
          {cons.map((c) => (
            <li key={c} className="flex gap-1.5">
              <span className="text-bad">−</span>
              {c}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** A greyscale wireframe of the shell. */
export function Wire({ sidebar, assistant }: { sidebar: "full" | "rail" | "top"; assistant?: boolean }) {
  const cards = (
    <div className="grid flex-1 grid-cols-3 gap-1.5">
      <div className="col-span-3 h-8 rounded border border-brand/40 bg-brand-wash/60" />
      <div className="h-12 rounded border border-line bg-surface" />
      <div className="h-12 rounded border border-line bg-surface" />
      <div className="h-12 rounded border border-line bg-surface" />
      <div className="col-span-2 h-12 rounded border border-line bg-surface" />
      <div className="h-12 rounded border border-line bg-surface" />
    </div>
  );
  return (
    <div className="relative flex h-44 overflow-hidden rounded-lg border border-line-strong bg-paper text-[8px] text-ink-3">
      {sidebar === "full" && (
        <div className="flex w-16 shrink-0 flex-col gap-1 border-r border-line bg-surface p-1.5">
          <div className="h-4 rounded bg-sunken" />
          <div className="h-3 rounded border border-line" />
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className={cn("h-1.5 rounded-full", i === 0 ? "bg-ink/70" : "bg-line-strong")} style={{ width: `${60 + ((i * 13) % 35)}%` }} />
          ))}
          <div className="mt-auto h-6 rounded border border-line bg-paper" />
        </div>
      )}
      {sidebar === "rail" && (
        <>
          <div className="flex w-6 shrink-0 flex-col items-center gap-1.5 border-r border-line bg-ink/90 py-1.5">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className={cn("size-3 rounded", i === 0 ? "bg-surface" : "bg-surface/30")} />
            ))}
          </div>
          <div className="flex w-14 shrink-0 flex-col gap-1 border-r border-line bg-surface p-1.5">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className={cn("h-1.5 rounded-full", i === 1 ? "bg-ink/70" : "bg-line-strong")} />
            ))}
          </div>
        </>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 p-1.5">
        <div className="flex h-4 items-center gap-1 rounded border border-line bg-surface px-1">
          {sidebar === "top" &&
            [0, 1, 2, 3, 4].map((i) => <div key={i} className={cn("h-1.5 w-6 rounded-full", i === 0 ? "bg-ink/70" : "bg-line-strong")} />)}
          <div className="ml-auto size-2 rounded-full bg-line-strong" />
        </div>
        {cards}
        <div className="mx-auto h-2.5 w-16 rounded-full bg-ink/80" />
      </div>
      {assistant && <div className="absolute inset-y-1.5 right-1.5 w-14 rounded border border-line bg-surface shadow-float" />}
    </div>
  );
}

function Part({ title, lead, children }: { title: string; lead: string; children: ReactNode }) {
  return (
    <section>
      <div className="mb-5 max-w-3xl">
        <h2 className="text-xl font-semibold tracking-tight text-ink">{title}</h2>
        <p className="mt-1 text-sm leading-relaxed text-ink-2">{lead}</p>
      </div>
      {children}
    </section>
  );
}
