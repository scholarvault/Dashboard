// ScholarVault v2 3d309c4. Retain the public API contract.
import { NextRequest, NextResponse } from "../shim/next-server";
import { auth } from "../shim/clerk";
import { supabaseAdmin } from "../shim/supabase-admin";
import { appendCors, getEditionBySlug, userCanManageConferenceRecipients } from "../src/features/conferences/server";
import { scheduleConferenceEmail } from "../src/features/conferences/emailDelivery";

const sources = new Set(["contact", "interest", "newsletter", "brochure_download", "media_kit", "award_nomination", "registration_intent"]);
const clean = (value: unknown, max: number) => String(value || "").trim().slice(0, max);
const email = (value: unknown) => clean(value, 320).toLowerCase();

export async function POST(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { data: edition, error: editionError } = await getEditionBySlug(slug);
  if (editionError) return NextResponse.json({ error: editionError.message }, { status: 500 });
  if (!edition) return NextResponse.json({ error: "Conference not found" }, { status: 404 });
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || clean(body.website, 200)) return NextResponse.json({ received: true }, { status: 202 });
  const source = clean(body.source, 40);
  const recipient = email(body.email);
  if (!sources.has(source) || !/^\S+@\S+\.\S+$/.test(recipient)) return NextResponse.json({ error: "Please provide a valid email address." }, { status: 400 });
  const name = clean(body.name || [body.first_name, body.last_name].filter(Boolean).join(" "), 200);
  const metadata = body.fields && typeof body.fields === "object" && !Array.isArray(body.fields) ? body.fields : {};
  const values = { conference_edition_id: edition.id, source, full_name: name || null, email: recipient, institution: clean(body.institution, 300) || null, message: clean(body.message, 4000) || null, metadata, status: "new", updated_at: new Date().toISOString() };
  const { error } = await supabaseAdmin.from("conference_inbound_leads").upsert(values, { onConflict: "conference_edition_id,source,email" });
  if (error) return appendCors(NextResponse.json({ error: error.message }, { status: 500 }), request.headers.get("origin"), edition.allowed_embed_origins || []);
  const leadIdempotencyKey = `inbound_lead_received:${edition.id}:${source}:${recipient}`;
  const { error: outboxError } = await supabaseAdmin.from("conference_email_outbox").upsert({
    conference_edition_id: edition.id,
    event_key: "inbound_lead_received",
    idempotency_key: leadIdempotencyKey,
    recipient_email: recipient,
    template_key: "inbound_lead_received",
    template_data: {
      conferenceName: edition.name,
      shortName: edition.short_name || edition.name,
      conferenceTag: edition.short_name || edition.name,
      recipientName: name || "Researcher",
      leadSource: source,
      actionUrl: `/conference/${edition.slug}`,
      conferenceSlug: edition.slug,
    },
  }, { onConflict: "idempotency_key" });
  // The download is available even if the mail provider is unavailable or a
  // previous copy was already sent. Do not claim an email was sent unless the
  // immediate idempotent dispatch reports a provider-accepted send.
  const dispatch = outboxError ? null : await scheduleConferenceEmail(leadIdempotencyKey);
  return appendCors(NextResponse.json({ received: true, emailSent: Boolean(dispatch?.sent) }), request.headers.get("origin"), edition.allowed_embed_origins || []);
}

export async function OPTIONS(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { data: edition } = await getEditionBySlug(slug);
  return appendCors(new NextResponse(null, { status: 204 }), request.headers.get("origin"), edition?.allowed_embed_origins || []);
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { slug } = await params;
  const { data: edition } = await getEditionBySlug(slug);
  if (!edition) return NextResponse.json({ error: "Conference not found" }, { status: 404 });
  if (!(await userCanManageConferenceRecipients(userId, edition.id))) return NextResponse.json({ error: "Organizer access required" }, { status: 403 });
  const { data, error } = await supabaseAdmin.from("conference_inbound_leads").select("id,source,full_name,email,institution,message,status,metadata,created_at").eq("conference_edition_id", edition.id).order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ edition: { name: edition.name }, leads: data || [] });
}

/**
 * A lead arrives with status "new" and, until this handler existed, stayed that
 * way forever: the organizer could read a nomination but never record a
 * decision on it. Award nominations are the case that matters, so the same
 * endpoint carries their shortlist/decline alongside the plain "handled" that
 * an enquiry needs.
 */
const LEAD_STATUSES = new Set(["new", "reviewed", "shortlisted", "declined", "handled"]);

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { slug } = await params;
  const { data: edition } = await getEditionBySlug(slug);
  if (!edition) return NextResponse.json({ error: "Conference not found" }, { status: 404 });
  if (!(await userCanManageConferenceRecipients(userId, edition.id))) return NextResponse.json({ error: "Organizer access required" }, { status: 403 });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const leadId = clean(body?.lead_id, 100);
  const status = clean(body?.status, 30);
  const note = clean(body?.organizer_note, 2000);
  if (!leadId || !LEAD_STATUSES.has(status)) return NextResponse.json({ error: "Invalid lead action" }, { status: 400 });

  const { data: lead, error: leadError } = await supabaseAdmin
    .from("conference_inbound_leads")
    .select("id,source,status,metadata")
    .eq("id", leadId)
    .eq("conference_edition_id", edition.id)
    .maybeSingle();
  if (leadError) return NextResponse.json({ error: leadError.message }, { status: 500 });
  if (!lead) return NextResponse.json({ error: "Lead not found" }, { status: 404 });

  const now = new Date().toISOString();
  const metadata = {
    ...((lead.metadata as Record<string, unknown>) || {}),
    organizer_review: {
      status,
      note: note || null,
      reviewed_by: userId,
      reviewed_at: now,
    },
  };
  const { error } = await supabaseAdmin
    .from("conference_inbound_leads")
    .update({ status, metadata, updated_at: now })
    .eq("id", leadId)
    .eq("conference_edition_id", edition.id);
  if (error) {
    // A raw Postgres constraint message is unreadable in the queue, so the one
    // case an organizer can actually hit is named in plain words.
    const message = /check constraint/i.test(error.message)
      ? "This decision is not allowed by the database yet. Apply the inbound-lead status migration."
      : error.message;
    return NextResponse.json({ error: message }, { status: 500 });
  }

  await supabaseAdmin.from("conference_audit_log").insert({
    organization_id: edition.organization_id,
    conference_edition_id: edition.id,
    actor_user_id: userId,
    action: `inbound_lead.${status}`,
    entity_type: "conference_inbound_lead",
    entity_id: leadId,
    new_data: { source: lead.source, previous_status: lead.status },
  });

  return NextResponse.json({ ok: true, status });
}
