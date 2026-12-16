// Ported from the production app (ScholarVault Web App v2) on 12 Dec 2026. Keep in step with it.
// @ts-nocheck
export const DODO_PRODUCTS = {
  gold: {
    INR: {
      monthly: "pdt_0NZmRYTQZ0gA4wAsdjQNF",
      yearly: "pdt_0NZmTi73MbQiAGWw0d4n7",
    },
    USD: {
      monthly: "pdt_0NdcqLfwNlqhdnM0UvDfp",
      yearly: "pdt_0NdcqUpMQHAQqdX6RZUVK",
    },
  },
  conferenceRegistration: {
    standard: {
      INR: {
        student_scholar: {
          productId: "pdt_0Nd5kUGj8inKqSbyRdiVK",
          amount: 2500,
        },
        faculty_researcher: {
          productId: "pdt_0Nd5kYgKTGfwBr2VCG9Y9",
          amount: 4999,
        },
        listener: { productId: "pdt_0Nd5khVR6xzYWKMn2CiPn", amount: 1999 },
        co_author: { productId: "pdt_0Nd5kme4fOVnzmFhWGdfD", amount: 2200 },
        industry_professional: {
          productId: "pdt_0NdOa8jMzPhic3qfAjnHK",
          amount: 9999,
        },
      },
      USD: {
        student_scholar: {
          productId: "pdt_0Nd5mroA8YckMQG8DFVpq",
          amount: 129,
        },
        faculty_researcher: {
          productId: "pdt_0Nd5mvbsjDzSK9eeKrn95",
          amount: 199,
        },
        listener: { productId: "pdt_0Nd5oPQ5Pg5BpH35V79ry", amount: 99 },
        co_author: { productId: "pdt_0Nd5oUQJh9bYUQYMFtlaL", amount: 79 },
        industry_professional: {
          productId: "pdt_0NdOaDcqj1rebfVwnjkEE",
          amount: 397,
        },
      },
    },
    goldBundle: {
      INR: {
        student_scholar: {
          productId: "pdt_0NktzipPieGGhenWMfEbG",
          amount: 2399,
        },
        faculty_researcher: {
          productId: "pdt_0NkuFzG5ACHH12JcBPd43",
          amount: 4898,
        },
        listener: { productId: "pdt_0NkuFovuFq7zT0LLFyIUO", amount: 1898 },
        co_author: { productId: "pdt_0NkuFtTu7DlmSSxA52anH", amount: 2099 },
        industry_professional: {
          productId: "pdt_0NkuH1drtSHd0oqCRjIsa",
          amount: 9898,
        },
      },
      USD: {
        student_scholar: {
          productId: "pdt_0Nku0BduIVjuNwudshlhg",
          amount: 109,
        },
      },
    },
  },
} as const;
export type GoldPlanKey = "gold_monthly" | "gold_yearly";
export type CreditPackKey = "starter" | "growth" | "scale";
export type DodoCurrency = "INR" | "USD";

export type GoldProduct = {
  kind: "gold";
  plan: GoldPlanKey;
  period: "monthly" | "yearly";
  currency: DodoCurrency;
  productId: string;
};

export type CreditPackProduct = {
  kind: "credit_pack";
  packId: CreditPackKey;
  credits: number;
  currency: DodoCurrency;
  productId: string;
};

const CREDIT_PACKS: Record<CreditPackKey, { credits: number; env: Record<DodoCurrency, string> }> = {
  starter: { credits: 100, env: { INR: "DODO_SVC_STARTER_INR_PRODUCT_ID", USD: "DODO_SVC_STARTER_USD_PRODUCT_ID" } },
  growth: { credits: 500, env: { INR: "DODO_SVC_GROWTH_INR_PRODUCT_ID", USD: "DODO_SVC_GROWTH_USD_PRODUCT_ID" } },
  scale: { credits: 1200, env: { INR: "DODO_SVC_SCALE_INR_PRODUCT_ID", USD: "DODO_SVC_SCALE_USD_PRODUCT_ID" } },
};

function configuredProductId(envName: string) {
  return process.env[envName]?.trim() || "";
}

export function goldProductId(period: "monthly" | "yearly") {
  const configured =
    period === "yearly"
      ? process.env.DODO_GOLD_YEARLY_PRODUCT_ID
      : process.env.DODO_GOLD_MONTHLY_PRODUCT_ID;
  return configured?.trim() || DODO_PRODUCTS.gold.INR[period];
}
export function goldProduct(plan: GoldPlanKey, currency: DodoCurrency = "INR"): GoldProduct {
  const period = plan === "gold_yearly" ? "yearly" : "monthly";
  const envName = currency === "INR"
    ? period === "yearly" ? "DODO_GOLD_YEARLY_PRODUCT_ID" : "DODO_GOLD_MONTHLY_PRODUCT_ID"
    : period === "yearly" ? "DODO_GOLD_YEARLY_USD_PRODUCT_ID" : "DODO_GOLD_MONTHLY_USD_PRODUCT_ID";
  return {
    kind: "gold",
    plan,
    period,
    currency,
    productId: configuredProductId(envName) || DODO_PRODUCTS.gold[currency][period],
  };
}

export function creditPackProduct(packId: CreditPackKey, currency: DodoCurrency = "INR"): CreditPackProduct | null {
  const pack = CREDIT_PACKS[packId];
  const productId = configuredProductId(pack.env[currency]);
  if (!productId) return null;
  return { kind: "credit_pack", packId, credits: pack.credits, currency, productId };
}

export function listConfiguredCreditPacks(currency: DodoCurrency = "INR") {
  return (Object.keys(CREDIT_PACKS) as CreditPackKey[])
    .map((packId) => creditPackProduct(packId, currency))
    .filter((pack): pack is CreditPackProduct => Boolean(pack));
}

export function resolveDodoBillingProduct(productId: string) {
  const normalized = productId.trim();
  if (!normalized) return null;
  const goldProducts = (["INR", "USD"] as DodoCurrency[]).flatMap((currency) =>
    (["gold_monthly", "gold_yearly"] as GoldPlanKey[]).map((plan) => goldProduct(plan, currency)),
  );
  const packs = (["INR", "USD"] as DodoCurrency[]).flatMap((currency) => listConfiguredCreditPacks(currency));
  return [...goldProducts, ...packs].find((product) => product.productId === normalized) || null;
}

export function goldMonthlyCreditAmount() {
  const configured = Number(process.env.SCHOLARVAULT_GOLD_MONTHLY_CREDITS || 0);
  return Number.isSafeInteger(configured) && configured > 0 ? configured : 0;
}

export function isDodoCheckoutConfigured() {
  const isPreview = process.env.VERCEL_ENV === "preview";
  const apiKey = process.env.DODO_PAYMENTS_API_KEY?.trim();
  if (isPreview) {
    const previewProducts = [
      process.env.DODO_GOLD_MONTHLY_PRODUCT_ID,
      process.env.DODO_GOLD_YEARLY_PRODUCT_ID,
      process.env.DODO_GOLD_MONTHLY_USD_PRODUCT_ID,
      process.env.DODO_GOLD_YEARLY_USD_PRODUCT_ID,
    ];
    return Boolean(apiKey && process.env.DODO_PAYMENTS_ENVIRONMENT !== "live_mode" && previewProducts.every((id) => id?.trim()));
  }
  return Boolean(
    apiKey &&
    goldProductId("monthly") &&
    goldProductId("yearly"),
  );
}
