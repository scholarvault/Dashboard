/**
 * How the board arranges itself for each moment of a workspace. The preview
 * lets you switch these; the app will pick one from the person's data.
 */
import type { LiveActivityData } from "@/components/hairline/live-activity";
import type { Role } from "@/widgets/catalog";
import type { WidgetState } from "@/widgets/kit";

export type Scenario = { id: string; label: string; order: string[]; states?: Record<string, WidgetState>; why: string; whyLong: string; banner?: { tone: "error" | "warning" | "info"; title: string; body: string; action: string }; agent?: LiveActivityData | null };

export const SCENARIOS: Record<Role, Scenario[]> = {
  researcher: [
    {
      id: "new",
      label: "New account",
      order: ["ai", "stories", "agenda", "agents", "pulse", "read", "numbers", "setup", "connectors", "venue", "calls", "tools", "pipeline", "showcase", "vault", "record"],
      states: { ai: "empty", numbers: "empty", venue: "empty", pipeline: "empty", showcase: "empty", vault: "empty", record: "empty" },
      why: "Arranged for a new account",
      whyLong: "Setup and the hero come first. Widgets that need your data sit in their Empty state, each offering one next step. Calls for papers are public, so they show from day one.",
      agent: null,
    },
    {
      id: "active",
      label: "Active researcher",
      order: ["ai", "next", "stories", "ready", "agenda", "numbers", "pipeline", "cites", "agents", "showcase", "impact", "journals", "feed", "integrity-check", "studio", "read", "drafts", "pbas", "citers", "connectors", "pulse", "activity"],
      why: "Arranged by what is due",
      whyLong: "Two items block your Edge caching paper, so Next actions and Readiness lead. Then deadlines in date order, then what changed since your last visit. Impact and activity sit lower: they change slowly.",
      banner: { tone: "error", title: "A reference in Chapter 2 was retracted", body: "Ref [17] was retracted in 2024. Replace it before you submit to ICDS 2027.", action: "Open citation audit" },
      agent: { id: "lit", label: "Literature review · 34%", status: "running", progress: 0.34, title: "Literature review", detail: "Screening 41 of 120 abstracts on edge caching", steps: [{ label: "Search OpenAlex", done: true }, { label: "De-duplicate", done: true }, { label: "Screen abstracts" }, { label: "Synthesise" }] },
    },
    {
      id: "week",
      label: "Conference week",
      order: ["ai", "stage", "agenda", "stories", "agents", "certs", "next", "record", "feed", "tools"],
      states: { ai: "working" },
      why: "Arranged for conference week",
      whyLong: "You present at ICDS 2027 on Thursday. The stage, your schedule and certificates move up; writing tools move down until the event ends.",
      banner: { tone: "info", title: "Your talk is on Thursday, 11:40 IST", body: "A rehearsal room opens 30 minutes before. Slides upload closes Wednesday night.", action: "Upload slides" },
      agent: { id: "slides", label: "Checking your slides", status: "running", progress: 0.7 },
    },
  ],
  // A conference's Home, one arrangement per phase (phaseScenario below). Organizers get no AI agents: Ctrl+K answers.
  organizer: [
    {
      id: "draft",
      label: "Draft",
      order: ["org-setup", "needs", "overview", "timeline"],
      why: "Arranged for setting up",
      whyLong: "Nothing is public yet. The setup list leads, in any order; numbers start once the call opens.",
      agent: null,
    },
    {
      id: "call",
      label: "Call open",
      order: ["needs", "overview", "funnel", "dupes", "flags", "messages", "speakers", "invites", "timeline", "outbox"],
      why: "Arranged for the call",
      whyLong: "Submissions are coming in. What needs you leads, then the funnel, duplicates and integrity flags.",
      agent: null,
    },
    {
      id: "review",
      label: "Review season",
      order: ["needs", "overview", "queue", "load", "invites", "flags", "dupes", "letters", "grants", "wires", "timeline", "funnel", "outbox"],
      why: "Arranged for review season",
      whyLong: "12 decisions are due in 15 days. What needs you leads, then the decision queue and reviewer load; the timeline shows how much room is left.",
      banner: { tone: "warning", title: "4 submissions from one author with the same abstract", body: "Merge them before screening so they are not reviewed four times.", action: "Review duplicates" },
      agent: null,
    },
    {
      id: "week",
      label: "Conference week",
      order: ["needs", "overview", "stage", "wires", "programme", "credentials", "regs", "dropoffs", "requests", "letters", "messages", "outbox"],
      states: { credentials: "locked" },
      why: "Arranged for conference week",
      whyLong: "The stage is live, so it leads, with wires still to approve. Certificates stay locked until the event ends, then move to the top.",
      agent: null,
    },
    {
      id: "completed",
      label: "Completed",
      order: ["overview", "credentials", "needs", "regs", "wires", "letters", "outbox", "timeline"],
      why: "Arranged for after the event",
      whyLong: "The final numbers lead. Certificates and corrections come next: requests keep arriving for months. Payouts and refunds stay open; reviews and decisions are closed.",
      agent: null,
    },
  ],
  reviewer: [
    {
      id: "new",
      label: "New reviewer",
      order: ["stats", "invites", "expertise", "availability", "anchors", "assigned", "recognition", "connectors"],
      states: { stats: "empty", assigned: "empty", recognition: "empty" },
      why: "Arranged for your first review",
      whyLong: "Invitations and the rubric anchors come first. Nothing is assigned yet, so those widgets say what will appear and when.",
      agent: null,
    },
    {
      id: "reviewing",
      label: "Reviewing",
      order: ["stats", "assigned", "coi", "integrity", "rubric", "due", "anchors"],
      why: "Arranged by due date",
      whyLong: "#214 is due in 2 days. Its integrity summary and rubric sit next to the list; #240 needs a conflict declaration before it opens.",
      agent: null,
    },
    {
      id: "done",
      label: "All done",
      order: ["stats", "recognition", "feedback", "due", "invites", "availability", "assigned"],
      states: { due: "empty", invites: "empty" },
      why: "Arranged after your reviews",
      whyLong: "Everything is submitted. Your reviewer record and certificate lead; new invitations will push to the top when they arrive.",
      agent: null,
    },
  ],
};

