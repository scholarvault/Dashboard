// ScholarVault v2 3d309c4. Retain the public API contract.
import { auth } from "../shim/clerk";
import { NextResponse } from "../shim/next-server";
import { resolveCanonicalConferenceIdentity } from "../src/features/conferences/canonicalIdentity";
import { supabaseAdmin } from "../shim/supabase-admin";

export async function POST(request: Request, { params }: { params: Promise<{ number: string }> }) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const identity = await resolveCanonicalConferenceIdentity(userId);
  const { number } = await params;
  const body: Record<string, any> = await request.json<Record<string, any>>().catch(() => ({}));
  const rating = Number(body.rating);
  const comments = String(body.comments || "").trim();
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return NextResponse.json({ error: "Rating must be from 1 to 5" }, { status: 400 });
  if (comments.length > 2000) return NextResponse.json({ error: "Comments must be 2000 characters or fewer" }, { status: 400 });
  const { data: credential, error } = await supabaseAdmin.from("conference_credentials").select("id,user_id,person_id,conference_edition_id").eq("credential_number", number).maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!credential) return NextResponse.json({ error: "Credential not found" }, { status: 404 });
  if (credential.user_id !== userId && !identity.personIds.includes(String(credential.person_id || ""))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const { data: feedback, error: feedbackError } = await supabaseAdmin.from("conference_credential_feedback").upsert({ credential_id: credential.id, conference_edition_id: credential.conference_edition_id, user_id: userId, rating, comments: comments || null, testimonial_consent: body.testimonialConsent === true, updated_at: new Date().toISOString() }, { onConflict: "credential_id,user_id" }).select("id,rating,testimonial_consent,submitted_at").single();
  if (feedbackError) return NextResponse.json({ error: feedbackError.message }, { status: 500 });
  return NextResponse.json({ success: true, feedback });
}
