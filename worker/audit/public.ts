export type SCVSCategorySummaryStatus = "strong" | "moderate" | "limited" | "critical" | "not_assessed";
export type SCVSAssessmentTier = "strong_evidence" | "moderate_evidence" | "limited_evidence" | "critical_concerns" | "insufficient_evidence";
export type SCVSGroupId = "digital_identity" | "academic_governance" | "publication_integrity" | "venue_registration" | "operator_signals";

export type SCVSCategorySummary = {
  id: SCVSGroupId;
  title: string;
  checkIds: number[];
  score: number;
  status: SCVSCategorySummaryStatus;
  assessedCount: number;
  totalCount: number;
  positiveSummary?: string;
  concernSummary?: string;
  coverage: number;
};

export const SCVS_PUBLIC_CATEGORIES = [
  { id: "digital_identity", title: "Digital Identity & Website Security" },
  { id: "academic_governance", title: "Academic Governance & Review" },
  { id: "publication_integrity", title: "Publication & Indexing Integrity" },
  { id: "venue_registration", title: "Venue & Registration Transparency" },
  { id: "operator_signals", title: "Reputation & Operator Signals" },
] as const satisfies readonly { id: SCVSGroupId; title: string }[];

export function formatSCVSAssessmentTier(tier: SCVSAssessmentTier | undefined) {
  switch (tier) {
    case "strong_evidence": return "Strong Evidence";
    case "moderate_evidence": return "Moderate Evidence";
    case "critical_concerns": return "Critical Concerns";
    case "insufficient_evidence": return "Insufficient Evidence";
    default: return "Limited Evidence";
  }
}

export function formatCoverageBand(coverage: number) {
  if (coverage >= 80) return "High coverage";
  if (coverage >= 50) return "Partial coverage";
  return "Low coverage";
}
