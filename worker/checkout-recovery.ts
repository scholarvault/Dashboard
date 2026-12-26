/** Platform Gold / credit purchases only. Tracking is not a fulfillment path.
 * The live Vercel Gold receiver remains in place; the scheduled provider GET reconciles its successful sessions.
 * Recovery is explicitly off by default, and preview/test-origin attempts cannot notify real people.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClerkClient } from "@clerk/backend";
import { Resend } from "./prod/shim/resend";
import { RECOVERY_APP as APP, recoveryCohortAllowed, classifyCheckout, emailRecoveryAllowed, recoveryEmail, type CheckoutStatus, type CheckoutObservation, type ProviderSession, type Prefs } from "./checkout-recovery-core";
export { classifyCheckout, emailRecoveryAllowed, recoveryEmail, type CheckoutStatus, type CheckoutObservation } from "./checkout-recovery-core";

export type CheckoutRecoveryEnv = {
  DODO_API_KEY?: string; DODO_MODE?: string;
  DODO_CHECKOUT_RECOVERY_ENABLED?: string; DODO_CHECKOUT_RECOVERY_EMAIL_ENABLED?: string;
  DODO_CHECKOUT_RECOVERY_PILOT_EMAILS?: string; DODO_CHECKOUT_RECOVERY_GLOBAL_ENABLED?: string;
  CONFERENCE_GUEST_RECOVERY_ENABLED?: string; CONFERENCE_GUEST_RECOVERY_EMAIL_ENABLED?: string;
  CONFERENCE_GUEST_RECOVERY_PILOT_EMAILS?: string; CONFERENCE_GUEST_RECOVERY_GLOBAL_ENABLED?: string;
  RESEND_API_KEY?: string; DODO_CHECKOUT_RECOVERY_FROM?: string;
  PLATFORM_ADMIN_IDS?: string; PLATFORM_ADMIN_EMAILS?: string;
  CLERK_SECRET_KEY?: string; NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?: string;
};
type Mode = "test" | "live";
type Currency = "INR" | "USD";

const STATUSES: CheckoutStatus[] = ["initiated", "checkout_open", "processing", "abandoned", "failed", "paid", "recovered"];
const TABLE = "billing_checkout_attempts";

const HOUR = 3600_000;
const QUARTER = HOUR / 4;
const DAY = HOUR * 24;
const iso = (ms: number) => new Date(ms).toISOString();

const modeOf = (v: unknown): v is Mode => v === "test" || v === "live";
type Attempt = {
  id: string; user_id: string; email: string; product_id: string; product: string; checkout_group: string;
  amount_minor: number; currency: Currency; environment: Mode; origin: string; checkout_status: CheckoutStatus;
  checkout_session_id: string | null; provider_payment_id: string | null; created_at: string; notified_at: string | null;
  suppressed_at: string | null; email_state: string; creation_failed: boolean;
};
const TRACK_COLUMNS = "id,user_id,email,product_id,product,checkout_group,amount_minor,currency,environment,origin,checkout_status,checkout_session_id,provider_payment_id,created_at,notified_at,suppressed_at,email_state,creation_failed";
const uuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

export type BeginCheckout = {
  userId: string; email: string; productId: string; product: string; plan: string; group: string; amountMinor: number;
  currency: Currency; environment: string | undefined; origin: string; idempotencyKey: string;
};
export async function beginCheckoutAttempt(db: SupabaseClient, args: BeginCheckout): Promise<{ id: string }> {
  if (!modeOf(args.environment) || !args.email || !args.userId || !args.idempotencyKey || !Number.isInteger(args.amountMinor) || args.amountMinor < 0)
    throw new Error("Invalid checkout tracking details");
  const { data, error } = await db.rpc("begin_billing_checkout_attempt", {
    p_user: args.userId, p_email: args.email, p_product_id: args.productId, p_product: args.product, p_group: args.group,
    p_amount: args.amountMinor, p_currency: args.currency, p_environment: args.environment, p_origin: args.origin,
    p_key: args.idempotencyKey, p_plan: args.plan,
  });
  if (error || !uuid(data)) throw new Error("Checkout tracking is unavailable");
  return { id: data };
}
export async function markCheckoutOpened(db: SupabaseClient, id: string, opened: { sessionId: string | undefined }) {
  const sessionId = opened.sessionId?.trim();
  if (!sessionId) throw new Error("Checkout has no provider session ID");
  // Do not overwrite a success webhook that arrived before the create-call response.
  const assigned = await db.from(TABLE).update({ checkout_session_id: sessionId, next_check_at: iso(Date.now() + HOUR), updated_at: iso(Date.now()) })
    .eq("id", id).is("checkout_session_id", null).select("id");
  if (assigned.error) throw new Error("Could not record checkout session");
  if (assigned.data?.length === 0) {
    const r = await db.from(TABLE).select("checkout_session_id").eq("id", id).maybeSingle();
    if (r.error || r.data?.checkout_session_id !== sessionId) throw new Error("Checkout session does not match");
  }
  const status = await db.from(TABLE).update({ checkout_status: "checkout_open", creation_failed: false, updated_at: iso(Date.now()) })
    .eq("id", id).or("checkout_status.eq.initiated,and(checkout_status.eq.failed,creation_failed.eq.true)");
  if (status.error) throw new Error("Could not record checkout status");
}
export async function markCheckoutCreationFailed(db: SupabaseClient, id: string) {
  const r = await db.from(TABLE).update({ checkout_status: "failed", creation_failed: true, updated_at: iso(Date.now()) })
    .eq("id", id).is("checkout_session_id", null).eq("checkout_status", "initiated");
  if (r.error) throw new Error("Could not record checkout creation failure");
}

async function getSession(env: CheckoutRecoveryEnv, a: Attempt): Promise<ProviderSession | null> {
  if (!a.checkout_session_id || !env.DODO_API_KEY || env.DODO_MODE !== a.environment) return null;
  const base = a.environment === "live" ? "https://live.dodopayments.com" : "https://test.dodopayments.com";
  try {
    const r = await fetch(base + "/checkouts/" + encodeURIComponent(a.checkout_session_id), {
      headers: { Authorization: "Bearer " + env.DODO_API_KEY }, signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) return null;
    const session = await r.json() as ProviderSession;
    return session.id === a.checkout_session_id &&
      (typeof session.customer_email==="string" && session.customer_email.toLowerCase() === a.email.toLowerCase()) ? session : null;
  } catch { return null; }
}
async function observe(db: SupabaseClient, a: Attempt, state: CheckoutObservation["status"], payment: string | null) {
  const r = await db.rpc("observe_billing_checkout", {
    p_id: a.id, p_environment: a.environment, p_state: state, p_payment: payment,
    p_next: iso(Math.max(Date.parse(a.created_at) + HOUR, Date.now() + QUARTER)),
  });
  if (r.error) throw new Error("Could not record checkout observation");
  return r.data as CheckoutStatus | null;
}
type DodoTrackingEvent = {
  type?: string;
  data?: { payment_id?: string; checkout_session_id?: string; session_id?: string; product_id?: string;
    product_cart?: { product_id?: string; quantity?: number }[]; metadata?: Record<string, string>; currency?: string; };
};
/** Only call AFTER signature verification (and existing fulfillment for succeeded event).
 * An unassociated legacy event is ignored. GET reconciliation works even if Gold's webhook stays elsewhere.
 */
