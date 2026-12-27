/** Read-only Dodo checkout preview. A quote is never a payment or an FX rate. */
export type MalaysiaQuote = { currency: "MYR"; baseUsd: number; totalMinor: number; taxMinor: number | null };
type Product = { productId: string; amount: number };
const minor = (x: unknown): x is number => typeof x === "number" && Number.isSafeInteger(x) && x >= 0;
/** Verify the actual merchant catalogue first. In live adaptive previews,
 * Dodo's `og_price` contains the converted amount even when `og_currency`
 * says USD. It is not a trustworthy field for verifying the USD base price. */
export function verifyQuoteProduct(value: unknown, expected: Product): boolean {
  if (!value || typeof value !== "object") return false;
  const p = value as Record<string, any>, price = p.price;
  const baseMinor = Math.round(expected.amount * 100);
  return p.product_id === expected.productId && p.is_recurring === false &&
    price?.type === "one_time_price" && price.currency === "USD" &&
    Number.isSafeInteger(baseMinor) && baseMinor > 0 && price.price === baseMinor &&
    price.discount === 0 && (price.discount_bps == null || price.discount_bps === 0) &&
    price.purchasing_power_parity === false && price.pay_what_you_want === false;
}
export function parseMalaysiaQuote(value: unknown, product: Product, providerProduct: unknown): MalaysiaQuote | null {
  if (!verifyQuoteProduct(providerProduct, product)) return null;
  if (!value || typeof value !== "object") return null;
  const p = value as Record<string, any>, c = p.product_cart;
  const expected = Math.round(product.amount * 100);
  // Refuse a quote if adaptive currency is disabled or the provider catalogue
  // diverges from our registered USD fee. Never create a session to price a pass.
  if (p.currency !== "MYR" || p.billing_country !== "MY" || p.is_byop === true || !Number.isSafeInteger(expected) || expected <= 0 ||
      !Array.isArray(c) || c.length !== 1 || c[0]?.product_id !== product.productId || c[0]?.quantity !== 1 ||
      c[0]?.og_currency !== "USD" || !minor(c[0]?.og_price) || c[0]?.og_price <= 0 || c[0]?.currency !== "MYR" || c[0]?.is_subscription !== false || c[0]?.is_usage_based === true || c[0]?.addons?.length ||
      !minor(p.total_price) || !minor(p.current_breakup?.total_amount) || p.total_price !== p.current_breakup.total_amount || p.total_price <= 0) return null;
  if (typeof p.current_breakup.discount === "number" && p.current_breakup.discount !== 0) return null;
  const tax = p.current_breakup.tax;
  if (tax != null && (!minor(tax) || tax >= p.total_price)) return null;
  return { currency: "MYR", baseUsd: product.amount, totalMinor: p.total_price, taxMinor: tax ?? null };
}
