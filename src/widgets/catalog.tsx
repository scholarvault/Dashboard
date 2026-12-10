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
import * as M from "./organizer-more";
import * as P from "./organizer-portfolio";
import { ConnectorsWidgetFor } from "./connectors";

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
};

export const CATALOG: Record<Role, CatalogEntry[]> = {
  researcher: [
    { id: "ai", name: "Academic Intelligence", C: H.AiHeroWidget, span: 3, from: ["Hairline PromptComposer", "Hairline ModeSwitcher"], origin: "prototype" },
    { id: "numbers", name: "Your research in numbers", C: S.ResearchNumbersWidget, span: 3, from: ["coss Dialog (share)", "coss Checkbox", "Hairline LiveQR", "kit Meter"], origin: "live app" },
    { id: "showcase", name: "Showcase", C: S.ShowcaseWidget, span: 2, from: ["coss Dialog (share)", "coss SegmentedControl"], origin: "new" },
    { id: "connectors", name: "Connectors", C: ResearcherConnectors, span: 1, from: ["kit Row"], origin: "new" },
    { id: "setup", name: "Get set up", C: H.SetupWidget, span: 1, from: ["Hairline OnboardingChecklist"], origin: "prototype" },
    { id: "next", name: "Next actions", C: H.NextActionsWidget, span: 1, from: ["coss Button"], origin: "live app" },
    { id: "agenda", name: "Coming up", C: R.DeadlinesWidget, span: 1, from: ["kit VerdictPill"], origin: "prototype" },
    { id: "impact", name: "Impact", C: H.ImpactWidget, span: 2, from: ["Hairline TrendChart", "coss SegmentedControl"], origin: "prototype" },
    { id: "agents", name: "Agents at work", C: H.AgentsWidget, span: 1, from: ["kit Meter"], origin: "prototype" },
    { id: "venue", name: "Conference check", C: R.VenueCheckWidget, span: 1, from: ["coss Input", "coss Button"], origin: "prototype" },
    { id: "ready", name: "Submission readiness", C: R.ReadinessWidget, span: 1, from: ["kit Ring"], origin: "new" },
    { id: "pipeline", name: "Submission pipeline", C: H.PipelineWidget, span: 2, from: ["kit SplitBar"], origin: "prototype" },
    { id: "cites", name: "Citation health", C: R.CitationHealthWidget, span: 1, from: ["kit SplitBar"], origin: "new" },
    { id: "integrity-check", name: "Integrity check", C: R.IntegrityWidget, span: 1, from: ["kit Ring"], origin: "live app" },
    { id: "studio", name: "Manuscript Studio", C: R.ManuscriptWidget, span: 1, from: ["coss Button"], origin: "new" },
    { id: "tools", name: "Research tools", C: H.ToolsWidget, span: 1, from: ["kit tiles"], origin: "prototype" },
    { id: "journals", name: "Journal matches", C: H.JournalMatchesWidget, span: 2, from: ["kit Meter", "kit VerdictPill"], origin: "prototype" },
    { id: "feed", name: "Research journal", C: H.FeedWidget, span: 1, from: ["kit Tag"], origin: "prototype" },
    { id: "record", name: "Your research record", C: H.RecordWidget, span: 1, from: ["coss Button"], origin: "prototype" },
    { id: "citers", name: "Who cites you", C: H.CitesYouWidget, span: 1, from: ["coss SegmentedControl"], origin: "prototype" },
    { id: "certs", name: "Certificates", C: H.CertificatesWidget, span: 1, from: ["Hairline LiveQR"], origin: "prototype" },
    { id: "vault", name: "Research Vault", C: H.VaultWidget, span: 1, from: ["Hairline UsageMeter"], origin: "prototype" },
    { id: "stage", name: "Virtual Stage", C: H.StageWidget, span: 1, from: ["coss Avatar"], origin: "prototype" },
    { id: "calls", name: "Calls for papers", C: H.CallsWidget, span: 1, from: ["kit VerdictPill"], origin: "live app" },
    { id: "drafts", name: "Draft shelf", C: H.DraftShelfWidget, span: 1, from: ["kit Ring"], origin: "live app" },
    { id: "read", name: "Read next", C: R.ReadingQueueWidget, span: 1, from: ["kit Row"], origin: "new" },
    { id: "pbas", name: "UGC CAS portfolio", C: R.PbasWidget, span: 1, from: ["kit Meter"], origin: "live app" },
    { id: "pulse", name: "Topic pulse", C: R.TopicPulseWidget, span: 1, from: ["Hairline Sparkline"], origin: "new" },
    { id: "activity", name: "Research activity", C: R.ActivityWidget, span: 2, from: ["Hairline ActivityHeatmap"], origin: "new" },
  ],
  organizer: [
    { id: "conferences", name: "Your conferences", C: P.ConferencesWidget, span: 3, from: ["kit Seg", "kit Meter", "coss Button"], origin: "new", level: "all" },
    { id: "needs-all", name: "Needs you, every conference", C: P.NeedsAcrossWidget, span: 1, from: ["kit Row"], origin: "new", level: "all" },
    { id: "next-dates", name: "Next 30 days", C: P.NextDatesWidget, span: 2, from: ["kit"], origin: "new", level: "all" },
    { id: "totals", name: "Totals", C: P.TotalsWidget, span: 2, from: ["kit SplitBar", "Hairline NumberRoll", "kit Seg"], origin: "new", level: "all" },
    { id: "needs", name: "Needs you today", C: P.NeedsTodayWidget, span: 1, from: ["Hairline NumberRoll"], origin: "new", level: "one" },
    { id: "org-setup", name: "Set up", C: P.OrganizerSetupWidget, span: 2, from: ["Hairline OnboardingChecklist"], origin: "new", level: "one" },
    { id: "overview", name: "Edition overview", C: O.EditionOverviewWidget, span: 3, from: ["Hairline StatsBand"], origin: "live app", level: "one" },
    { id: "queue", name: "Decision queue", C: O.ScreeningQueueWidget, span: 2, from: ["Hairline Steps", "Hairline HoldToConfirm"], origin: "live app", level: "one" },
    { id: "dupes", name: "Possible duplicates", C: O.DuplicatesWidget, span: 1, from: ["kit Tag"], origin: "new", level: "one" },
    { id: "funnel", name: "Submissions", C: O.SubmissionFunnelWidget, span: 2, from: ["Hairline StageBars"], origin: "new", level: "one" },
    { id: "regs", name: "Registrations", C: O.RegistrationsWidget, span: 1, from: ["Hairline Sparkline"], origin: "live app", level: "one" },
    { id: "dropoffs", name: "Checkout drop-offs", C: O.DropoffsWidget, span: 1, from: ["kit Row"], origin: "live app", level: "one" },
    { id: "requests", name: "Requests", C: O.RequestsWidget, span: 1, from: ["kit Row"], origin: "live app", level: "one" },
    { id: "credentials", name: "Credentials", C: O.CredentialsWidget, span: 1, from: ["Hairline HoldToConfirm"], origin: "live app", level: "one" },
    { id: "load", name: "Reviewer load", C: O.ReviewerLoadWidget, span: 1, from: ["kit Meter"], origin: "new", level: "one" },
    { id: "flags", name: "Integrity flags", C: O.IntegrityFlagsWidget, span: 1, from: ["kit Row"], origin: "new", level: "one" },
    { id: "audience", name: "Audience", C: O.AudienceWidget, span: 1, from: ["kit Meter"], origin: "live app", level: "all" },
    { id: "trust", name: "Trust score", C: O.TrustScoreWidget, span: 1, from: ["kit Ring"], origin: "live app", level: "all" },
    { id: "outbox", name: "Email outbox", C: O.OutboxWidget, span: 1, from: ["coss SegmentedControl"], origin: "live app", level: "one" },
    { id: "timeline", name: "Edition timeline", C: O.EditionTimelineWidget, span: 2, from: ["kit"], origin: "new", level: "one" },
    { id: "wires", name: "Payments to approve", C: M.WiresWidget, span: 1, from: ["Hairline HoldToConfirm"], origin: "live app", level: "one" },
    { id: "grants", name: "Travel grants and waivers", C: M.GrantsWidget, span: 1, from: ["kit Ring", "kit SplitBar"], origin: "live app", level: "one" },
    { id: "letters", name: "Acceptance letters", C: M.LettersWidget, span: 1, from: ["kit Meter"], origin: "live app", level: "one" },
    { id: "speakers", name: "Speakers and committee", C: M.SpeakersWidget, span: 1, from: ["kit Row"], origin: "live app", level: "one" },
    { id: "invites", name: "Reviewer invitations", C: M.ReviewerInvitesWidget, span: 1, from: ["kit SplitBar"], origin: "live app", level: "one" },
    { id: "messages", name: "Messages", C: M.MessagesWidget, span: 1, from: ["coss SegmentedControl"], origin: "live app", level: "one" },
    { id: "series", name: "Conference series", C: M.SeriesWidget, span: 2, from: ["kit Meter"], origin: "live app", level: "all" },
    { id: "stage", name: "Virtual Stage (conference day)", C: M.StageDayWidget, span: 1, from: ["coss Button"], origin: "live app", level: "one" },
    { id: "connections", name: "Connections", C: OrganizerConnections, span: 1, from: ["kit Row"], origin: "live app", level: "all" },
    { id: "programme", name: "Programme builder", C: O.ProgrammeWidget, span: 3, from: ["Hairline KanbanBoard"], origin: "new", level: "one" },
  ],
  reviewer: [
    { id: "stats", name: "Your reviewing", C: V.ReviewStatsWidget, span: 3, from: ["Hairline StatsBand"], origin: "live app" },
    { id: "assigned", name: "Assigned to you", C: V.AssignmentsWidget, span: 2, from: ["coss SegmentedControl", "kit Meter"], origin: "live app" },
    { id: "due", name: "This month", C: V.ReviewerDueWidget, span: 1, from: ["kit"], origin: "new" },
    { id: "rubric", name: "Review", C: V.RubricWidget, span: 2, from: ["Hairline HoldToConfirm", "coss Textarea"], origin: "live app" },
    { id: "coi", name: "Conflict of interest", C: V.ConflictWidget, span: 1, from: ["coss Button"], origin: "live app" },
    { id: "integrity", name: "Before you read", C: V.PaperIntegrityWidget, span: 1, from: ["kit Ring"], origin: "new" },
    { id: "invites", name: "Invitations", C: V.InvitationsWidget, span: 1, from: ["coss Button"], origin: "new" },
    { id: "record", name: "Reviewer record", C: V.ReviewerRecordWidget, span: 1, from: ["kit Ring"], origin: "new" },
    { id: "recognition", name: "Recognition", C: S.ReviewerRecognitionWidget, span: 2, from: ["coss Dialog (share)", "coss Switch", "kit Ring"], origin: "new" },
    { id: "availability", name: "Availability", C: S.AvailabilityWidget, span: 1, from: ["coss Switch", "coss SegmentedControl"], origin: "new" },
    { id: "expertise", name: "Expertise", C: S.ExpertiseWidget, span: 1, from: ["coss Input"], origin: "new" },
    { id: "feedback", name: "Feedback from chairs", C: S.ChairFeedbackWidget, span: 1, from: ["kit"], origin: "new" },
    { id: "connectors", name: "Connectors", C: ReviewerConnectors, span: 1, from: ["kit Row"], origin: "new" },
    { id: "anchors", name: "Rubric anchors", C: V.GuidelinesWidget, span: 1, from: ["kit"], origin: "live app" },
  ],
};
