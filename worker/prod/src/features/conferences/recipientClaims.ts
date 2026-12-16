// Ported from the production app (ScholarVault Web App v2) on 12 Dec 2026. Keep in step with it.
// @ts-nocheck
import { createHash, randomBytes } from "crypto";

export const RECIPIENT_ROLE_STATUSES = ["nominated", "invited", "accepted", "completed", "declined", "cancelled"] as const;
export const RECIPIENT_ELIGIBILITY_STATUSES = ["pending", "eligible", "ineligible", "overridden"] as const;

export type RecipientRoleStatus = (typeof RECIPIENT_ROLE_STATUSES)[number];
export type RecipientEligibilityStatus = (typeof RECIPIENT_ELIGIBILITY_STATUSES)[number];

export function normalizeRecipientEmail(value: unknown) {
  return String(value || "").trim().toLowerCase();
}

export function isValidRecipientEmail(value: unknown) {
  const email = normalizeRecipientEmail(value);
  return email.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function createRecipientClaimToken() {
  return randomBytes(32).toString("hex");
}

export function hashRecipientClaimToken(token: string) {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function isRecipientClaimToken(token: string) {
  return /^[0-9a-f]{64}$/.test(token);
}

export function isRecipientRoleStatus(value: unknown): value is RecipientRoleStatus {
  return RECIPIENT_ROLE_STATUSES.includes(value as RecipientRoleStatus);
}

export function isRecipientEligibilityStatus(value: unknown): value is RecipientEligibilityStatus {
  return RECIPIENT_ELIGIBILITY_STATUSES.includes(value as RecipientEligibilityStatus);
}

export function getVerifiedPrimaryEmail(user: {
  primaryEmailAddress?: {
    emailAddress?: string | null;
    verification?: { status?: string | null } | null;
  } | null;
} | null | undefined) {
  const primary = user?.primaryEmailAddress;
  if (!primary?.emailAddress || primary.verification?.status !== "verified") return null;
  return normalizeRecipientEmail(primary.emailAddress);
}
