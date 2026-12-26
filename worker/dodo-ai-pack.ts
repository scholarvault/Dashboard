/** Strict evidence for a newly sold, one-time AI credit pack. This is only
 * used after the provider's Standard Webhooks signature has been verified.
 * A signed event must match the actual, server-created checkout attempt. */
type ObjectRecord = Record<string, unknown>;
const obj = (value: unknown): ObjectRecord => (
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as ObjectRecord : {}
);
export const AI_PACK_ATTEMPT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAYMENT_ID = /^pay_[A-Za-z0-9]{10,100}$/;
const SESSION_ID = /^cks_[A-Za-z0-9]{10,100}$/;
type Pack = { productId?: string; offer: { id: string; credits: number; currency: string; price: number } };

export function matchAiPackPayment(raw: unknown, pack: Pack, tracked: unknown, mode: string | undefined): boolean {
  const p = obj(raw), a = obj(tracked), m = obj(p.metadata), customer = obj(p.customer);
  const { productId, offer } = pack;
  if (!productId || (mode !== "live" && mode !== "test") || a.environment !== mode) return false;
  if (p.status !== "succeeded" || typeof p.payment_id !== "string" || !PAYMENT_ID.test(p.payment_id)
      || typeof p.checkout_session_id !== "string" || !SESSION_ID.test(p.checkout_session_id)
      || p.checkout_session_id !== a.checkout_session_id) return false;
  if (typeof m.attempt_id !== "string" || !AI_PACK_ATTEMPT_ID.test(m.attempt_id) || m.attempt_id !== a.id
      || m.catalog !== "ai-v2" || typeof m.user_id !== "string" || !m.user_id || m.user_id !== a.user_id
      || m.pack !== offer.id || a.checkout_group !== "pack:" + offer.id
      || m.credits !== String(offer.credits) || a.product_id !== productId) return false;
  if (offer.currency !== "INR" && offer.currency !== "USD") return false;
  if (m.currency !== offer.currency || a.currency !== offer.currency || p.currency !== offer.currency) return false;
  if (typeof customer.email !== "string" || typeof a.email !== "string"
      || customer.email.trim().toLowerCase() !== a.email.trim().toLowerCase()) return false;
  // The checkout fixes a one-time product, one quantity, no add-ons/discounts.
  if (!Array.isArray(p.product_cart) || p.product_cart.length !== 1) return false;
  const item = obj(p.product_cart[0]);
  if (item.product_id !== productId || item.quantity !== 1
      || (Array.isArray(item.addons) && item.addons.length !== 0)
      || (p.product_id != null && p.product_id !== productId)
      || p.subscription_id || p.is_multi_subscription === true || p.includes_usage === true
      || p.is_update_payment_method === true || p.refund_status || p.discount_id
      || (Array.isArray(p.discounts) && p.discounts.length > 0)
      || (Array.isArray(p.refunds) && p.refunds.some(r => obj(r).status === "succeeded"))
      || (Array.isArray(p.disputes) && p.disputes.length > 0)) return false;
  // Provider total includes tax. Unknown/missing tax is not zero. No FX
  // guesses: packs are fixed INR/USD prices and the checkout disallows switching.
  const total = p.total_amount, tax = p.tax;
  const expected = Math.round(offer.price * 100);
  return typeof total === "number" && Number.isSafeInteger(total)
      && typeof tax === "number" && Number.isSafeInteger(tax) && tax >= 0
      && total > tax && total - tax === expected && a.amount_minor === expected;
}