/**
 * A returning researcher on real data (Demo data off): what they have leads, then what they can do next. No banner and
 * no agent, because both would be invented; widgets without data say how they fill.
 */
export const RESEARCHER_RETURNING: Scenario = {
  id: "returning",
  label: "Returning",
  // The same widgets, in the same order, as the designed board (SCENARIOS.researcher "active"), on real records (1:1 rule, 13 Dec 2026).
  order: ["ai", "next", "stories", "ready", "agenda", "numbers", "pipeline", "cites", "agents", "showcase", "impact", "journals", "feed", "integrity-check", "studio", "read", "drafts", "pbas", "citers", "connectors", "pulse", "activity"],
  why: "Arranged from your account",
  whyLong: "What needs you leads: next actions, readiness and what is coming up. Then your papers, checks and impact. Widgets without a record yet say how they fill.",
  agent: null,
};

/** A reviewer with assignments on real data (Demo data off): the designed "Reviewing" board, without the sample's why line. */
export const REVIEWER_REVIEWING: Scenario = {
  id: "reviewing",
  label: "Reviewing",
  order: ["stats", "assigned", "coi", "integrity", "rubric", "due", "anchors"],
  why: "Arranged by due date",
  whyLong: "Your assignments lead, soonest due first. The rubric and conflict declaration sit beside the list.",
  agent: null,
};

/** Overview, every conference: the organizer's first page when they run more than one. */
export const ORGANIZER_OVERVIEW: Scenario = {
  id: "overview",
  label: "Every conference",
  order: ["conferences", "needs-all", "next-dates", "totals", "audience", "trust", "connections", "series"],
  why: "Arranged across conferences",
  whyLong: "Your conferences first, then what needs you in any of them and the next 30 days, so two deadlines in one week stand out. Totals split by conference sit below.",
  agent: null,
};

/** A conference's Home follows its phase. */
export function phaseScenario(phase: "draft" | "call" | "review" | "live" | "completed"): Scenario {
  const id = phase === "live" ? "week" : phase;
  return SCENARIOS.organizer.find((s) => s.id === id) ?? SCENARIOS.organizer[2];
}
