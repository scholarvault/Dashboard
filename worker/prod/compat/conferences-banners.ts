// ScholarVault v2 3d309c4. Retain the public API contract.
/* eslint-disable @typescript-eslint/no-explicit-any -- Supabase payloads are validated at this boundary. */

import { NextRequest, NextResponse } from "../shim/next-server";
import { auth } from "../shim/clerk";
import { supabaseAdmin } from "../shim/supabase-admin";
import {
  getEditionBySlug,
  userCanManageConference,
} from "../src/features/conferences/server";

/**
 * Organizer-facing banner management for one edition.
 *
 * A banner is a strip above the app content. Targeting mirrors notifications:
 * everyone, one person, this edition's registrants, or this edition's paid
 * delegates. The read route (`/api/banners`) decides who sees it.
 */

const AUDIENCES = ["all", "all_except_organizers", "user", "edition_registrants", "edition_paid"] as const;
const TONES = ["gold", "neutral", "urgent"] as const;

async function guard(slug: string) {
  const { userId } = await auth();
  if (!userId) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const { data: edition } = await getEditionBySlug(slug);
  if (!edition) return { error: NextResponse.json({ error: "Conference not found" }, { status: 404 }) };
  if (!(await userCanManageConference(userId, edition.id))) {
    return { error: NextResponse.json({ error: "Organizer access required" }, { status: 403 }) };
  }
  return { userId, edition };
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const checked = await guard(slug);
  if (checked.error) return checked.error;

  const { data, error } = await supabaseAdmin
    .from("conference_banners")
    .select("*")
    .eq("conference_edition_id", checked.edition.id)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ banners: data || [] });
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const checked = await guard(slug);
  if (checked.error) return checked.error;

  const body: Record<string, any> = await request.json<Record<string, any>>().catch(() => ({}));
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid banner payload" }, { status: 400 });
  }

  const title = String(body.title || "").trim();
  if (!title) return NextResponse.json({ error: "Title is required" }, { status: 400 });

  const audience = AUDIENCES.includes(body.audience) ? body.audience : "all";
  if (audience === "user" && !body.target_user_id) {
    return NextResponse.json(
      { error: "target_user_id is required for a single-person banner" },
      { status: 400 },
    );
  }

  const { data, error } = await supabaseAdmin
    .from("conference_banners")
    .insert({
      conference_edition_id: checked.edition.id,
      title,
      body: body.body ? String(body.body) : null,
      action_label: body.action_label ? String(body.action_label) : null,
      action_url: body.action_url ? String(body.action_url) : null,
      tone: TONES.includes(body.tone) ? body.tone : "gold",
      audience,
      target_user_id: audience === "user" ? String(body.target_user_id) : null,
      starts_at: body.starts_at ? new Date(String(body.starts_at)).toISOString() : new Date().toISOString(),
      ends_at: body.ends_at ? new Date(String(body.ends_at)).toISOString() : null,
      dismissible: body.dismissible !== false,
      created_by: checked.userId,
    })
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ banner: data }, { status: 201 });
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const checked = await guard(slug);
  if (checked.error) return checked.error;

  const body: Record<string, any> = await request.json<Record<string, any>>().catch(() => ({}));
  const id = body?.id ? String(body.id) : "";
  if (!id) return NextResponse.json({ error: "Banner id is required" }, { status: 400 });

  const updates: Record<string, any> = { updated_at: new Date().toISOString() };
  if (typeof body.is_active === "boolean") updates.is_active = body.is_active;
  if (body.title) updates.title = String(body.title);
  if (body.body !== undefined) updates.body = body.body ? String(body.body) : null;
  if (body.action_label !== undefined) updates.action_label = body.action_label ? String(body.action_label) : null;
  if (body.action_url !== undefined) updates.action_url = body.action_url ? String(body.action_url) : null;
  if (body.ends_at !== undefined) updates.ends_at = body.ends_at ? new Date(String(body.ends_at)).toISOString() : null;

  const { data, error } = await supabaseAdmin
    .from("conference_banners")
    .update(updates)
    .eq("id", id)
    .eq("conference_edition_id", checked.edition.id)
    .select("*")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ banner: data });
}
