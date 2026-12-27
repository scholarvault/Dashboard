import DodoPayments from "dodopayments";
import { NextRequest, NextResponse } from "../shim/next-server";
import { scope } from "../shim/context";
import { supabaseAdmin } from "../shim/supabase-admin";
import { conferenceGoldPrice, conferenceProductPrice } from "../src/features/conferences/paymentPricing";
import { resolveConferenceDodoConfig } from "../../conference-dodo-config";
import { parseMalaysiaQuote, verifyQuoteProduct, type MalaysiaQuote } from "../../conference-local-quote";

type QuoteEntry = { standard?: MalaysiaQuote; gold?: MalaysiaQuote };
type Payload = { country: "MY"; quotedAt: string; categories: Record<string, QuoteEntry> };
const TTL = 5 * 60_000;
let cached: { expires: number; data: Payload } | undefined;
let inFlight: Promise<Payload> | undefined;
const reply = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });

/** Only the already-supported Malaysian payment route, with no personal data,
 * no arbitrary product IDs and no checkout creation. Expand after settlement QA. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (slug !== "svacs-2027" || new URL(request.url).searchParams.get("country") !== "MY") return reply({ error: "Local price preview is unavailable." }, 404);
  const config = resolveConferenceDodoConfig(scope().env);
  if (!config || config.environment !== "live_mode") return reply({ error: "Local price preview is unavailable." }, 503);
  if (cached && cached.expires > Date.now()) return reply(cached.data);
  if (!inFlight) {
    inFlight = (async (): Promise<Payload> => {
      const { data: edition, error } = await supabaseAdmin.from("conference_editions")
        .select("id,status,registration_opens_at,registration_closes_at,categories:conference_registration_categories(id,code,amount,currency,payment_config,is_active,opens_at,closes_at)")
        .eq("slug", slug).maybeSingle();
      const now = Date.now();
      if (error || !edition || !["published","submission_open","registration_open","live"].includes(edition.status) ||
          (edition.registration_opens_at && Date.parse(edition.registration_opens_at) > now) || (edition.registration_closes_at && Date.parse(edition.registration_closes_at) < now)) throw new Error("Registration unavailable");
      const categories: Record<string, QuoteEntry> = {};
      const client = new DodoPayments({ bearerToken: config.key, environment: config.environment, timeout: 6000, maxRetries: 0 });
      const eligible = (edition.categories ?? []).filter(c => c.is_active && c.currency === "USD" && (!c.opens_at || Date.parse(c.opens_at) <= now) && (!c.closes_at || Date.parse(c.closes_at) >= now)).slice(0, 8);
      // Read-only price previews, bounded to known active categories. No tax IDs,
      // email, names, customer IDs, checkout sessions, or registration mutation.
      await Promise.all(eligible.map(async category => {
        const entry: QuoteEntry = {};
        for (const [tier, product] of [["standard", conferenceProductPrice(category, "USD")], ["gold", conferenceGoldPrice(category, "USD")]] as const) {
          if (!product) continue;
          try {
            const providerProduct = await client.products.retrieve(product.productId);
            if (!verifyQuoteProduct(providerProduct, product)) continue;
            const result = await client.checkoutSessions.preview({ product_cart: [{ product_id: product.productId, quantity: 1 }], billing_address: { country: "MY" }, billing_currency: "MYR" });
            const quote = parseMalaysiaQuote(result, product, providerProduct);
            if (quote) entry[tier] = quote;
          } catch { /* A missing quote never blocks the existing checkout. */ }
        }
        if (entry.standard || entry.gold) categories[category.id] = entry;
      }));
      const data: Payload = { country: "MY", quotedAt: new Date().toISOString(), categories };
      cached = { data, expires: Date.now() + (Object.keys(categories).length ? TTL : 60_000) };
      return data;
    })().finally(() => { inFlight = undefined; });
  }
  try { return reply(await inFlight); } catch { return reply({ error: "Local price preview is unavailable." }, 503); }
}
