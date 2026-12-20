import { Pulse, Reading, Updates, JournalFinder } from "./discovery";
import { useDemo } from "@/app/demo";
import { RunningWidget } from "./running";
import { ResearchStories } from "./research-stories";
/**
 * Every widget, by role, with where its parts come from. The preview reads
 * this for the galleries, the board and the Add widget sheet. Every widget
 * also uses the shared frame: coss Menu and Button, Hairline Skeleton.
 */
import type { ComponentType } from "react";
import type { Span } from "./kit";
import * as O from "./organizer";
import * as R from "./researcher";
import * as H from "./researcher-home";
import * as V from "./reviewer";
import * as S from "./showcase";
import { ReviewerRateWidget } from "./reviewer-rate";
import * as M from "./organizer-more";
import * as P from "./organizer-portfolio";
import { ConnectorsWidgetFor } from "./connectors";

function JournalWidget(){
  const [demo]=useDemo();
  return demo ? <H.JournalMatchesWidget/> : <JournalFinder/>;
}

const ResearcherConnectors = ConnectorsWidgetFor("researcher");
const ReviewerConnectors = ConnectorsWidgetFor("reviewer");
const OrganizerConnections = ConnectorsWidgetFor("organizer");

export type Role = "researcher" | "organizer" | "reviewer";

export type CatalogEntry = {
  id: string;
  name: string;
  C: ComponentType;
  span: Span;
  /** Components used beyond the shared frame. */
  from: string[];
  /** Where the idea comes from. */
  origin: "prototype" | "live app" | "new";
  /** Organizer boards: "all" sits on Overview (every conference), "one" on a conference's Home. */
  level?: "all" | "one";
  /**
   * Reads real data and picks its own empty state, so it stays on with Demo data off (docs/10-real-data-map.md).
   * "edition": only when the open conference is a real edition; a local draft keeps it empty.
   */
  live?: true | "edition";
};

