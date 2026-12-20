/**
 * Who is looking, in the terms every screen needs (12 Dec 2026): new or returning, Gold or free, admin or not.
 *
 * From GET /api/me (user_profiles.plan_tier, onboarding_completed, created_at, total_checks) and GET /api/research.
 * Gold matches production's entitlements (src/lib/billing/entitlements.ts there): plan_tier "gold" or "institution".
 * Nothing here is stored; it is read every time, so an upgrade or a first paper changes the screens at once.
 */
import { useDemo } from "./demo";
import { useMe, useResearch } from "./api";

export type AccountKind = "loading" | "preview" | "new" | "returning";

export type Account = {
  kind: AccountKind;
  plan: "free" | "gold";
  gold: boolean;
  admin: boolean;
  /** Days since the account was made, or null. */
  ageDays: number | null;
  /** What the plan unlocks: the same switches production uses. */
  features: { unlimitedAudits: boolean; evidenceReport: boolean; historicalComparison: boolean; priorityProcessing: boolean; pbas: boolean; alertDays: 30 | 90 };
  /** First-week checklist, each from a real record. */
  setup: { orcid: boolean; papers: boolean; check: boolean; vault: boolean; certificate: boolean };
};

const GOLD_TIERS = ["gold", "institution"];

export function useAccount(): Account {
  const [demo] = useDemo();
  const me = useMe();
  const research = useResearch();
  const m = me.data;
  const plan: Account["plan"] = m?.plan && GOLD_TIERS.includes(m.plan.toLowerCase()) ? "gold" : "free";
  const gold = plan === "gold";
  const ageDays = m?.since ? Math.floor((Date.now() - Date.parse(m.since)) / 86_400_000) : null;
  const r = research.data;
  const setup = {
    orcid: Boolean(m?.orcid),
    papers: Boolean(r?.submissions?.length),
    check: Boolean(m && m.checks > 0),
    vault: (r?.vault?.count ?? 0) > 0,
    certificate: Boolean(r?.credentials?.length),
  };
  const did = Object.values(setup).filter(Boolean).length;
  let kind: AccountKind;
  if (demo || !me.live) kind = "preview";
  else if (me.isLoading || !m) kind = "loading";
  // Older accounts can have existing work even if the previous onboarding flag was never set.
  else if (did > 0 || (m.hasProfile && (m.onboarded || (ageDays !== null && ageDays >= 7)))) kind = "returning";
  else if (research.isLoading) kind = "loading";
  else kind = "new";
  return {
    kind,
    plan,
    gold,
    admin: Boolean(m?.admin),
    ageDays,
    features: { unlimitedAudits: gold, evidenceReport: gold, historicalComparison: gold, priorityProcessing: gold, pbas: gold, alertDays: gold ? 90 : 30 },
    setup,
  };
}
