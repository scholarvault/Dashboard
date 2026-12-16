// Ported from the production app (ScholarVault Web App v2). Keep in step with it.
// @ts-nocheck
import { auth } from "../../../../../../shim/clerk";
import { NextResponse } from "../../../../../../shim/next-server";
import { resolveCanonicalConferenceIdentity } from "../../../../../features/conferences/canonicalIdentity";
import { supabaseAdmin } from "../../../../../../shim/supabase-admin";

const ALLOWED_EVENTS = new Set(["portal_viewed", "share_initiated"]);

export async function POST(request: Request, { params }: { params: Promise<{ number: string }> }) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const eventType = String(body.eventType || "");
  if (!ALLOWED_EVENTS.has(eventType)) return NextResponse.json({ error: "Unsupported engagement event" }, { status: 400 });

  const identity = await resolveCanonicalConferenceIdentity(userId);
  const { number } = await params;
  const { data: credential, error } = await supabaseAdmin
    .from("conference_credentials")
    .select("id,user_id,person_id,conference_edition_id")
    .eq("credential_number", number)
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!credential) return NextResponse.json({ error: "Credential not found" }, { status: 404 });
  if (credential.user_id !== userId && !identity.personIds.includes(String(credential.person_id || ""))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { error: insertError } = await supabaseAdmin.from("conference_credential_events").insert({
    credential_id: credential.id,
    conference_edition_id: credential.conference_edition_id,
    event_type: eventType,
    actor_user_id: userId,
    metadata: { source: "researcher_portal" },
  });
  if (insertError) return NextResponse.json({ error: insertError.message }, { status: 500 });
  return NextResponse.json({ success: true });
}