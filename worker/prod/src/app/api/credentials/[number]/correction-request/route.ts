// Ported from the production app (ScholarVault Web App v2). Keep in step with it.
// @ts-nocheck
// Fix (12 Dec 2026): conference_notifications has no `metadata` column; inserts carrying it failed silently.
import { auth } from "../../../../../../shim/clerk";
import { NextResponse } from "../../../../../../shim/next-server";
import { resolveCanonicalConferenceIdentity } from "../../../../../features/conferences/canonicalIdentity";
import { supabaseAdmin } from "../../../../../../shim/supabase-admin";

const allowedTypes = new Set(["correction", "download_problem", "certificate_problem"]);

export async function POST(request: Request, { params }: { params: Promise<{ number: string }> }) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const identity = await resolveCanonicalConferenceIdentity(userId);
  const { number } = await params;
  const body = await request.json().catch(() => ({}));
  const message = String(body.message || "").trim();
  const requestType = allowedTypes.has(body.requestType) ? body.requestType : "correction";
  if (message.length < 10 || message.length > 3000) return NextResponse.json({ error: "Describe the requested correction in 10 to 3000 characters" }, { status: 400 });
  const { data: credential, error } = await supabaseAdmin.from("conference_credentials").select("id,user_id,person_id,conference_edition_id,credential_number").eq("credential_number", number).maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!credential) return NextResponse.json({ error: "Credential not found" }, { status: 404 });
  if (credential.user_id !== userId && !identity.personIds.includes(String(credential.person_id || ""))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { data: correction, error: insertError } = await supabaseAdmin.from("conference_credential_correction_requests").insert({ credential_id: credential.id, conference_edition_id: credential.conference_edition_id, requested_by_user_id: userId, request_type: requestType, message }).select("id,status,created_at").single();
  if (insertError) return NextResponse.json({ error: insertError.message }, { status: 500 });
  const { data: members } = await supabaseAdmin.from("conference_members").select("user_id").eq("conference_edition_id", credential.conference_edition_id).eq("status", "active").in("role", ["chair", "organizer", "certificate_manager"]);
  await Promise.all([
    supabaseAdmin.from("conference_credential_events").insert({ credential_id: credential.id, conference_edition_id: credential.conference_edition_id, event_type: "correction_requested", actor_user_id: userId, metadata: { correction_request_id: correction.id, request_type: requestType } }),
    members?.length ? supabaseAdmin.from("conference_notifications").insert(members.map((member) => ({ conference_edition_id: credential.conference_edition_id, user_id: member.user_id, notification_type: "credential_correction_requested", title: "Credential correction requested", body: `${credential.credential_number} has a new correction request.`, action_url: "/organizer/credentials" }))) : Promise.resolve({ error: null }),
  ]);
  return NextResponse.json({ success: true, correction }, { status: 201 });
}
