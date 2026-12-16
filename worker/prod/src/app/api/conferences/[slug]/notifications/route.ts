// Ported from the production app (ScholarVault Web App v2) on 12 Dec 2026. Keep in step with it.
// @ts-nocheck
/* eslint-disable @typescript-eslint/no-explicit-any -- Supabase payloads are validated at this boundary. */

import { NextRequest, NextResponse } from "../../../../../../shim/next-server";
import { auth } from "../../../../../../shim/clerk";
import { supabaseAdmin } from "../../../../../../shim/supabase-admin";
import {
  getEditionBySlug,
  userCanManageConference,
} from "../../../../../features/conferences/server";

/**
 * Organizer-facing notification sender.
 *
 * A notification is one row per recipient in `conference_notifications`, so
 * read state stays per person and the bell needs no audience logic at read
 * time. `audience` records how the send was targeted, which is what the
 * organizer sees in the history.
 *
 * Audiences:
 *   user                — the explicit `user_ids` list
 *   all                 — every profile that has a Clerk account
 *   edition_registrants — confirmed registrations for this edition
 *   edition_paid        — confirmed registrations with payment_status = paid
 */

const AUDIENCES = ["user", "all", "edition_registrants", "edition_paid"] as const;
type Audience = (typeof AUDIENCES)[number];

const SEVERITIES = ["info", "warning", "critical"] as const;

async function resolveRecipients(
  audience: Audience,
  editionId: string,
  explicit: string[],
): Promise<{ ids: string[]; error?: string }> {
  if (audience === "user") {
    const ids = Array.from(
      new Set(explicit.map((value) => String(value || "").trim()).filter(Boolean)),
    );
    return { ids };
  }

  if (audience === "all") {
    const { data, error } = await supabaseAdmin
      .from("user_profiles")
      .select("clerk_id")
      .not("clerk_id", "is", null);
    if (error) return { ids: [], error: error.message };
    return {
      ids: Array.from(
        new Set((data || []).map((row: any) => row.clerk_id).filter(Boolean)),
      ),
    };
  }

  const query = supabaseAdmin
    .from("conference_registrations")
    .select("user_id, payment_status, registration_status")
    .eq("conference_edition_id", editionId)
    .eq("registration_status", "confirmed");

  const { data, error } = audience === "edition_paid"
    ? await query.eq("payment_status", "paid")
    : await query;

  if (error) return { ids: [], error: error.message };

  return {
    ids: Array.from(
      new Set(
        (data || [])
          .map((row: any) => row.user_id)
          // Guest checkout rows carry a `guest_…` placeholder, not a Clerk id.
          .filter((id: string | null) => Boolean(id) && !String(id).startsWith("guest_")),
      ),
    ) as string[],
  };
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { slug } = await params;
  const { data: edition } = await getEditionBySlug(slug);
  if (!edition) return NextResponse.json({ error: "Conference not found" }, { status: 404 });

  if (!(await userCanManageConference(userId, edition.id))) {
    return NextResponse.json({ error: "Organizer access required" }, { status: 403 });
  }

  const { data, error } = await supabaseAdmin
    .from("conference_notifications")
    .select("id, user_id, notification_type, audience, severity, title, body, action_url, action_label, dedupe_key, read_at, created_at")
    .eq("conference_edition_id", edition.id)
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ notifications: data || [] });
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { slug } = await params;
  const { data: edition } = await getEditionBySlug(slug);
  if (!edition) return NextResponse.json({ error: "Conference not found" }, { status: 404 });

  if (!(await userCanManageConference(userId, edition.id))) {
    return NextResponse.json({ error: "Organizer access required" }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid notification payload" }, { status: 400 });
  }

  const audience = String(body.audience || "user") as Audience;
  if (!AUDIENCES.includes(audience)) {
    return NextResponse.json({ error: "Unknown audience" }, { status: 400 });
  }

  const title = String(body.title || "").trim();
  if (!title) return NextResponse.json({ error: "Title is required" }, { status: 400 });

  const severity = SEVERITIES.includes(body.severity) ? body.severity : "info";
  const notificationType = String(body.notification_type || "announcement");
  const actionUrl = body.action_url ? String(body.action_url) : null;
  const actionLabel = body.action_label ? String(body.action_label) : null;
  const dedupeKey = body.dedupe_key ? String(body.dedupe_key) : null;
  const expiresAt = body.expires_at ? new Date(String(body.expires_at)).toISOString() : null;

  const { ids, error: resolveError } = await resolveRecipients(
    audience,
    edition.id,
    Array.isArray(body.user_ids) ? body.user_ids : [],
  );
  if (resolveError) {
    return NextResponse.json({ error: resolveError }, { status: 500 });
  }
  if (ids.length === 0) {
    return NextResponse.json(
      { error: "No recipients matched this audience", sent: 0 },
      { status: 409 },
    );
  }

  const rows = ids.map((recipient) => ({
    user_id: recipient,
    conference_edition_id: edition.id,
    notification_type: notificationType,
    audience,
    severity,
    title,
    body: body.body ? String(body.body) : null,
    action_url: actionUrl,
    action_label: actionLabel,
    expires_at: expiresAt,
    dedupe_key: dedupeKey,
    created_by: userId,
  }));

  // A dedupe key makes a send idempotent: re-running the same announcement
  // updates the existing row instead of stacking a second copy in the bell.
  const { data, error } = dedupeKey
    ? await supabaseAdmin
        .from("conference_notifications")
        .upsert(rows, { onConflict: "user_id,dedupe_key", ignoreDuplicates: true })
        .select("id")
    : await supabaseAdmin.from("conference_notifications").insert(rows).select("id");

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({
    sent: data?.length || 0,
    audience,
    recipients: ids.length,
  });
}
