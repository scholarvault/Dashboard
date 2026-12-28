/**
 * Chat credits.
 *
 * 1 credit = 1 chat turn. A user gets a free grant each calendar month; a
 * purchased pack sits on top and carries into the next month. Free credits are
 * spent first, so a pack is never burned while the grant is still there.
 *
 * The cost of a turn is measured, not guessed: `costPaise` in ai.ts prices the
 * tokens Sarvam reported. We store that number next to the credit so the
 * organizer can see rupees, not just turns.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export type Wallet = {
  periodStart: string;
  granted: number;
  used: number;
  purchased: number;
  remaining: number;
};

export function monthStart(d = new Date()): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`;
}

// Eligibility is evaluated only when creating a wallet. Prior grants are never retroactively reduced.
export function monthlyGrant(gold:boolean, created:string|null, period:string, hasPriorWallet:boolean) {
  if (gold) return GOLD_CREDITS_PER_MONTH;
  return 100 + (!hasPriorWallet && created && Number.isFinite(Date.parse(created)) && monthStart(new Date(created))===period ? 150 : 0);
}

export const GOLD_CREDITS_PER_MONTH = 1000;

export async function getWallet(db: SupabaseClient, userId: string): Promise<Wallet> {
  const period = monthStart();
  const { data: profile, error: profileError } = await db.from("user_profiles").select("plan_tier,created_at").eq("clerk_id",userId).maybeSingle();
  if (profileError || !profile) throw new Error("Could not verify the account for this wallet.");
  const gold = ["gold", "institution"].includes(String(profile?.plan_tier ?? "").toLowerCase());
  const free = gold ? GOLD_CREDITS_PER_MONTH : 100;

  const { data: existing, error: walletError } = await db
    .from("ai_credit_wallets")
    .select("granted, used, purchased")
    .eq("user_id", userId)
    .eq("period_start", period)
    .maybeSingle();

  if (walletError) throw new Error("Could not read the credit wallet.");
  // Upgraded to Gold this month: the grant rises to Gold's at once. A grant is never lowered mid-month.
  if (existing && existing.granted < free && gold) {
    const {error} = await db.from("ai_credit_wallets").update({ granted: free }).eq("user_id", userId).eq("period_start", period);
    if(error) throw new Error("Could not confirm the Gold wallet.");
    existing.granted = free;
  }
  if (existing) {
    return {
      periodStart: period,
      granted: existing.granted,
      used: existing.used,
      purchased: existing.purchased,
      remaining: Math.max(0, existing.granted - existing.used) + existing.purchased,
    };
  }

  // The latest preceding wallet can be several months old.
  const { data: prev, error: previousError } = await db.from("ai_credit_wallets")
    .select("purchased").eq("user_id",userId).lt("period_start",period)
    .order("period_start",{ascending:false}).limit(1).maybeSingle();
  if(previousError) throw new Error("Could not verify prior credits.");
  const grant = monthlyGrant(gold,profile.created_at,period,!!prev);
  const carry = Math.max(0, Number(prev?.purchased ?? 0));

  const row = { user_id: userId, period_start: period, granted: grant, used: 0, purchased: carry };
  const { error } = await db.from("ai_credit_wallets").insert(row);
  if (error) {
    // A parallel request created it first; read it back.
    const { data: again } = await db
      .from("ai_credit_wallets")
      .select("granted, used, purchased")
      .eq("user_id", userId)
      .eq("period_start", period)
      .maybeSingle();
    if (again) {
      return {
        periodStart: period,
        granted: again.granted,
        used: again.used,
        purchased: again.purchased,
        remaining: Math.max(0, again.granted - again.used) + again.purchased,
      };
    }
    throw new Error("Could not confirm the new wallet.");
  }
  return { periodStart: period, granted: grant, used: 0, purchased: carry, remaining: grant + carry };
}

/** Take credits, free first. Returns false when there are not enough. */
export async function spendCredits(db: SupabaseClient, userId: string, credits: number): Promise<boolean> {
  // Retry only a confirmed zero-row conflict, never a failed request with an unknown outcome.
  for(let attempt=0;attempt<4;attempt++){
    const w = await getWallet(db,userId);
    if (!Number.isSafeInteger(credits) || credits<=0 || w.remaining<credits) return false;
    const included = Math.min(credits, Math.max(0,w.granted-w.used));
    const {data,error}=await db.from("ai_credit_wallets")
      .update({used:w.used+included,purchased:w.purchased-(credits-included),updated_at:new Date().toISOString()})
      .eq("user_id",userId).eq("period_start",w.periodStart)
      .eq("used",w.used).eq("purchased",w.purchased).eq("granted",w.granted)
      .select("user_id");
    if(error) throw new Error("Could not confirm the credit balance.");
    if(data?.length===1) return true;
  }
  return false;
}

