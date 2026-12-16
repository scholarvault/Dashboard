// Ported from production (src/lib/scvsChecks.ts), 16 Dec 2026.
import type { SCVSGroupId } from "./public";
export type { SCVSAssessmentTier, SCVSCategorySummary, SCVSCategorySummaryStatus, SCVSGroupId } from "./public";

export type SCVSCheckCategory = "security" | "credibility" | "integrity" | "community";

export type SCVSCheckDefinition = { id: number; name: string; category: SCVSCheckCategory; weight: number; groupId: SCVSGroupId };
export const SCVS_AUDIT_GROUPS = [
  { id: "digital_identity", title: "Digital Identity & Website Security", checkIds: [1, 2, 12, 13, 17] },
  { id: "academic_governance", title: "Academic Governance & Review", checkIds: [8, 10, 15, 21] },
  { id: "publication_integrity", title: "Publication & Indexing Integrity", checkIds: [4, 5, 6, 7, 11] },
  { id: "venue_registration", title: "Venue & Registration Transparency", checkIds: [9, 14] },
  { id: "operator_signals", title: "Reputation & Operator Signals", checkIds: [3, 16, 18, 19, 20] },
] as const satisfies readonly { id: SCVSGroupId; title: string; checkIds: readonly number[] }[];

/** Canonical public description and maximum weights for the active SCVS engine. */
export const SCVS_AUDIT_CHECKS = [
  { id: 1, name: "SSL Certificate", category: "security", weight: 4, groupId: "digital_identity" },
  { id: 2, name: "Domain Age & Legitimacy", category: "credibility", weight: 6, groupId: "digital_identity" },
  { id: 3, name: "High-Risk Blacklist", category: "integrity", weight: 10, groupId: "operator_signals" },
  { id: 4, name: "Scopus Indexing Transparency", category: "credibility", weight: 8, groupId: "publication_integrity" },
  { id: 5, name: "WoS Indexing Transparency", category: "credibility", weight: 7, groupId: "publication_integrity" },
  { id: 6, name: "DOAJ Listing", category: "credibility", weight: 5, groupId: "publication_integrity" },
  { id: 7, name: "Impact Factor Claims", category: "integrity", weight: 7, groupId: "publication_integrity" },
  { id: 8, name: "Committee Transparency", category: "credibility", weight: 8, groupId: "academic_governance" },
  { id: 9, name: "Physical Venue Transparency", category: "integrity", weight: 4, groupId: "venue_registration" },
  { id: 10, name: "Peer Review Process", category: "integrity", weight: 7, groupId: "academic_governance" },
  { id: 11, name: "Publication Honesty", category: "integrity", weight: 8, groupId: "publication_integrity" },
  { id: 12, name: "Contact Information", category: "integrity", weight: 4, groupId: "digital_identity" },
  { id: 13, name: "URL Structure", category: "credibility", weight: 3, groupId: "digital_identity" },
  { id: 14, name: "Registration Transparency", category: "integrity", weight: 10, groupId: "venue_registration" },
  { id: 15, name: "Conference History", category: "credibility", weight: 6, groupId: "academic_governance" },
  { id: 16, name: "Social & Academic Presence", category: "community", weight: 4, groupId: "operator_signals" },
  { id: 17, name: "Website Stability", category: "community", weight: 3, groupId: "digital_identity" },
  { id: 18, name: "Community Reports", category: "community", weight: 8, groupId: "operator_signals" },
  { id: 19, name: "Mass Organizer Detection", category: "credibility", weight: 7, groupId: "operator_signals" },
  { id: 20, name: "Acronym Uniqueness", category: "integrity", weight: 8, groupId: "operator_signals" },
  { id: 21, name: "Event Timeline", category: "community", weight: 2, groupId: "academic_governance" },
] as const satisfies readonly SCVSCheckDefinition[];

export const SCVS_AUDIT_CHECK_COUNT = SCVS_AUDIT_CHECKS.length;
export const SCVS_AUDIT_MAX_WEIGHT = SCVS_AUDIT_CHECKS.reduce((sum, check) => sum + check.weight, 0);

export function getSCVSCheckDefinition(id: number) { return SCVS_AUDIT_CHECKS.find((check) => check.id === id); }
