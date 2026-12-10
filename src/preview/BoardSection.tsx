/**
 * The assembled board inside the proposed shell: Hairline Sidebar with the
 * workspace switcher, a top bar with board controls, an alert banner, the
 * widget grid, and the agents island. A scenario switch (preview only)
 * shows how auto-arrange reorders the board and which widgets start empty.
 */
import { useState } from "react";
import { AppShell } from "@/app/AppShell";
import { BoardPage } from "@/app/BoardPage";
import { SCENARIOS, type Scenario } from "@/app/scenarios";
import { FOOTER, NAV, WORKSPACES } from "@/shell/nav";
import { IconRailShell } from "@/shell/IconRailShell";
import type { Role } from "@/widgets/catalog";
import { Seg } from "@/widgets/kit";

export function BoardSection() {
  const [role, setRole] = useState<Role>("researcher");
  const [scenarioId, setScenarioId] = useState("active");
  const scenarios = SCENARIOS[role];
  const scenario = scenarios.find((s) => s.id === scenarioId) ?? scenarios[0];
  const [layout, setLayout] = useState<"sidebar" | "rail">("sidebar");

  return (
    <section>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h2 className="text-xl font-semibold tracking-tight text-ink">The board, assembled</h2>
          <p className="mt-1 text-sm leading-relaxed text-ink-2">
            The proposed shell with real widgets. Switch workspace in the sidebar's top menu. The scenario switch is for this preview only: it shows how auto-arrange reorders the board and which widgets start empty.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex items-center gap-2">
            <span className="text-xs text-ink-3">Layout</span>
            <Seg
              value={layout}
              onChange={setLayout}
              options={[
                { value: "sidebar", label: "A · Sidebar" },
                { value: "rail", label: "B · Icon rail" },
              ]}
            />
          </span>
          <span className="flex items-center gap-2">
            <span className="text-xs text-ink-3">Scenario</span>
            <Seg value={scenario.id} onChange={setScenarioId} options={scenarios.map((s) => ({ value: s.id, label: s.label }))} />
          </span>
        </div>
      </div>
      <LayoutNote layout={layout} />
      <Board
        key={`${role}-${scenario.id}-${layout}`}
        layout={layout}
        role={role}
        scenario={scenario}
        onRole={(r) => {
          setRole(r);
          setScenarioId(SCENARIOS[r][Math.min(1, SCENARIOS[r].length - 1)].id);
        }}
      />
    </section>
  );
}

function Board({ layout, role, scenario, onRole }: { layout: "sidebar" | "rail"; role: Role; scenario: Scenario; onRole: (r: Role) => void }) {
  const [nav, setNav] = useState(role === "researcher" ? "home" : "overview");
  const workspace = WORKSPACES.find((w) => w.id === role)!;
  const inner = <BoardPage role={role} scenario={scenario} eyebrow={workspace.name} title={role === "organizer" ? "ICDS 2027 · Overview" : "Home"} />;
  return (
    <div className="relative h-[920px] overflow-hidden rounded-2xl border border-line bg-paper shadow-float">
      {layout === "rail" ? (
        <IconRailShell sections={NAV[role]} footer={FOOTER} workspaces={RAIL_WORKSPACES} workspace={role} onWorkspaceChange={(id) => onRole(id as Role)} value={nav} onValueChange={setNav} user={{ name: "Shyam R", initials: "SR" }}>
          {inner}
        </IconRailShell>
      ) : (
        <AppShell role={role} nav={nav} onNav={setNav} onRole={onRole}>
          {inner}
        </AppShell>
      )}
    </div>
  );
}

const RAIL_WORKSPACES = [
  { id: "researcher", name: "Research", detail: "Personal", initials: "R", tone: "bg-brand-wash text-brand-ink" },
  { id: "reviewer", name: "Review", detail: "3 assigned", initials: "Rv", tone: "bg-ok-wash text-ok" },
  { id: "organizer", name: "ICDS 2027", detail: "Organizer", initials: "IC", tone: "bg-sunken text-ink" },
];

function LayoutNote({ layout }: { layout: "sidebar" | "rail" }) {
  const rows =
    layout === "rail"
      ? [
          ["What it is", "A 60 px column of icons. Workspaces sit at the top as tiles; each category is one icon. Click a category and its pages open in a slim list beside the rail; pick a page and the list folds away."],
          ["Good at", "Width. The board gets about 200 px more than layout A. Switching workspace is one click, not a menu. Suits organizers who run several editions."],
          ["Costs", "Icons need learning; labels show on hover only. Two clicks to reach a page inside a category, unless you pin the list."],
          ["Seen in", "Discord, Slack, Linear's settings, the Dodo dashboard you shared."],
        ]
      : [
          ["What it is", "A 248 px sidebar with labels. Categories are collapsible groups. The workspace switcher is a menu at the top."],
          ["Good at", "Everything is readable at a glance; one click to any page. Easier for first-time and occasional users."],
          ["Costs", "Takes width from the board. It collapses to icons on demand, which is close to layout B without the workspace tiles."],
          ["Seen in", "Notion, Vercel, the current ScholarVault."],
        ];
  return (
    <dl className="mb-4 grid gap-x-6 gap-y-2 rounded-xl border border-line bg-surface p-4 text-[13px] sm:grid-cols-2 xl:grid-cols-4">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt className="text-[11px] font-medium text-ink-3">{k}</dt>
          <dd className="mt-0.5 leading-relaxed text-ink-2">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
