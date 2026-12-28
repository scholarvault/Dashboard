import type { SupabaseClient } from "@supabase/supabase-js";

// Only provider-generated, hosted sessions may become email resume links. These
// hosts and session URL shapes are the same as the established native gateway flow.
type HostedSession = {
  provider: "dodo" | "federal_omniware";
  url: string;
  sessionId: string | null | undefined;
  dodoEnvironment?: string;
  billingCurrency: "INR" | "USD" | "MYR";
  expiresAt?: string;
};
/** Same production gate as the existing Worker delivery path; a preview may
 * create an isolated test checkout but must never enqueue real customer mail. */
export function websiteCheckoutMailEnabled(origin: string, env: Record<string, unknown>): boolean {
  return origin === "https://app.scholarvault.in" && env.CONFERENCE_EMAIL_DELIVERY_ENABLED === "true"
    && env.CONFERENCE_EMAIL_DRY_RUN !== "true" && env.NODE_ENV !== "test" && process.env.NODE_ENV !== "test";
}
const DODO_SESSION = /^cks_[A-Za-z0-9]{10,100}$/;
const FEDERAL_SESSION = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export function validatedHostedSession(session: HostedSession): { url: string; id: string } | null {
  try {
    const url = new URL(session.url);
    if (url.protocol !== "https:" || url.username || url.password || url.hash) return null;
    if (session.provider === "dodo") {
      const expected = session.dodoEnvironment === "live_mode" ? "https://checkout.dodopayments.com" :
        session.dodoEnvironment === "test_mode" ? "https://test.checkout.dodopayments.com" : null;
      if (!expected || url.origin !== expected || !session.sessionId || !DODO_SESSION.test(session.sessionId)
        || url.pathname !== `/session/${session.sessionId}` || !["USD", "MYR"].includes(session.billingCurrency)) return null;
      return { url: url.toString(), id: session.sessionId };
    }
    const match = /^\/v2\/executepaymentrequesturl\/([^/]+)$/.exec(url.pathname);
    if (url.origin !== "https://pgbiz.omniware.in" || session.billingCurrency !== "INR" || !match || !FEDERAL_SESSION.test(match[1])
      || (session.sessionId && session.sessionId.toLowerCase() !== match[1].toLowerCase())) return null;
    return { url: url.toString(), id: match[1] };
  } catch { return null; }
}

type PendingRegistration = { id: string; registration_number: string; payment_status: string; registration_status: string; amount_due: number | string; currency: string };
type CheckoutEmailInput = {
  registration: PendingRegistration;
  edition: { id: string; name: string; short_name?: string | null };
  recipient: { name: string; email: string };
  paymentId: string;
  orderId: string;
  paymentMetadata: Record<string, unknown>;
  hosted: HostedSession;
};

/** Durable, single-event mail for a successfully created hosted checkout. It
 * never starts another attempt, changes payment state or enrolls recovery mail.
 * A failure in email delivery must not prevent the already-created checkout. */
