// Ported from the production app (ScholarVault Web App v2) on 12 Dec 2026. Keep in step with it.
// @ts-nocheck
import { NextResponse } from "../../../../../../../shim/next-server";
import { requireCredentialLifecycleAccess } from "../../../../../../features/conferences/credentialLifecycle";
import { supabaseAdmin } from "../../../../../../../shim/supabase-admin";

const ALLOWED_STEPS = ["series","edition","tracks_deadlines","forms","people","reviewers","payments","credentials","test","publish"];

export async function GET(_request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const access = await requireCredentialLifecycleAccess(slug);
  if ("response" in access) return access.response;
  const { data, error } = await supabaseAdmin.from("conference_organizer_checklists").select("completed_steps,dismissed_at,updated_at").eq("conference_edition_id", access.edition.id).eq("user_id", access.userId).maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ completedSteps: data?.completed_steps || [], dismissedAt: data?.dismissed_at || null, updatedAt: data?.updated_at || null });
}

export async function PATCH(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const access = await requireCredentialLifecycleAccess(slug);
  if ("response" in access) return access.response;
  const body = await request.json().catch(() => ({}));
  const completedSteps = Array.isArray(body.completedSteps) ? [...new Set(body.completedSteps.map(String).filter((step: string) => ALLOWED_STEPS.includes(step)))] : [];
  const { data, error } = await supabaseAdmin.from("conference_organizer_checklists").upsert({ conference_edition_id: access.edition.id, user_id: access.userId, completed_steps: completedSteps, dismissed_at: body.dismissed ? new Date().toISOString() : null, updated_at: new Date().toISOString() }, { onConflict: "conference_edition_id,user_id" }).select("completed_steps,dismissed_at,updated_at").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ completedSteps: data.completed_steps || [], dismissedAt: data.dismissed_at, updatedAt: data.updated_at });
}