export const CATALOG: Record<Role, CatalogEntry[]> = {
  researcher: [
    { id: "stories", name: "Research Stories", C: ResearchStories, span: 2, from: ["Hairline", "Sheet"], origin: "new", live: true },
    { id: "ai", name: "Academic Intelligence", C: H.AiHeroWidget, span: 1, from: ["Briefing card (own; cycling hint after Aceternity placeholders-and-vanish input, Motion)"], origin: "prototype", live: true },
    { id: "numbers", name: "Your research in numbers", C: S.ResearchNumbersWidget, span: 3, from: ["coss Dialog (share)", "coss Checkbox", "Hairline LiveQR", "kit Meter"], origin: "live app", live: true },
    { id: "showcase", name: "Showcase", C: S.ShowcaseWidget, span: 2, from: ["coss Dialog (share)", "coss SegmentedControl"], origin: "new", live: true },
    { id: "connectors", name: "Connectors", C: ResearcherConnectors, span: 1, from: ["kit Row"], origin: "new", live: true },
    { id: "setup", name: "Get set up", C: H.SetupWidget, span: 1, from: ["Hairline OnboardingChecklist"], origin: "prototype", live: true },
    { id: "next", name: "Next actions", C: H.NextActionsWidget, span: 1, from: ["coss Button"], origin: "live app", live: true },
    { id: "agenda", name: "Coming up", C: R.DeadlinesWidget, span: 1, from: ["kit VerdictPill"], origin: "prototype", live: true },
    { id: "impact", name: "Impact", C: H.ImpactWidget, span: 2, from: ["Hairline TrendChart", "coss SegmentedControl"], origin: "prototype", live: true },
    { id: "agents", name: "Running for you", C: RunningWidget, span: 1, from: ["kit Meter"], origin: "prototype", live: true },
    { id: "venue", name: "Conference check", C: R.VenueCheckWidget, span: 1, from: ["coss Input", "coss Button"], origin: "prototype", live: true },
    { id: "ready", name: "Submission readiness", C: R.ReadinessWidget, span: 1, from: ["kit Ring"], origin: "new", live: true },
    { id: "pipeline", name: "Submission pipeline", C: H.PipelineWidget, span: 2, from: ["kit SplitBar"], origin: "prototype", live: true },
    { id: "cites", name: "Citation health", C: R.CitationHealthWidget, span: 1, from: ["kit SplitBar"], origin: "new", live: true },
    { id: "integrity-check", name: "Integrity check", C: R.IntegrityWidget, span: 1, from: ["kit Ring"], origin: "live app", live: true },
    { id: "studio", name: "Manuscript Studio", C: R.ManuscriptWidget, span: 1, from: ["coss Button"], origin: "new", live: true },
    { id: "tools", name: "Research tools", C: H.ToolsWidget, span: 1, from: ["kit tiles"], origin: "prototype", live: true },
    { id: "journals", name: "Journal matches", C: JournalWidget, span: 2, from: ["kit Meter", "kit VerdictPill"], origin: "prototype", live: true },
    { id: "feed", name: "Research updates", C: Updates, span: 1, from: ["kit Tag"], origin: "prototype", live: true },
    { id: "record", name: "Your research record", C: H.RecordWidget, span: 1, from: ["coss Button"], origin: "prototype", live: true },
    // The same reviewing numbers as the reviewer workspace, so a researcher who reviews sees them here too.
    { id: "reviewing", name: "Your reviewing", C: V.ReviewStatsWidget, span: 3, from: ["Hairline StatsBand"], origin: "new", live: true },
    { id: "citers", name: "Who cites you", C: H.CitesYouWidget, span: 1, from: ["coss SegmentedControl"], origin: "prototype" },
    { id: "certs", name: "Certificates", C: H.CertificatesWidget, span: 1, from: ["Hairline LiveQR"], origin: "prototype", live: true },
    { id: "vault", name: "Research Vault", C: H.VaultWidget, span: 1, from: ["Hairline UsageMeter"], origin: "prototype", live: true },
    { id: "stage", name: "Virtual Stage", C: H.StageWidget, span: 1, from: ["coss Avatar"], origin: "prototype" },
    { id: "calls", name: "Calls for papers", C: H.CallsWidget, span: 1, from: ["kit VerdictPill"], origin: "live app", live: true },
    { id: "drafts", name: "Draft shelf", C: H.DraftShelfWidget, span: 1, from: ["kit Ring"], origin: "live app", live: true },
    { id: "read", name: "Read next", C: Reading, span: 1, from: ["kit Row"], origin: "new", live: true },
    { id: "pbas", name: "UGC CAS portfolio", C: R.PbasWidget, span: 1, from: ["kit Meter"], origin: "live app", live: true },
    { id: "pulse", name: "Topic pulse", C: Pulse, span: 1, from: ["Hairline Sparkline"], origin: "new", live: true },
    { id: "activity", name: "Research activity", C: R.ActivityWidget, span: 2, from: ["Hairline ActivityHeatmap"], origin: "new", live: true },
  ],
  organizer: [
    { id: "conferences", name: "Your conferences", C: P.ConferencesWidget, span: 3, from: ["kit Seg", "kit Meter", "coss Button"], origin: "new", level: "all", live: true },
    { id: "needs-all", name: "Needs you, every conference", C: P.NeedsAcrossWidget, span: 1, from: ["kit Row"], origin: "new", level: "all", live: true },
    { id: "next-dates", name: "Next 30 days", C: P.NextDatesWidget, span: 2, from: ["kit"], origin: "new", level: "all", live: true },
    { id: "totals", name: "Totals", C: P.TotalsWidget, span: 2, from: ["kit SplitBar", "Hairline NumberRoll", "kit Seg"], origin: "new", level: "all", live: true },
    { id: "needs", name: "Needs you today", C: P.NeedsTodayWidget, span: 1, from: ["Hairline NumberRoll"], origin: "new", level: "one", live: true },
    { id: "org-setup", name: "Set up", C: P.OrganizerSetupWidget, span: 2, from: ["Hairline OnboardingChecklist"], origin: "new", level: "one", live: true },
    { id: "overview", name: "Edition overview", C: O.EditionOverviewWidget, span: 3, from: ["Hairline StatsBand"], origin: "live app", level: "one", live: true },
    { id: "queue", name: "Decision queue", C: O.ScreeningQueueWidget, span: 2, from: ["Hairline Steps", "Hairline HoldToConfirm"], origin: "live app", level: "one", live: "edition" },
    { id: "dupes", name: "Possible duplicates", C: O.DuplicatesWidget, span: 1, from: ["kit Tag"], origin: "new", level: "one", live: "edition" },
    { id: "funnel", name: "Submissions", C: O.SubmissionFunnelWidget, span: 2, from: ["Hairline StageBars"], origin: "new", level: "one", live: "edition" },
    { id: "regs", name: "Registrations", C: O.RegistrationsWidget, span: 1, from: ["Hairline Sparkline"], origin: "live app", level: "one", live: "edition" },
    { id: "dropoffs", name: "Checkout drop-offs", C: O.DropoffsWidget, span: 1, from: ["kit Row"], origin: "live app", level: "one", live: "edition" },
    { id: "requests", name: "Requests", C: O.RequestsWidget, span: 1, from: ["kit Row"], origin: "live app", level: "one", live: "edition" },
    { id: "credentials", name: "Credentials", C: O.CredentialsWidget, span: 1, from: ["Hairline HoldToConfirm"], origin: "live app", level: "one", live: "edition" },
    { id: "load", name: "Reviewer load", C: O.ReviewerLoadWidget, span: 1, from: ["kit Meter"], origin: "new", level: "one", live: "edition" },
    { id: "flags", name: "Integrity flags", C: O.IntegrityFlagsWidget, span: 1, from: ["kit Row"], origin: "new", level: "one" },
    { id: "audience", name: "Audience", C: O.AudienceWidget, span: 1, from: ["kit Meter"], origin: "live app", level: "all" },
    { id: "trust", name: "Trust score", C: O.TrustScoreWidget, span: 1, from: ["kit Ring"], origin: "live app", level: "all" },
    { id: "outbox", name: "Email outbox", C: O.OutboxWidget, span: 1, from: ["coss SegmentedControl"], origin: "live app", level: "one", live: "edition" },
    { id: "timeline", name: "Edition timeline", C: O.EditionTimelineWidget, span: 2, from: ["kit"], origin: "new", level: "one", live: "edition" },
    { id: "wires", name: "Payments to approve", C: M.WiresWidget, span: 1, from: ["Hairline HoldToConfirm"], origin: "live app", level: "one", live: "edition" },
    { id: "grants", name: "Travel grants and waivers", C: M.GrantsWidget, span: 1, from: ["kit Ring", "kit SplitBar"], origin: "live app", level: "one", live: "edition" },
    { id: "letters", name: "Acceptance letters", C: M.LettersWidget, span: 1, from: ["kit Meter"], origin: "live app", level: "one", live: "edition" },
    { id: "speakers", name: "Speakers and committee", C: M.SpeakersWidget, span: 1, from: ["kit Row"], origin: "live app", level: "one", live: "edition" },
    { id: "invites", name: "Reviewer invitations", C: M.ReviewerInvitesWidget, span: 1, from: ["kit SplitBar"], origin: "live app", level: "one", live: "edition" },
    { id: "messages", name: "Messages", C: M.MessagesWidget, span: 1, from: ["coss SegmentedControl"], origin: "live app", level: "one", live: "edition" },
    { id: "series", name: "Conference series", C: M.SeriesWidget, span: 2, from: ["kit Meter"], origin: "live app", level: "all", live: true },
    { id: "stage", name: "Virtual Stage (conference day)", C: M.StageDayWidget, span: 1, from: ["coss Button"], origin: "live app", level: "one", live: "edition" },
    { id: "connections", name: "Connections", C: OrganizerConnections, span: 1, from: ["kit Row"], origin: "live app", level: "all", live: true },
    { id: "programme", name: "Programme builder", C: O.ProgrammeWidget, span: 3, from: ["Hairline KanbanBoard"], origin: "new", level: "one", live: "edition" },
  ],
  reviewer: [
    { id: "stats", name: "Your reviewing", C: V.ReviewStatsWidget, span: 3, from: ["Hairline StatsBand"], origin: "live app", live: true },
    { id: "assigned", name: "Assigned to you", C: V.AssignmentsWidget, span: 2, from: ["coss SegmentedControl", "kit Meter"], origin: "live app", live: true },
    { id: "due", name: "This month", C: V.ReviewerDueWidget, span: 1, from: ["kit"], origin: "new", live: true },
    { id: "rubric", name: "Review", C: V.RubricWidget, span: 2, from: ["Hairline HoldToConfirm", "coss Textarea"], origin: "live app", live: true },
    { id: "coi", name: "Conflict of interest", C: V.ConflictWidget, span: 1, from: ["coss Button"], origin: "live app", live: true },
    { id: "integrity", name: "Before you read", C: V.PaperIntegrityWidget, span: 1, from: ["kit Ring"], origin: "new" },
    { id: "invites", name: "Invitations", C: V.InvitationsWidget, span: 1, from: ["coss Button"], origin: "new", live: true },
    { id: "record", name: "Reviewer record", C: V.ReviewerRecordWidget, span: 1, from: ["kit Ring"], origin: "new", live: true },
    { id: "recognition", name: "Recognition", C: V.ReviewerRecognition, span: 2, from: ["coss Dialog (share)", "coss Switch", "kit Ring"], origin: "new", live: true },
    { id: "rate", name: "Rate the conferences you reviewed for", C: ReviewerRateWidget, span: 2, from: ["Hairline StatusButton", "Hairline Textarea", "own meaning scales"], origin: "new", live: true },
    { id: "availability", name: "Availability", C: V.ReviewerAvailability, span: 1, from: ["coss Switch", "coss SegmentedControl"], origin: "new", live: true },
    { id: "expertise", name: "Expertise", C: V.ReviewerExpertise, span: 1, from: ["coss Input"], origin: "new", live: true },
    { id: "feedback", name: "Feedback from chairs", C: S.ChairFeedbackWidget, span: 1, from: ["kit"], origin: "new" },
    { id: "connectors", name: "Connectors", C: ReviewerConnectors, span: 1, from: ["kit Row"], origin: "new", live: true },
    { id: "anchors", name: "Rubric anchors", C: V.GuidelinesWidget, span: 1, from: ["kit"], origin: "live app", live: true },
  ],
};