export async function recordCheckoutWebhook(db: SupabaseClient, env: CheckoutRecoveryEnv, evt: DodoTrackingEvent) {
  const type = evt.type, data = evt.data;
  if (!modeOf(env.DODO_MODE) || !data || !["payment.succeeded", "payment.failed", "payment.processing", "payment.cancelled"].includes(type ?? "")) return;
  const attemptId = data.metadata?.attempt_id, sessionId = data.checkout_session_id ?? data.session_id;
  if (!uuid(attemptId) && !sessionId) return;
  let q = db.from(TABLE).select(TRACK_COLUMNS).eq("environment", env.DODO_MODE);
  q = uuid(attemptId) ? q.eq("id", attemptId) : q.eq("checkout_session_id", sessionId!);
  const r = await q.maybeSingle();
  if (r.error) throw new Error("Could not match tracked checkout webhook");
  if (!r.data) return;
  const a = r.data as Attempt;
  if (sessionId && a.checkout_session_id && sessionId !== a.checkout_session_id) return;
  const userId = data.metadata?.user_id ?? data.metadata?.userId;
  if (userId && userId !== a.user_id) return;
  const product = data.product_cart?.[0]?.product_id ?? data.product_id ?? data.metadata?.expectedProductId;
  if (product && product !== a.product_id) return;
  if (data.product_cart && (data.product_cart.length !== 1 || (data.product_cart[0]?.quantity ?? 1) !== 1)) return;
  if (data.currency && data.currency.toUpperCase() !== a.currency) return;
  // Metadata alone is never sufficient to mark a payment paid. Require a known product/account or known session.
  if (type === "payment.succeeded" && (!data.payment_id || (!sessionId && !(product && userId)))) return;
  if (type === "payment.processing" && ["abandoned","failed"].includes(a.checkout_status)) return;
  if (type === "payment.cancelled") {
    await suppress(db, a.id);
    await observe(db, a, "failed", data.payment_id ?? null);
    return;
  }
  await observe(db, a, type === "payment.succeeded" ? "paid" : type === "payment.failed" ? "failed" : "processing", data.payment_id ?? null);
}
async function defer(db: SupabaseClient, id: string) {
  await db.from(TABLE).update({ next_check_at: iso(Date.now() + QUARTER) }).eq("id", id);
}
async function suppress(db: SupabaseClient, id: string) {
  const r = await db.from(TABLE).update({ suppressed_at: iso(Date.now()), email_state: "skipped" }).eq("id", id).in("checkout_status", ["initiated","checkout_open","processing","failed","abandoned"]);
  if (r.error) throw new Error("Could not suppress checkout reminder");
}
export async function getCheckoutRecoveryPreference(db: SupabaseClient, userId: string): Promise<{ enabled: boolean }> {
  const r = await db.from("user_profiles").select("notification_preferences").eq("clerk_id", userId).maybeSingle();
  if (r.error || !r.data) throw new Error("Could not load reminder preferences");
  return { enabled: (r.data.notification_preferences as Prefs | null)?.checkout_recovery !== false };
}
export async function setCheckoutRecoveryPreference(db: SupabaseClient, userId: string, enabled: boolean): Promise<{ enabled: boolean }> {
  const r = await db.rpc("set_billing_checkout_recovery_preference", { p_user: userId, p_enabled: enabled });
  if (r.error || r.data !== true) throw new Error("Could not save reminder preferences");
  return { enabled };
}
/** Call only with the production tenant verified by the scheduler. Explicit IDs
 * must also be present in that tenant: stale preview IDs cannot receive notices. */
