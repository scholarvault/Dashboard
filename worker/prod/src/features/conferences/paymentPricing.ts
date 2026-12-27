// Ported from the production app (ScholarVault Web App v2) on 12 Dec 2026. Keep in step with it.
// @ts-nocheck
import { DODO_PRODUCTS } from "../../lib/dodoProductCatalog";

export type ConferenceCurrency = "INR" | "USD";

export type ProductPrice = {
  productId: string;
  amount: number;
  currency: ConferenceCurrency;
};

type PaymentConfig = {
  dodo_product_id?: string;
  dodo_products?: Record<
    string,
    { product_id?: string; productId?: string; amount?: number }
  >;
  gold?: {
    dodo_product_id?: string;
    product_id?: string;
    productId?: string;
    amount?: number;
  };
};

type RegistrationCategory = {
  code?: string | null;
  amount?: number | string | null;
  currency?: string | null;
  payment_config?: PaymentConfig | null;
};

const knownConferenceProducts = DODO_PRODUCTS.conferenceRegistration.standard;
const knownGoldBundles = DODO_PRODUCTS.conferenceRegistration.goldBundle;

function normaliseCurrency(value: unknown): ConferenceCurrency | null {
  const currency = String(value || "")
    .trim()
    .toUpperCase();
  return currency === "INR" || currency === "USD" ? currency : null;
}

function categoryKey(value: unknown) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replaceAll("-", "_")
    .replaceAll("/", "_")
    .replaceAll(" ", "_")
    .replace(/_(inr|usd)$/, "");
}

/**
 * Resolves a category's configured product. New editions should store
 * `payment_config.dodo_products[INR|USD]`; the catalog fallback is retained
 * only for the existing, approved ScholarVault conference categories.
 */
export function conferenceProductPrice(
  category: RegistrationCategory,
  currencyInput: unknown,
): ProductPrice | null {
  const currency = normaliseCurrency(currencyInput);
  if (!currency) return null;
  const configured = category.payment_config?.dodo_products?.[currency];
  const configuredProductId = String(
    configured?.product_id || configured?.productId || "",
  ).trim();
  const configuredAmount = Number(configured?.amount);
  if (
    configuredProductId &&
    Number.isFinite(configuredAmount) &&
    configuredAmount > 0
  ) {
    return {
      productId: configuredProductId,
      amount: configuredAmount,
      currency,
    };
  }

  const categoryCurrency = normaliseCurrency(category.currency);
  const legacyProductId = String(
    category.payment_config?.dodo_product_id || "",
  ).trim();
  const legacyAmount = Number(category.amount);
  if (
    legacyProductId &&
    categoryCurrency === currency &&
    Number.isFinite(legacyAmount) &&
    legacyAmount > 0
  ) {
    return { productId: legacyProductId, amount: legacyAmount, currency };
  }

  const key = categoryKey(
    category.code,
  ) as keyof typeof knownConferenceProducts.INR;
  const catalogEntry = knownConferenceProducts[currency]?.[key];
  if (catalogEntry)
    return {
      productId: catalogEntry.productId,
      amount: catalogEntry.amount,
      currency,
    };
  return null;
}

export function availableConferenceCurrencies(
  category: RegistrationCategory,
): ConferenceCurrency[] {
  const currencies: ConferenceCurrency[] = [];
  for (const currency of ["INR", "USD"] as const) {
    if (conferenceProductPrice(category, currency)) currencies.push(currency);
  }
  return currencies;
}

export function isConferenceCurrency(
  value: unknown,
): value is ConferenceCurrency {
  return normaliseCurrency(value) !== null;
}

/**
 * Historical price resolver: preserve held registrations and webhook reconciliation.
 * New member discounts must go through conferenceMemberPrice instead.
 */
export function conferenceGoldPrice(
  category: RegistrationCategory,
  currencyInput?: unknown,
): ProductPrice | null {
  const gold = category.payment_config?.gold;
  const productId = String(
    gold?.dodo_product_id || gold?.product_id || gold?.productId || "",
  ).trim();
  const amount = Number(gold?.amount);
  const currency = normaliseCurrency(currencyInput || category.currency);
  if (productId && currency && Number.isFinite(amount) && amount > 0)
    return { productId, amount, currency };
  if (!currency) return null;
  const key = categoryKey(category.code) as keyof typeof knownGoldBundles.INR;
  const catalog = knownGoldBundles[currency] as Partial<
    Record<typeof key, { productId: string; amount: number }>
  >;
  const entry = catalog?.[key];
  return entry ? { ...entry, currency } : null;
}

/** New registrations offer the existing INR member discount only. USD and MYR
 * are sold at their standard USD ledger price. Do not change the historical
 * Gold catalog or the checkout of an already-held registration. */
export function conferenceMemberPrice(
  category: RegistrationCategory,
  currencyInput: unknown,
  goldMember: boolean,
): ProductPrice | null {
  return goldMember && normaliseCurrency(currencyInput || category.currency) === "INR"
    ? conferenceGoldPrice(category, "INR")
    : null;
}

export const CONFERENCE_GOLD_BUNDLE_UNAVAILABLE =
  "The conference Gold bundle is no longer available. Existing Gold members receive eligible member pricing automatically.";
