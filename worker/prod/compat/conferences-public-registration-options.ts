// ScholarVault v2 3d309c4. Retain the public API contract.
import { NextRequest, NextResponse } from "../shim/next-server";
import {
  conferenceGoldPrice,
  conferenceProductPrice,
} from "../src/features/conferences/paymentPricing";
import { appendCors } from "../src/features/conferences/server";
import { supabaseAdmin } from "../shim/supabase-admin";

async function responseFor(request: NextRequest, slug: string) {
  // Single joined query: fetches conference edition and all registration categories at once
  const { data: edition, error } = await supabaseAdmin
    .from("conference_editions")
    .select(`
      id, status, currency, allowed_embed_origins,
      registration_opens_at, registration_closes_at,
      categories:conference_registration_categories(
        id, name, code, participant_type, participation_mode, amount, currency, opens_at, closes_at, payment_config, is_active
      )
    `)
    .eq("slug", slug)
    .maybeSingle();

  if (error || !edition) {
    return NextResponse.json(
      { error: error?.message || "Conference not found" },
      { status: error ? 500 : 404, headers: error ? undefined : { "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=3600" } },
    );
  }

  const rawCategories = Array.isArray(edition.categories) ? edition.categories : [];
  const categories = rawCategories.filter((c: any) => c?.is_active);

  const now = new Date();
  const registrationOpen =
    ["published", "submission_open", "registration_open", "live"].includes(edition.status) &&
    (!edition.registration_opens_at || new Date(edition.registration_opens_at) <= now) &&
    (!edition.registration_closes_at || new Date(edition.registration_closes_at) >= now);

  const safe = (categories || []).map((category: any) => {
    const currency = category.currency || edition.currency;
    const standard = conferenceProductPrice(category, currency);
    const gold = conferenceGoldPrice(category, currency);
    const opensAt = category.opens_at ? new Date(category.opens_at) : null;
    const closesAt = category.closes_at ? new Date(category.closes_at) : null;
    return {
      id: category.id,
      name: category.name,
      code: category.code,
      participant_type: category.participant_type,
      participation_mode: category.participation_mode,
      currency,
      amount: standard?.amount ?? Number(category.amount || 0),
      gold_available: Boolean(gold),
      gold_amount: gold?.amount ?? null,
      registration_open:
        registrationOpen && (!opensAt || opensAt <= now) && (!closesAt || closesAt >= now),
    };
  });

  return appendCors(
    NextResponse.json(
      { registrationOpen, categories: safe },
      {
        headers: {
          "Cache-Control": "public, max-age=300, s-maxage=300, stale-while-revalidate=3600",
        },
      },
    ),
    request.headers.get("origin"),
    edition.allowed_embed_origins || [],
  );
}

// Public, read-only price list. Cloudflare and Vercel cache it without keying on Origin,
// so a copy cached from a request with no Origin used to reach edition sites with no
// Access-Control-Allow-Origin header. A wildcard makes every cached copy usable.
function publicCors(response: Response) {
  response.headers.set("Access-Control-Allow-Origin", "*");
  response.headers.set("Access-Control-Allow-Methods", "GET,OPTIONS");
  response.headers.set("Access-Control-Allow-Headers", "Content-Type, Accept");
  return response;
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return publicCors(await responseFor(request, slug));
}

export async function OPTIONS(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { data: edition } = await supabaseAdmin
    .from("conference_editions")
    .select("allowed_embed_origins")
    .eq("slug", slug)
    .maybeSingle();

  return publicCors(appendCors(
    new NextResponse(null, { status: 204 }),
    request.headers.get("origin"),
    edition?.allowed_embed_origins || [],
  ));
}