export async function verifiedRecoveryAdmins(env: CheckoutRecoveryEnv): Promise<string[]> {
  if(!env.CLERK_SECRET_KEY||!env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY)return [];
  const explicit = [...new Set((env.PLATFORM_ADMIN_IDS ?? "").split(",").map(x => x.trim()).filter(Boolean))];
  const emails = [...new Set((env.PLATFORM_ADMIN_EMAILS ?? "").split(",").map(x => x.trim().toLowerCase()).filter(Boolean))];
  const clerk = createClerkClient({ secretKey: env.CLERK_SECRET_KEY, publishableKey: env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY });
  const ids=new Set<string>();
  for(const id of explicit) {
    try{const u=await clerk.users.getUser(id);if(u.id===id&&!u.banned&&u.emailAddresses.some(e=>e.verification?.status==="verified"))ids.add(id);}catch{/* Unknown or preview-only ID. */}
  }
  if(emails.length) {
    const users=await clerk.users.getUserList({emailAddress:emails,limit:100});
    for(const u of users.data)if(!u.banned&&u.emailAddresses.some(e=>e.verification?.status==="verified"&&emails.includes(e.emailAddress.toLowerCase())))ids.add(u.id);
  }
  return [...ids];
}
async function tryEmail(db: SupabaseClient, env: CheckoutRecoveryEnv, a: Attempt, p: Prefs, currentEmail: string) {
  if (env.DODO_CHECKOUT_RECOVERY_EMAIL_ENABLED !== "true" || !env.RESEND_API_KEY ||
      !emailRecoveryAllowed(p) || currentEmail.toLowerCase() !== a.email.toLowerCase()) {
    await db.from(TABLE).update({ email_state: "skipped" }).eq("id", a.id).in("email_state", ["pending","failed"]);
    return;
  }
  // Check the provider again immediately before claiming the email; stale/unknown state never triggers delivery.
  const session = await getSession(env, a), state = session ? classifyCheckout(session) : null;
  if (!state) return;
  const observed = await observe(db, a, state.status, session?.payment_id ?? null);
  if (state.suppress) { await suppress(db, a.id); return; }
  if (observed !== "failed" && observed !== "abandoned") return;
  const claim = await db.rpc("claim_billing_checkout_email", { p_id: a.id });
  if (claim.error || claim.data !== true) return;
  const key = "checkout-recovery:" + a.id;
  let providerId: string | null = null;
  try {
    const msg = recoveryEmail(a.product, observed);
    const r = await new Resend(env.RESEND_API_KEY).emails.send({
      from: env.DODO_CHECKOUT_RECOVERY_FROM ?? "ScholarVault <hello@scholarvault.in>",
      to: [a.email], ...msg, reply_to: "hello@scholarvault.in",
    }, { idempotencyKey: key });
    providerId = r.error ? null : r.data?.id ?? null;
  } catch { /* Reclaimed on next due check with the same idempotency key, within Resend's retention. */ }
  await db.from(TABLE).update(providerId ? { email_state: "sent", email_provider_id: providerId } : { email_state: "failed" })
    .eq("id", a.id).eq("email_state", "sending");
}