export async function queueWebsiteCheckoutEmail(
  db: SupabaseClient,
  data: CheckoutEmailInput,
  schedule: (key: string) => Promise<unknown>,
  now = new Date(),
): Promise<boolean> {
  try {
    const { registration, edition, recipient, paymentId, orderId, paymentMetadata, hosted } = data;
    const amount = Number(registration.amount_due);
    const currency = String(registration.currency).toUpperCase();
    const session = validatedHostedSession(hosted);
    if (!session || !paymentId || !registration.id || !edition.id || !recipient.email || !Number.isFinite(amount) || amount <= 0
      || registration.payment_status !== "awaiting_payment" || registration.registration_status !== "pending"
      || (hosted.provider === "dodo" ? currency !== "USD" : currency !== "INR")
      || (hosted.expiresAt && (!Number.isFinite(Date.parse(hosted.expiresAt)) || Date.parse(hosted.expiresAt) <= now.getTime()))) return false;

    // Preserve the legacy order identifier used by payment callbacks. Bind only
    // this exact pending payment and keep the provider session ID separately.
    const paymentQuery = () => db.from("conference_payments").select("id,metadata,amount,currency")
      .eq("id", paymentId).eq("registration_id", registration.id).eq("provider", hosted.provider)
      .eq("provider_checkout_id", orderId).eq("status", "pending").maybeSingle();
    const payment = await paymentQuery();
    if (payment.error || !payment.data || Number(payment.data.amount) !== amount || payment.data.currency !== currency) return false;
    const previousSessionId = payment.data.metadata?.hosted_session_id;
    if (previousSessionId && (previousSessionId !== session.id || payment.data.metadata?.hosted_billing_currency !== hosted.billingCurrency)) return false; // never replace another checkout
    if (!previousSessionId) {
      const saved = await db.from("conference_payments").update({ metadata: {
        ...(payment.data.metadata || paymentMetadata), hosted_session_id: session.id, hosted_session_opened_at: now.toISOString(),
        hosted_billing_currency: hosted.billingCurrency, ...(hosted.expiresAt ? { hosted_session_expires_at: hosted.expiresAt } : {}),
      }}).eq("id", paymentId).eq("registration_id", registration.id).eq("provider", hosted.provider)
        .eq("provider_checkout_id", orderId).eq("status", "pending").is("metadata->>hosted_session_id", null).select("id").maybeSingle();
      if (saved.error || !saved.data) return false; // concurrent successful binder schedules its own event
    }

    // A provider callback can settle the registration before a retry. Do not
    // create a payment-required email for a confirmed/cancelled registration.
    const current = await db.from("conference_registrations").select("id,amount_due,currency,attendee_snapshot")
      .eq("id", registration.id).eq("conference_edition_id", edition.id)
      .eq("payment_status", "awaiting_payment").eq("registration_status", "pending").maybeSingle();
    if (current.error || !current.data || Number(current.data.amount_due) !== amount || current.data.currency !== currency
      || String(current.data.attendee_snapshot?.email || "").trim().toLowerCase() !== recipient.email.trim().toLowerCase()) return false;

    const key = `website_checkout_opened:${registration.id}`;
    const row = {
      conference_edition_id: edition.id, event_key: "payment_required", idempotency_key: key,
      recipient_email: recipient.email, template_key: "payment_required", template_data: {
        conferenceName: edition.name, shortName: edition.short_name || undefined, conferenceTag: edition.short_name || undefined,
        registrationNumber: registration.registration_number, recipientName: recipient.name, amount, currency,
        billingCurrency: hosted.billingCurrency, guestHostedCheckout: true, actionUrl: session.url,
        registrationId: registration.id, paymentId, hostedProvider: hosted.provider, hostedOrderId: orderId, hostedSessionId: session.id,
        ...(hosted.expiresAt ? { checkoutExpiresAt: hosted.expiresAt } : {}),
      },
    };
    // The existing unique idempotency constraint and provider outbox key protect
    // duplicate calls. Ignore conflicts rather than resetting a sent row/attempts.
    let queued = await db.from("conference_email_outbox").upsert(row, { onConflict: "idempotency_key", ignoreDuplicates: true });
    if (queued.error) queued = await db.from("conference_email_outbox").upsert(row, { onConflict: "idempotency_key", ignoreDuplicates: true });
    if (queued.error) return false;
    // The scheduler registers its own request-lifetime promise; don't hold the
    // customer on a successful checkout while the email provider responds.
    try { void schedule(key).catch(() => undefined); } catch { /* the outbox stays pending for retry */ }
    return true;
  } catch { return false; }
}

/** Recheck the precise payment and registration immediately before each delivery,
 * including Worker retries. A stale event is cancelled, not sent late. */
export async function hostedPaymentEmailEligibility(db: SupabaseClient, row: {
  conference_edition_id: string; recipient_email: string; template_data?: Record<string, unknown> | null;
}, now = new Date()): Promise<"send" | "cancel"> {
  const data = row.template_data || {};
  const { registrationId, paymentId, hostedProvider, hostedOrderId, hostedSessionId, checkoutExpiresAt } = data;
  if (typeof registrationId !== "string" || typeof paymentId !== "string" || typeof hostedOrderId !== "string"
    || typeof hostedSessionId !== "string" || !["dodo", "federal_omniware"].includes(String(hostedProvider))) return "cancel";
  if (checkoutExpiresAt !== undefined && (typeof checkoutExpiresAt !== "string" || !Number.isFinite(Date.parse(checkoutExpiresAt)) || Date.parse(checkoutExpiresAt) <= now.getTime())) return "cancel";
  const reg = await db.from("conference_registrations").select("id,amount_due,currency,attendee_snapshot,registration_number")
    .eq("id", registrationId).eq("conference_edition_id", row.conference_edition_id)
    .eq("payment_status", "awaiting_payment").eq("registration_status", "pending").maybeSingle();
  if (reg.error) throw new Error("Unable to verify pending website registration before email");
  if (!reg.data || reg.data.registration_number !== data.registrationNumber || Number(reg.data.amount_due) !== Number(data.amount)
    || reg.data.currency !== data.currency || String(reg.data.attendee_snapshot?.email || "").trim().toLowerCase() !== row.recipient_email.trim().toLowerCase()) return "cancel";
  const payment = await db.from("conference_payments").select("id,metadata,amount,currency").eq("id", paymentId)
    .eq("registration_id", registrationId).eq("provider", hostedProvider).eq("provider_checkout_id", hostedOrderId).eq("status", "pending").maybeSingle();
  if (payment.error) throw new Error("Unable to verify pending website payment before email");
  if (!payment.data || payment.data.metadata?.hosted_session_id !== hostedSessionId || payment.data.metadata?.hosted_billing_currency !== data.billingCurrency
    || Number(payment.data.amount) !== Number(data.amount) || payment.data.currency !== data.currency) return "cancel";
  return "send";
}
