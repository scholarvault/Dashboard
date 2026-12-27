import { countryOption } from "../countries";

export type BillingCurrency = "INR" | "USD" | "MYR";
export type LedgerCurrency = "INR" | "USD";

/**
 * The conference fee catalogue is INR/USD. Malaysia alone has an approved adaptive MYR checkout.
 * This is a routing choice, not an FX calculator or automatic regional price list.
 */
export function billingForCountry(country: unknown, preferUsd = false): BillingCurrency {
  const code = countryOption(country)?.value;
  return code === "IN" ? "INR" : code === "MY" && !preferUsd ? "MYR" : "USD";
}

export function ledgerForBilling(billing: BillingCurrency): LedgerCurrency {
  return billing === "MYR" ? "USD" : billing;
}

/** A convenience suggestion only, never geolocation. The attendee can correct it before payment. */
export function suggestBillingCountry(timeZone: string, locales: readonly string[]) {
  const timezoneCountry: Record<string, string> = {
    "Asia/Kolkata": "IN", "Asia/Calcutta": "IN",
    "Asia/Kuala_Lumpur": "MY", "Asia/Kuching": "MY",
    "Asia/Singapore": "SG", "Europe/London": "GB",
  };
  const fromZone = countryOption(timezoneCountry[timeZone]);
  if (fromZone) return fromZone;
  for (const locale of locales) {
    try {
      // Don't maximize language-only locales into assumed countries.
      const region = new Intl.Locale(locale).region;
      const option = countryOption(region);
      if (option) return option;
    } catch { /* Invalid/nonstandard locale; attendee selects the country. */ }
  }
  return null;
}

export function initialBillingCountry() {
  try {
    return suggestBillingCountry(Intl.DateTimeFormat().resolvedOptions().timeZone ?? "",
      typeof navigator === "undefined" ? [] : navigator.languages?.length ? navigator.languages : [navigator.language]);
  } catch { return null; }
}

export function billingMethodText(billing: BillingCurrency) {
  if (billing === "INR") return { title: "Pay in Indian rupees (INR)", detail: "Domestic payment via Federal Bank. Prices are the listed INR conference fees." };
  if (billing === "MYR") return { title: "Pay in Malaysian ringgit (MYR)", detail: "See estimated ringgit prices where available. Dodo confirms the final amount at checkout." };
  return { title: "International card payment (USD)", detail: "Available to international attendees. Your bank may convert the USD charge to your local currency." };
}