/** Run on a short cron only. Webhooks and GET status observations are telemetry; fulfillment routes are untouched.
 * The gate allows safe rollout in stages; no customer notices can be issued for preview or test sessions.
 */
export async function runCheckoutRecovery(db: SupabaseClient, env: CheckoutRecoveryEnv) {
  const counts = { observed: 0, notified: 0, errors: 0 };
  if (!modeOf(env.DODO_MODE) || !env.DODO_API_KEY) return counts;
  const r = await db.from(TABLE).select(TRACK_COLUMNS).eq("environment", env.DODO_MODE)
    .not("checkout_session_id","is",null).in("checkout_status",["initiated","checkout_open","processing","failed","abandoned"])
    .lte("next_check_at",iso(Date.now())).gte("created_at",iso(Date.now() - 7 * DAY)).order("next_check_at").limit(15);
  if (r.error) throw new Error("Could not list due checkout attempts");
  let admins: string[] | null = null;
  for (const a of (r.data ?? []) as Attempt[]) {
    try {
      const session = await getSession(env, a), state = session ? classifyCheckout(session) : null;
      if (!state) { await defer(db, a.id); continue; }
      const observed = await observe(db, a, state.status, session?.payment_id ?? null);
      counts.observed++;
      if (state.suppress) { await suppress(db, a.id); continue; }
      if (observed !== "failed" && observed !== "abandoned") continue;
      if (env.DODO_CHECKOUT_RECOVERY_ENABLED !== "true" || a.environment !== "live" || a.origin !== APP || a.suppressed_at ||
          !recoveryCohortAllowed(a.email,env.DODO_CHECKOUT_RECOVERY_PILOT_EMAILS,env.DODO_CHECKOUT_RECOVERY_GLOBAL_ENABLED)) continue;
      const profile = await db.from("user_profiles").select("email,plan_tier,notification_preferences").eq("clerk_id", a.user_id).maybeSingle();
      if (profile.error || !profile.data?.email) continue;
      const p = (profile.data.notification_preferences ?? {}) as Prefs;
      // Another Gold checkout could have been completed in the old app. Avoid a reminder to someone already Gold.
      if (a.checkout_group === "gold" && ["gold","institution"].includes(String(profile.data.plan_tier ?? "").toLowerCase())) {
        await suppress(db, a.id);
        continue;
      }
      if (!a.notified_at) {
        admins ??= await verifiedRecoveryAdmins(env);
        // If admin recipients cannot be verified, wait rather than silently losing the required internal notice.
        if (!admins.length) { counts.errors++; continue; }
        const allowed = env.DODO_CHECKOUT_RECOVERY_EMAIL_ENABLED === "true" && !!env.RESEND_API_KEY && emailRecoveryAllowed(p) &&
          String(profile.data.email).toLowerCase() === a.email.toLowerCase();
        const notice = await db.rpc("notify_billing_checkout", {
          p_id: a.id, p_admins: admins, p_customer_allowed: p.checkout_recovery !== false, p_email_allowed: allowed,
        });
        if (notice.error) throw new Error("Could not issue checkout notices");
        if (notice.data === true) counts.notified++;
        else continue;
      }
      if (["pending","failed","sending"].includes(a.email_state)) await tryEmail(db, env, a, p, String(profile.data.email));
    } catch {
      counts.errors++;
      await defer(db, a.id);
    }
  }
  return counts;
}

export async function listCheckoutAttempts(db: SupabaseClient) {
  const result = await db.from(TABLE).select("id,email,product,amount_minor,currency,checkout_status,created_at,environment,notified_at")
    .order("created_at",{ ascending: false }).limit(100);
  if (result.error) throw new Error("Could not load checkout attempts");
  const totals = await Promise.all(STATUSES.map(status => db.from(TABLE).select("id",{ count: "exact", head: true }).eq("checkout_status",status)));
  if (totals.some(x => x.error)) throw new Error("Could not count checkout attempts");
  const counts = Object.fromEntries(STATUSES.map((s,i) => [s,totals[i]?.count ?? 0])) as Record<CheckoutStatus,number>;
  const legacy = await db.rpc("list_legacy_billing_checkout_attempts");
  if (legacy.error || !legacy.data || typeof legacy.data !== "object") throw new Error("Could not load historical checkout attempts");
  const previous = legacy.data as { items: { id: string; email: string | null; product: string; status: string; createdAt: string | null }[]; count: number };
  return { items: (result.data ?? []).map(x => ({ id: x.id, email: x.email, product: x.product,
    amountMinor: Number(x.amount_minor), currency: x.currency, status: x.checkout_status, createdAt: x.created_at,
    environment: x.environment, notifiedAt: x.notified_at })), counts, legacyItems: previous.items ?? [], legacyCount: Number(previous.count ?? 0) };
}
