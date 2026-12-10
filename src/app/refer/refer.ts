/**
 * Invite a colleague (sample). The rules are production's
 * (app/api/referral/*, lib/referrals.ts):
 *
 *   code      one per researcher, "SV-" and 8 characters without look-alikes
 *             (no O, 0, I or 1), made the first time the page opens
 *   apply     once per account; never your own code
 *   reward    50 credits to each of you, once the person you invited has
 *             verified their email and sent their first conference paper
 *
 * Sample: the code, the invites and whether you've scratched the card live
 * in this browser (`sv:refer:v1`). With real data on: user_profiles
 * (referral_code, referred_by), the referrals table and issue_credit_grant.
 */
import { useSyncExternalStore } from "react";

export const REWARD = 50;
export const MY_CODE = "SV-7KQ4M2XP";
export const CODE_RE = /^SV-[A-HJ-NP-Z2-9]{8}$/;

export type InviteStage = "joined" | "verified" | "paper" | "rewarded";
export type Invite = { id: string; who: string; joined: string; stage: InviteStage };

/** Where an invite stands, in order. The reward needs both checks. */
export const STAGES: { id: InviteStage; label: string }[] = [
  { id: "joined", label: "Joined with your code" },
  { id: "verified", label: "Verified their email" },
  { id: "paper", label: "Sent a conference paper" },
  { id: "rewarded", label: `${REWARD} credits each` },
];

export const SAMPLE_INVITES: Invite[] = [
  { id: "i1", who: "A colleague in your department", joined: "2026-11-12", stage: "rewarded" },
  { id: "i2", who: "A co-author from ICDS 2025", joined: "2026-11-28", stage: "verified" },
  { id: "i3", who: "A PhD student you supervise", joined: "2026-12-04", stage: "joined" },
];

type State = { revealed: boolean; applied?: string };
const KEY = "sv:refer:v1";
const START: State = { revealed: false };

function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...START, ...JSON.parse(raw) } : START;
  } catch {
    return START;
  }
}
let state = load();
const listeners = new Set<() => void>();
function commit(next: State) {
  state = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* private mode */
  }
  listeners.forEach((l) => l());
}

export const useRefer = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
    () => START,
  );

export const markRevealed = () => !state.revealed && commit({ ...state, revealed: true });
/** Sample only: put the foil back so the scratch can be tried again. */
export const coverAgain = () => state.revealed && commit({ ...state, revealed: false });

/** Same checks, in the same order, as /api/referral/apply. Returns an error or null. */
export function applyCode(raw: string): string | null {
  const code = raw.trim().toUpperCase();
  if (!CODE_RE.test(code)) return "Enter a valid ScholarVault invite code, like SV-AB23CD45.";
  if (state.applied) return "You have already used an invite code.";
  if (code === MY_CODE) return "You can't use your own invite code.";
  commit({ ...state, applied: code });
  return null;
}

export function resetRefer() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* private mode */
  }
  commit(START);
}

export const stageIndex = (s: InviteStage) => STAGES.findIndex((x) => x.id === s);
