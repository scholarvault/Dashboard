// ScholarVault v2 3d309c4. Retain the public API contract.
/* eslint-disable @typescript-eslint/no-explicit-any -- Supabase payloads are validated at this boundary. */

import { NextResponse } from "../shim/next-server";
import { auth } from "../shim/clerk";
import { supabaseAdmin } from "../shim/supabase-admin";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/** Urgent outranks gold, gold outranks neutral. Unknown tones sort last. */
const TONE_RANK: Record<string, number> = { urgent: 0, gold: 1, neutral: 2 };

/**
 * Roles that run an edition. A reviewer is a participant, not staff, so a
 * reviewer still receives user-facing announcements.
 */
const ORGANIZER_ROLES = ["chair", "organizer", "certificate_manager"];

const CLIENT_EVENTS = ["dismiss", "click"] as const;

/**
 * Banners the signed-in user is allowed to see right now.
 *
 * Targeting is resolved here, on the server, so a client can never widen its
 * own audience. A banner is visible when it is active, inside its time window,
 * its audience matches this user, and this user has not dismissed it.
 *
 * Exactly one banner is returned: the highest-priority live one. A strip can
 * only show one at a time, so choosing here keeps the order explicit instead
 * of letting whichever row happened to be created last win.
 */
export async function GET() {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ banners: [] });

  const { data: banners, error } = await supabaseAdmin
    .from("conference_banners")
    .select("id, conference_edition_id, title, body, action_label, action_url, tone, audience, target_user_id, starts_at, ends_at, dismissible, created_at")
    .eq("is_active", true)
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) {
    // A missing table must not break the shell; the banner is optional chrome.
    if (error.code === "42P01") return NextResponse.json({ banners: [] });
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // The time window is filtered here rather than in a PostgREST `or` string,
  // so an ISO timestamp never has to survive query-string parsing.
  const nowMs = Date.now();
  const live = (banners || []).filter((banner: any) => {
    const startsAt = banner.starts_at ? new Date(banner.starts_at).getTime() : 0;
    const endsAt = banner.ends_at ? new Date(banner.ends_at).getTime() : null;
    return startsAt <= nowMs && (endsAt === null || endsAt > nowMs);
  });

  if (live.length === 0) return NextResponse.json({ banners: [] });

  // Dismissals live in the database, not in the browser, so closing a banner on
  // one device closes it everywhere. A missing table must not break the shell:
  // without it every live banner is simply still eligible.
  const { data: dismissals } = await supabaseAdmin
    .from("conference_banner_events")
    .select("banner_id")
    .eq("user_id", userId)
    .eq("event_type", "dismiss");

  const dismissed = new Set((dismissals || []).map((row: any) => row.banner_id));

  const needsRegistrations = live.some(
    (banner: any) =>
      banner.audience === "edition_registrants" || banner.audience === "edition_paid",
  );

  let registrations: any[] = [];
  if (needsRegistrations) {
    const { data } = await supabaseAdmin
      .from("conference_registrations")
      .select("conference_edition_id, payment_status, registration_status")
      .eq("user_id", userId)
      .eq("registration_status", "confirmed");
    registrations = data || [];
  }

  // Staff do not need user-facing announcements, so a banner can opt out of
  // reaching them. Checked only when such a banner is live, so the common case
  // costs no extra query.
  const needsOrganizerCheck = live.some(
    (banner: any) => banner.audience === "all_except_organizers",
  );

  let isOrganizer = false;
  if (needsOrganizerCheck) {
    const { data: memberships } = await supabaseAdmin
      .from("conference_members")
      .select("id")
      .eq("user_id", userId)
      .eq("status", "active")
      .in("role", ORGANIZER_ROLES)
      .limit(1);
    isOrganizer = Boolean(memberships?.length);
  }

  // `live`, not the raw list: an expired banner must never reach the client.
  const visible = live.filter((banner: any) => {
    if (dismissed.has(banner.id)) return false;
    if (banner.audience === "all") return true;
    if (banner.audience === "all_except_organizers") return !isOrganizer;
    if (banner.audience === "user") return banner.target_user_id === userId;

    const scoped = banner.conference_edition_id
      ? registrations.filter((row) => row.conference_edition_id === banner.conference_edition_id)
      : registrations;

    if (banner.audience === "edition_registrants") return scoped.length > 0;
    if (banner.audience === "edition_paid") {
      return scoped.some((row) => row.payment_status === "paid");
    }
    return false;
  });

  if (visible.length === 0) return NextResponse.json({ banners: [] });

  const [chosen] = [...visible].sort((a: any, b: any) => {
    const byTone = (TONE_RANK[a.tone] ?? 3) - (TONE_RANK[b.tone] ?? 3);
    if (byTone !== 0) return byTone;
    return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
  });

  // One impression row per user per banner, so "did anyone see it" is answerable
  // without writing a row on every page load.
  await supabaseAdmin
    .from("conference_banner_events")
    .upsert(
      { banner_id: chosen.id, user_id: userId, event_type: "impression" },
      { onConflict: "banner_id,user_id,event_type", ignoreDuplicates: true },
    );

  return NextResponse.json({ banners: [chosen] });
}

/**
 * Records a dismissal or a click. A dismissal is refused for a banner that is
 * not dismissible, so an urgent notice cannot be closed by a crafted request.
 */
export async function POST(request: Request) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: any;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const bannerId = typeof body?.bannerId === "string" ? body.bannerId : "";
  const eventType = typeof body?.eventType === "string" ? body.eventType : "";

  if (!bannerId) return NextResponse.json({ error: "bannerId is required" }, { status: 400 });
  if (!(CLIENT_EVENTS as readonly string[]).includes(eventType)) {
    return NextResponse.json({ error: "Unknown event type" }, { status: 400 });
  }

  const { data: banner, error: bannerError } = await supabaseAdmin
    .from("conference_banners")
    .select("id, dismissible")
    .eq("id", bannerId)
    .maybeSingle();

  if (bannerError) {
    if (bannerError.code === "42P01") return NextResponse.json({ ok: true, recorded: false });
    return NextResponse.json({ error: bannerError.message }, { status: 500 });
  }
  if (!banner) return NextResponse.json({ error: "Banner not found" }, { status: 404 });

  if (eventType === "dismiss" && !banner.dismissible) {
    return NextResponse.json({ error: "This announcement cannot be dismissed" }, { status: 409 });
  }

  const { error } = await supabaseAdmin
    .from("conference_banner_events")
    .upsert(
      { banner_id: bannerId, user_id: userId, event_type: eventType },
      { onConflict: "banner_id,user_id,event_type", ignoreDuplicates: true },
    );

  if (error) {
    // A missing table must not turn a dismissal into a visible error.
    if (error.code === "42P01") return NextResponse.json({ ok: true, recorded: false });
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, recorded: true });
}