/** A purchased pack lands here. Idempotent on the payment reference. */
export async function addCredits(db: SupabaseClient, userId: string, credits: number, reference: string): Promise<boolean> {
  const w = await getWallet(db, userId);
  const { data: seen } = await db
    .from("ai_credit_wallets")
    .select("user_id")
    .eq("user_id", userId)
    .eq("period_start", w.periodStart)
    .maybeSingle();
  if (!seen) return false;
  // The reference is kept in ai_usage_events as a zero-cost marker so a
  // repeated webhook cannot grant twice.
  const { data: dup } = await db
    .from("ai_usage_events")
    .select("id")
    .eq("user_id", userId)
    .eq("mode", `purchase:${reference}`)
    .maybeSingle();
  if (dup) return true;
  await db.from("ai_usage_events").insert({
    user_id: userId,
    mode: `purchase:${reference}`,
    model: "dodo",
    paise: 0,
    credits: 0,
  });
  const { error } = await db
    .from("ai_credit_wallets")
    .update({ purchased: w.purchased + credits, updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("period_start", w.periodStart);
  return !error;
}

export type TurnUsage = {
  mode: string;
  model: string;
  effort: string;
  prompt: number;
  completion: number;
  cached: number;
  paise: number;
};

/** A free AI use (explain a widget, draft a broadcast): logged for cost tracking with 0 credits. */
export async function recordFree(db: SupabaseClient, userId: string, u: TurnUsage): Promise<void> {
  await db.from("ai_usage_events").insert({ user_id: userId, mode: u.mode, model: u.model, effort: u.effort, prompt_tokens: u.prompt, completion_tokens: u.completion, cached_tokens: u.cached, paise: u.paise, credits: 0 });
}

/** Write the turn, then raise the organizer alert if a threshold was crossed. */
export async function recordTurn(db: SupabaseClient, userId: string, u: TurnUsage, credits:number): Promise<void> {
  const {error}=await db.from("ai_usage_events").insert({
    user_id: userId,
    mode: u.mode,
    model: u.model,
    effort: u.effort,
    prompt_tokens: u.prompt,
    completion_tokens: u.completion,
    cached_tokens: u.cached,
    paise: u.paise,
    credits,
  });
  if(error){console.error("AI usage insert failed",error.code,credits); return;}
  await maybeAlert(db, userId);
}

/**
 * Two thresholds, both from ai_usage_settings: the whole account and one user.
 * A notification is written once per threshold, keyed so a retry cannot spam.
 */
export async function maybeAlert(db: SupabaseClient, userId: string): Promise<void> {
  const { data: s } = await db
    .from("ai_usage_settings")
    .select("alert_total_paise, alert_user_paise, alert_user_id")
    .eq("id", 1)
    .maybeSingle();
  if (!s?.alert_user_id) return;

  const totalLimit = Number(s.alert_total_paise ?? 200000);
  const userLimit = Number(s.alert_user_paise ?? 200000);

  const { data: total } = await db.from("ai_usage_summary").select("total_paise, users, turns").maybeSingle();
  const totalPaise = Number(total?.total_paise ?? 0);

  const { data: mine } = await db
    .from("ai_usage_events")
    .select("paise")
    .eq("user_id", userId);
  const userPaise = (mine ?? []).reduce((n, r) => n + Number(r.paise ?? 0), 0);

  const rows: { dedupe_key: string; title: string; body: string; severity: string }[] = [];

  if (totalPaise >= totalLimit) {
    rows.push({
      dedupe_key: `ai-spend-total-${totalLimit}`,
      title: `AI spend passed Rs ${(totalLimit / 100).toFixed(0)}`,
      body: `The chat has spent Rs ${(totalPaise / 100).toFixed(2)} of the Rs 5,000 Sarvam grant across ${total?.users ?? 0} users and ${total?.turns ?? 0} turns.`,
      severity: "warning",
    });
  }
  if (userPaise >= userLimit) {
    rows.push({
      dedupe_key: `ai-spend-user-${userId}-${userLimit}`,
      title: `One user passed Rs ${(userLimit / 100).toFixed(0)} of AI spend`,
      body: `User ${userId} has spent Rs ${(userPaise / 100).toFixed(2)}. Worth a look before the grant runs down.`,
      severity: "warning",
    });
  }

  for (const r of rows) {
    const { data: dup } = await db.from("conference_notifications").select("id").eq("dedupe_key", r.dedupe_key).maybeSingle();
    if (dup) continue;
    await db.from("conference_notifications").insert({
      user_id: s.alert_user_id,
      notification_type: "ai_usage",
      title: r.title,
      body: r.body,
      severity: r.severity,
      audience: "organizer",
      dedupe_key: r.dedupe_key,
      action_url: "/organizer",
    });
  }
}
