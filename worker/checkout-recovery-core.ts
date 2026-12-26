/** Pure state classification, consent and template helpers; exercised without providers. */
export const RECOVERY_APP= "https://app.scholarvault.in";
/** A production rollout must explicitly opt in a pilot inbox or global recipient cohort. */
export function recoveryCohortAllowed(email:unknown,pilot:unknown,global:unknown) {
  if(typeof email!=="string"||!email.trim())return false;
  return global==="true"||(typeof pilot==="string"&&pilot.split(",").some(x=>x.trim().toLowerCase()===email.trim().toLowerCase()));
}
export type CheckoutStatus = "initiated" | "checkout_open" | "processing" | "abandoned" | "failed" | "paid" | "recovered";
export type ProviderSession = { id?: string; customer_email?: string | null; payment_id?: string | null; payment_status?: string | null };
export type CheckoutObservation = { status: "abandoned" | "failed" | "processing" | "paid"; suppress?: boolean };
/** GET /checkouts/{id}, not a browser close signal. Unknown states cannot trigger reminders. */
export function classifyCheckout(session: ProviderSession): CheckoutObservation | null {
  switch (session.payment_status) {
    case "succeeded": return session.payment_id ? { status: "paid" } : null;
    case "failed": return session.payment_id ? { status: "failed" } : null;
    case "cancelled": return { status: "failed", suppress: true };
    case null: return session.payment_id ? { status: "processing" } : session.payment_id===null?{ status: "abandoned" }:null;
    case "processing": case "requires_customer_action": case "requires_merchant_action": case "requires_payment_method":
    case "requires_confirmation": case "requires_capture": case "partially_captured": case "partially_captured_and_capturable":
      return { status: "processing" };
    default: return null;
  }
}
export type Prefs = Record<string, unknown>;
/** Recovery is an optional sales reminder. Explicit recovery/marketing and global email opt-outs win. */
export function emailRecoveryAllowed(p: Prefs) {
  return p.email === true && p.marketing !== false && p.checkout_recovery !== false && (p.checkout_recovery === true || p.marketing === true);
}
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c] ?? c));
/** No hosted checkout/session URL in notices. Users return signed in to the app, review the offer and explicitly continue. */
export function recoveryEmail(product: string, status: CheckoutStatus) {
  const subject = "Complete your ScholarVault " + product + " checkout";
  const message = status === "failed" ? "Your payment was not completed. You can review your plan and try again whenever you are ready."
    : "You started checkout but did not complete it. You can continue whenever you are ready.";
  const next = RECOVERY_APP + "/research/plan", settings = RECOVERY_APP + "/research/settings#notifications";
  const html = '<!doctype html><html lang="en"><body style="margin:0;padding:24px 12px;background:#f5f3ee;color:#242321;font-family:Arial,sans-serif">' +
    '<div style="max-width:540px;margin:auto;background:#fff;border:1px solid #e5e1d7;border-radius:12px;padding:28px">' +
    '<p style="margin:0 0 20px;font-size:18px;font-weight:700;color:#29261f">ScholarVault</p>' +
    '<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3">Complete your ' + escapeHtml(product) + ' checkout</h1>' +
    '<p style="font-size:15px;line-height:1.6;margin:0 0 22px">' + message + '</p>' +
    '<p style="margin:0 0 26px"><a href="' + next + '" style="display:inline-block;background:#29261f;color:#fff;text-decoration:none;border-radius:8px;padding:13px 22px;font-weight:700">Continue checkout</a></p>' +
    '<p style="font-size:12px;line-height:1.6;color:#69645b;border-top:1px solid #eee;padding-top:18px">You received this reminder because you started checkout. <a href="' + settings + '" style="color:#69645b">Manage reminder preferences</a>.</p>' +
    '</div></body></html>';
  return { subject, html, text: message + "\n\nContinue checkout: " + next + "\nManage reminder preferences: " + settings };
}
