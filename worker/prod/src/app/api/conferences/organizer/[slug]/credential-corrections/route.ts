// Ported from the production app (ScholarVault Web App v2). Keep in step with it.
// @ts-nocheck
// Fix (12 Dec 2026): conference_notifications has no `metadata` column; inserts carrying it failed silently.
import { NextRequest, NextResponse } from "../../../../../../../shim/next-server";
import { supabaseAdmin } from "../../../../../../../shim/supabase-admin";
import { requireCredentialLifecycleAccess } from "../../../../../../features/conferences/credentialLifecycle";

const allowedStatuses = new Set(["in_review", "resolved", "rejected"]);

export async function GET(_request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireCredentialLifecycleAccess(slug);
  if (access.response || !access.edition) return access.response;

  const { data, error } = await supabaseAdmin
    .from("conference_credential_correction_requests")
    .select("id,request_type,message,status,resolution_note,created_at,updated_at,resolved_at,credential:conference_credentials!conference_credential_correction_requests_credential_id_fkey(id,credential_number,title,recipient_name,status,user_id,person_id)")
    .eq("conference_edition_id", access.edition.id)
    .order("created_at", { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const credentials = (data || []).flatMap((item) => Array.isArray(item.credential) ? item.credential : item.credential ? [item.credential] : []);
  const personIds = [...new Set(credentials.map((credential) => credential.person_id).filter(Boolean))];
  const peopleResult = personIds.length ? await supabaseAdmin.from("conference_people").select("id,email").in("id", personIds) : { data: [], error: null };
  if (peopleResult.error) return NextResponse.json({ error: peopleResult.error.message }, { status: 500 });
  const emailByPerson = new Map((peopleResult.data || []).map((person) => [person.id, person.email]));
  const requests = (data || []).map((item) => {
    const credential = Array.isArray(item.credential) ? item.credential[0] : item.credential;
    return { ...item, credential: credential ? { ...credential, person: credential.person_id ? { email: emailByPerson.get(credential.person_id) || null } : null } : null };
  });
  return NextResponse.json({ edition: access.edition, requests });
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireCredentialLifecycleAccess(slug);
  if (access.response || !access.edition || !access.userId) return access.response;

  const body = await request.json().catch(() => ({}));
  const requestId = String(body.request_id || "");
  const status = String(body.status || "");
  const resolutionNote = String(body.resolution_note || "").trim().slice(0, 2000);
  if (!requestId || !allowedStatuses.has(status)) return NextResponse.json({ error: "Choose a valid correction request and status" }, { status: 400 });
  if (["resolved", "rejected"].includes(status) && resolutionNote.length < 5) return NextResponse.json({ error: "A resolution note is required" }, { status: 400 });

  const { data: current, error: currentError } = await supabaseAdmin
    .from("conference_credential_correction_requests")
    .select("*,credential:conference_credentials!conference_credential_correction_requests_credential_id_fkey(id,credential_number,title,user_id,person_id)")
    .eq("id", requestId)
    .eq("conference_edition_id", access.edition.id)
    .maybeSingle();
  if (currentError) return NextResponse.json({ error: currentError.message }, { status: 500 });
  if (!current) return NextResponse.json({ error: "Correction request not found" }, { status: 404 });
  if (current.status === "resolved" || current.status === "rejected") return NextResponse.json({ error: "This request is already closed" }, { status: 409 });
  if (status === "resolved" && current.request_type === "correction" && !current.replacement_credential_id) {
    return NextResponse.json({ error: "Certificate corrections must be resolved through Reissue so the old credential is superseded." }, { status: 409 });
  }

  const now = new Date().toISOString();
  const closing = status === "resolved" || status === "rejected";
  const { data: updated, error } = await supabaseAdmin
    .from("conference_credential_correction_requests")
    .update({ status, resolution_note: resolutionNote || null, resolved_by: closing ? access.userId : null, resolved_at: closing ? now : null, updated_at: now })
    .eq("id", requestId)
    .eq("conference_edition_id", access.edition.id)
    .select("id,status,resolution_note,resolved_at")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const credential = Array.isArray(current.credential) ? current.credential[0] : current.credential;
  const action = status === "in_review" ? "credential.correction_review_started" : `credential.correction_${status}`;
  const notifications: Array<PromiseLike<unknown>> = [
    supabaseAdmin.from("conference_audit_log").insert({ organization_id: access.edition.organization_id, conference_edition_id: access.edition.id, actor_user_id: access.userId, action, entity_type: "credential_correction_request", entity_id: requestId, previous_data: { status: current.status }, new_data: { status, resolution_note: resolutionNote || null }, reason: resolutionNote || null }),
  ];
  if (credential?.id && status === "resolved") notifications.push(supabaseAdmin.from("conference_credential_events").insert({ credential_id: credential.id, conference_edition_id: access.edition.id, event_type: "correction_resolved", actor_user_id: access.userId, metadata: { correction_request_id: requestId, status, resolution_note: resolutionNote || null } }));
  if (credential?.user_id) notifications.push(supabaseAdmin.from("conference_notifications").insert({ user_id: credential.user_id, conference_edition_id: access.edition.id, notification_type: "credential_correction_update", title: "Credential request updated", body: `${credential.credential_number}: ${status.replaceAll("_", " ")}.`, action_url: "/dashboard/certificates" }));
  await Promise.all(notifications);
  return NextResponse.json({ request: updated });
}

