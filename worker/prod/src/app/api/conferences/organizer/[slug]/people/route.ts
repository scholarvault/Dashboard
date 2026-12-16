// Ported from the production app (ScholarVault Web App v2). Keep in step with it.
// @ts-nocheck
import { NextRequest, NextResponse } from "../../../../../../../shim/next-server";
import { auth } from "../../../../../../../shim/clerk";
import { supabaseAdmin } from "../../../../../../../shim/supabase-admin";
import { getEditionBySlug, userCanManageConference } from "../../../../../../features/conferences/server";
import { normalizeOrcidId } from "../../../../../../features/conferences/orcidService";

async function requireOrganizer(slug: string) {
  const { userId } = await auth();
  if (!userId) return { response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const { data: edition, error } = await getEditionBySlug(slug);
  if (error) return { response: NextResponse.json({ error: error.message }, { status: 500 }) };
  if (!edition) return { response: NextResponse.json({ error: "Conference not found" }, { status: 404 }) };
  if (!(await userCanManageConference(userId, edition.id))) {
    return { response: NextResponse.json({ error: "Organizer permission required" }, { status: 403 }) };
  }
  return { userId, edition };
}

function getConfIds(slug: string, edition: { short_name?: string | null }) {
  const ids = [slug];
  if (slug === "research-integrity-responsible-ai-summit-2026") {
    ids.push("svrias", "svrias-2026");
  } else if (slug === "icahcr-2026") {
    ids.push("aihealth");
  }
  if (edition.short_name) {
    ids.push(edition.short_name.toLowerCase().replace(/\s+/g, "-"));
  }
  return Array.from(new Set(ids));
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireOrganizer(slug);
  if (access.response || !access.edition) return access.response;

  const confIds = getConfIds(slug, access.edition);

  const [speakersResult, committeeResult] = await Promise.all([
    supabaseAdmin
      .from("conf_speakers")
      .select("*")
      .in("conf_id", confIds)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    supabaseAdmin
      .from("conf_committee")
      .select("*")
      .in("conf_id", confIds)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
  ]);

  if (speakersResult.error) {
    return NextResponse.json({ error: speakersResult.error.message }, { status: 500 });
  }
  if (committeeResult.error) {
    return NextResponse.json({ error: committeeResult.error.message }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    edition: access.edition,
    speakers: speakersResult.data || [],
    committee: committeeResult.data || [],
  });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireOrganizer(slug);
  if (access.response || !access.edition) return access.response;

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  }

  const type = body.type === "committee" ? "committee" : "speaker";
  const table = type === "committee" ? "conf_committee" : "conf_speakers";
  const record = body.record || {};
  const id = record.id ? String(record.id) : null;

  if (!record.name?.trim()) {
    return NextResponse.json({ error: "Full name is required" }, { status: 400 });
  }

  const isCommittee = type === "committee";
  const rawOrcid = typeof record.orcid_id === "string" ? record.orcid_id.trim().replace(/\/+$/, "") : null;
  const normalizedOrcid = rawOrcid ? normalizeOrcidId(rawOrcid) || rawOrcid : null;

  const payload: Record<string, string | number | null> = {
    conf_id: slug,
    name: record.name.trim(),
    email: record.email?.trim() || "organizer@scholarvault.in",
    designation: record.designation?.trim() || (isCommittee ? "Committee Member" : "Distinguished Speaker"),
    institution: record.institution?.trim() || "ScholarVault Summit",
    photo_url: record.photo_url?.trim() || null,
    status:
      record.status === "invited"
        ? "invited"
        : record.status === "pending"
        ? "pending"
        : "confirmed",
    sort_order: typeof record.sort_order === "number" ? record.sort_order : 0,
    orcid_id: normalizedOrcid,
  };

  if (!isCommittee) {
    payload.topic = record.topic?.trim() || "Keynote Presentation";
    payload.talk_type = record.talk_type?.trim() || "Keynote Address";
    payload.bio = record.bio?.trim() || null;
    payload.linkedin = record.linkedin?.trim() || null;
  } else {
    payload.expertise = record.expertise?.trim() || record.role?.trim() || record.designation?.trim() || "Organizing Committee";
    payload.statement = record.statement?.trim() || null;
  }

  let result;
  if (id) {
    result = await supabaseAdmin.from(table).update(payload).eq("id", id).select().single();
  } else {
    result = await supabaseAdmin.from(table).insert(payload).select().single();
  }

  if (result.error) {
    return NextResponse.json({ error: result.error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, item: result.data });
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireOrganizer(slug);
  if (access.response || !access.edition) return access.response;

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  const type = body.type === "committee" ? "committee" : "speaker";
  const table = type === "committee" ? "conf_committee" : "conf_speakers";

  // Case 1: Batch reorder
  if (Array.isArray(body.items)) {
    const updates = body.items.map((item: { id: string; sort_order: number }) =>
      supabaseAdmin.from(table).update({ sort_order: item.sort_order }).eq("id", item.id)
    );
    await Promise.all(updates);
    return NextResponse.json({ ok: true });
  }

  // Case 2: Status update
  if (body.id && body.status) {
    const validStatuses = ["confirmed", "accepted", "invited", "pending"];
    const statusToSet = validStatuses.includes(body.status) ? body.status : "pending";
    const { error } = await supabaseAdmin
      .from(table)
      .update({ status: statusToSet })
      .eq("id", body.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "No valid action provided" }, { status: 400 });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireOrganizer(slug);
  if (access.response || !access.edition) return access.response;

  const body = await request.json().catch(() => null);
  const id = body?.id ? String(body.id) : null;
  const type = body?.type === "committee" ? "committee" : "speaker";
  const table = type === "committee" ? "conf_committee" : "conf_speakers";

  if (!id) return NextResponse.json({ error: "Item ID is required" }, { status: 400 });

  const { error } = await supabaseAdmin.from(table).delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true });
}
