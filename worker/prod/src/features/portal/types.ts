// Ported from the production app (ScholarVault Web App v2) on 12 Dec 2026. Keep in step with it.
// @ts-nocheck
export type PortalRole =
  | "researcher"
  | "reviewer"
  | "organizer"
  | "platform_admin";
export type WorkspaceMode = "live" | "demo";

export interface PortalAccess {
  roles: PortalRole[];
  defaultPortal: PortalRole;
  availablePortals: PortalRole[];
  demoAllowed: boolean;
}

export type ConferenceLifecycleStatus =
  | "draft"
  | "submitted"
  | "screening"
  | "under_review"
  | "revision_required"
  | "accepted"
  | "rejected"
  | "registered"
  | "attended"
  | "credential_issued";

export interface ConferenceSeriesSummary {
  id: string;
  name: string;
  acronym: string;
  slug: string;
  editionCount: number;
}

export interface ConferenceEditionSummary {
  id: string;
  seriesId: string;
  name: string;
  acronym: string;
  slug: string;
  subtitle: string;
  startsAt: string;
  endsAt: string;
  mode: "virtual" | "hybrid" | "physical";
  location: string;
  organizer: string;
  trustScore: number;
  tier: "platinum" | "gold" | "silver" | "verified";
  status: "upcoming" | "active" | "completed" | "saved";
  paperDeadline: string;
  topics: string[];
  websiteUrl?: string;
  createdAt?: string;
}

export interface SubmissionTimelineStep {
  key: ConferenceLifecycleStatus;
  label: string;
  date?: string;
  state: "complete" | "current" | "upcoming";
}

export interface SubmissionSummary {
  id: string;
  isGuestSubmission?: boolean;
  guestAbstract?: string;
  abstract?: string;
  editionId: string;
  paperId: string;
  title: string;
  presentationType: string;
  track: string;
  status: ConferenceLifecycleStatus;
  updatedAt: string;
  revisionDueAt?: string;
  reviewerCount: number;
  commentCount: number;
  timeline: SubmissionTimelineStep[];
  doi?: string;
  venueName?: string;
  venueType?: "conference" | "journal" | "preprint" | "book_chapter" | string;
  authors?: string[];
  openAccessPdfUrl?: string;
  isOa?: boolean;
}

export interface RegistrationSummary {
  id: string;
  editionId: string;
  registrationId: string;
  category: string;
  participation: string;
  amount: number;
  currency: string;
  status: "paid" | "payment_pending" | "verification_pending" | "cancelled";
  dueAt?: string;
  paidAt?: string;
}

export interface CredentialSummary {
  id: string;
  editionId: string;
  credentialId: string;
  category: "presentation" | "participation" | "reviewer" | "award";
  title: string;
  role: string;
  issuedAt: string;
  verified: boolean;
  /** True when this credential replaced an earlier one after a correction. */
  corrected?: boolean;
  accent: "blue" | "purple" | "green" | "gold";
}

export interface ReviewAssignmentSummary {
  id: string;
  editionId: string;
  paperId: string;
  title: string;
  authors: string;
  track: string;
  deadline: string;
  status: "assigned" | "in_progress" | "completed" | "overdue";
  score?: number;
}

export interface AlertSummary {
  id: string;
  category: "submission" | "conference" | "review" | "payment" | "system";
  title: string;
  description: string;
  createdAt: string;
  unread: boolean;
  important: boolean;
  href: string;
}

export interface VaultFolderSummary {
  id: string;
  name: string;
  documentCount: number;
  color: "purple" | "blue" | "gold" | "green" | "rose";
  favorite: boolean;
}

export interface VaultDocumentSummary {
  id: string;
  folderId: string;
  name: string;
  author: string;
  type: "pdf" | "docx" | "pptx" | "xlsx" | "publication";
  publication?: import("@/lib/academicBibtex").ParsedPublication;
  showInTracker?: boolean;
  category: string;
  addedAt: string;
  sizeLabel: string;
  favorite: boolean;
}

export interface VaultSCVSAssessmentSummary {
  id: string;
  auditId: string;
  reportId?: string;
  title: string;
  canonicalUrl: string;
  canonicalDomain: string;
  auditedAt: string;
  evidenceScore: number;
  coverage: number;
  assessmentTier: string;
  assessmentStatus: "automated" | "expert_verified";
}

export interface VaultSummary {
  totalDocuments: number;
  folderCount: number;
  favoriteCount: number;
  downloads: number;
  views: number;
  usedBytes: number;
  quotaBytes: number;
  folders: VaultFolderSummary[];
  documents: VaultDocumentSummary[];
  scvsAssessments: VaultSCVSAssessmentSummary[];
}

export interface OrganizationSummary {
  id: string;
  name: string;
  shortName: string;
  verified: boolean;
  trustScore: number;
  sinceYear: number;
  countryCount: number;
  memberCount: number;
}

export interface ResearcherPortalData {
  mode: WorkspaceMode;
  series: ConferenceSeriesSummary[];
  editions: ConferenceEditionSummary[];
  submissions: SubmissionSummary[];
  registrations: RegistrationSummary[];
  credentials: CredentialSummary[];
  alerts: AlertSummary[];
  vault: VaultSummary;
}

export interface ReviewerPortalData {
  mode: WorkspaceMode;
  editions: ConferenceEditionSummary[];
  assignments: ReviewAssignmentSummary[];
}

export interface OrganizerEditionMetrics {
  editionId: string;
  registrations: number;
  paidRegistrations: number;
  pendingRegistrations: number;
  papers: number;
  countries: number;
  speakers: number;
  goalPercent: number;
  daysLeft?: number;
  revenue: number;
  currency: string;
  rating?: number;
  registrationLeads?: number;
  droppedRegistrations?: number;
  abstractLeads?: number;
  droppedAbstracts?: number;
}

export interface OrganizerFunnelLead {
  attemptId: string;
  editionId: string;
  editionSlug: string;
  flowType: "registration" | "abstract";
  fullName: string;
  email: string;
  status: "started" | "dropped" | "failed" | "completed";
  lastEvent: string;
  lastActivityAt: string;
}

export interface OrganizerRecentSubmission {
  id: string;
  editionId: string;
  editionSlug: string;
  submissionNumber: string;
  title: string;
  authorName: string;
  authorEmail: string;
  status: string;
  submittedAt: string;
}

export interface OrganizerRecentRegistration {
  id: string;
  editionId: string;
  editionSlug: string;
  registrationNumber: string;
  attendeeName: string;
  email: string;
  paymentStatus: string;
  registrationStatus: string;
  amount: number;
  currency: string;
  createdAt: string;
}

export interface OrganizerPortalAnalytics {
  ga4Connected: boolean;
  ga4MeasurementId?: string;
  clarityConnected?: boolean;
  clarityProjectId?: string;
  status?: "active" | "not_connected";
}

export interface OrganizerPortalData {
  mode: WorkspaceMode;
  organization: OrganizationSummary;
  series: ConferenceSeriesSummary[];
  editions: ConferenceEditionSummary[];
  metrics: OrganizerEditionMetrics[];
  recentSubmissions: OrganizerRecentSubmission[];
  recentRegistrations: OrganizerRecentRegistration[];
  recentFunnelLeads?: OrganizerFunnelLead[];
  alerts: AlertSummary[];
  analytics?: OrganizerPortalAnalytics;
}

