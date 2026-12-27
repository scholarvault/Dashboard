// ScholarVault v2 3d309c4. Retain the public API contract.
import { NextResponse } from "../shim/next-server";
import { supabaseAdmin } from "../shim/supabase-admin";

function escapeXml(value: unknown) {
  return String(value ?? "").replace(/[<>&"']/g, (character) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[character] || character);
}

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: CORS_HEADERS,
  });
}

export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  // Single joined query instead of two sequential queries (saves ~500ms network round-trip)
  const { data: row } = await supabaseAdmin
    .from("conference_editions")
    .select("id,name,slug,scvs:conference_scvs_profiles(automated_score,assessment_status,expert_status,badge_level,public_summary,assessed_at,expert_reviewed_at)")
    .eq("slug", slug)
    .maybeSingle();
  const edition = row ? { id: row.id, name: row.name, slug: row.slug } : null;
  const profile = Array.isArray(row?.scvs) ? row.scvs[0] : row?.scvs;
  if (!edition) return NextResponse.json({ error: "Conference not found" }, { status: 404, headers: { ...CORS_HEADERS, "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=3600" } });
  if (!profile || profile.assessment_status !== "assessed") return NextResponse.json({ error: "SCVS assessment is not public yet" }, { status: 404, headers: { ...CORS_HEADERS, "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=3600" } });
  const verified = profile.expert_status === "verified";
  const payload = { conference: { name: edition.name, slug: edition.slug }, state: verified ? "verified" : "assessed", label: verified ? "SCVS Verified" : "SCVS Assessed", score: Math.round(Number(profile.automated_score || 0)), badgeLevel: profile.badge_level, summary: profile.public_summary, assessedAt: profile.assessed_at, expertReviewedAt: verified ? profile.expert_reviewed_at : null, verificationUrl: `/verify/conference-trust/${edition.slug}` };
  const url = new URL(request.url);
  if (url.searchParams.get("format") !== "svg") {
    return NextResponse.json(payload, {
      headers: {
        ...CORS_HEADERS,
        "Cache-Control": "public, max-age=300, s-maxage=300, stale-while-revalidate=3600",
      },
    });
  }
  const compact = url.searchParams.get("variant") === "compact";
  const dark = url.searchParams.get("variant") === "dark";
  const width = compact ? 210 : 310;
  const bg = dark ? "#101827" : "#ffffff";
  const fg = dark ? "#ffffff" : "#101827";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="64" viewBox="0 0 ${width} 64" role="img" aria-label="${escapeXml(payload.label)} ${payload.score} out of 100"><rect width="100%" height="100%" rx="14" fill="${bg}" stroke="#18a999"/><circle cx="32" cy="32" r="19" fill="#dff8f3"/><path d="M32 19l11 4v8c0 8-5 13-11 16-6-3-11-8-11-16v-8l11-4zm-5 13l4 4 7-8" fill="none" stroke="#0f8d80" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><text x="60" y="28" font-family="Arial,sans-serif" font-size="13" font-weight="700" fill="${fg}">${escapeXml(payload.label)}</text><text x="60" y="46" font-family="Arial,sans-serif" font-size="15" font-weight="800" fill="#0f8d80">${payload.score}/100${compact ? "" : ` · ${escapeXml(profile.badge_level)}`}</text></svg>`;
  return new Response(svg, {
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "image/svg+xml",
      "Cache-Control": "public, max-age=300, s-maxage=300, stale-while-revalidate=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
