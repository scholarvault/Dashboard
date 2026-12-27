import { useQuery } from "@tanstack/react-query";
import type { BillingCurrency } from "./registration-billing-country";
export type LocalQuote = { currency: "MYR"; baseUsd: number; totalMinor: number; taxMinor: number | null };
type PriceMap = Record<string, { standard?: LocalQuote; gold?: LocalQuote }>;
export function useLocalRegistrationPrice(slug: string, billing: BillingCurrency, enabled = true) {
  const query = useQuery({
    queryKey: ["conference-local-price", slug, billing],
    enabled: enabled && slug === "svacs-2027" && billing === "MYR",
    retry: false, staleTime: 5 * 60_000, refetchInterval: 5 * 60_000,
    queryFn: async ({ signal }) => {
      const response = await fetch(`/api/conferences/${encodeURIComponent(slug)}/local-price?country=MY`, { signal, cache: "no-store" });
      if (!response.ok) throw new Error("Local prices unavailable");
      const result = await response.json() as { country?: string; categories?: PriceMap };
      if (result.country !== "MY") throw new Error("Local prices unavailable");
      return result.categories ?? {};
    },
  });
  function quote(id: string | undefined, base: number, gold = false): LocalQuote | undefined {
    if (!enabled || billing !== "MYR" || !id) return;
    const value = query.data?.[id]?.[gold ? "gold" : "standard"];
    if (value?.currency === "MYR" && Math.round(value.baseUsd * 100) === Math.round(base * 100) && Number.isSafeInteger(value.totalMinor) && value.totalMinor > 0) return value;
  }
  return { quote, loading: enabled && billing === "MYR" && query.isFetching, hasQuotes: Object.keys(query.data ?? {}).length > 0 };
}
export function formatLocalQuote(q: LocalQuote) {
  return `RM ${new Intl.NumberFormat("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(q.totalMinor / 100)}`;
}
