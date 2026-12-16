// Ported from the production app (ScholarVault Web App v2). Keep in step with it.
// @ts-nocheck
import { NextRequest, NextResponse } from "../../../../../../../shim/next-server";
import { auth } from "../../../../../../../shim/clerk";
import { supabaseAdmin } from "../../../../../../../shim/supabase-admin";
import {
  getEditionBySlug,
  userCanManageConferenceRecipients,
} from "../../../../../../features/conferences/server";
import {
  createRecipientClaimToken,
  hashRecipientClaimToken,
  isValidRecipientEmail,
} from "../../../../../../features/conferences/recipientClaims";

async function requireRecipientManager(slug: string) {
  const { userId } = await auth();
  if (!userId) return { response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const { data: edition, error } = await getEditionBySlug(slug);
  if (error) return { response: NextResponse.json({ error: error.message }, { status: 500 }) };
  if (!edition) return { response: NextResponse.json({ error: "Conference not found" }, { status: 404 }) };
  if (!(await userCanManageConferenceRecipients(userId, edition.id))) {
    return { response: NextResponse.json({ error: "Recipient management permission required" }, { status: 403 }) };
  }
  return { userId, edition };
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireRecipientManager(slug);
  if (access.response) return access.response;
  const { data, error } = await supabaseAdmin
    .from("conference_recipient_claims")
    .select("id,person_id,claim_status,expires_at,sent_at,claimed_at,revoked_at,created_at,person:conference_people(display_name,email,identity_status,user_id)")
    .eq("conference_edition_id", access.edition.id)
    .order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ edition: access.edition, claims: data || [] });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireRecipientManager(slug);
  if (access.response || !access.userId || !access.edition) return access.response;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid request body" }, { status: 400 });

  const personId = String(body.person_id || "");
  const expiryDays = Number(body.expires_in_days ?? 7);
  if (!Number.isInteger(expiryDays) || expiryDays < 1 || expiryDays > 30) {
    return NextResponse.json({ error: "Claim expiry must be between 1 and 30 days" }, { status: 400 });
  }
  const { data: person, error: personError } = await supabaseAdmin
    .from("conference_people")
    .select("id,display_name,email,user_id,identity_status")
    .eq("id", personId)
    .eq("conference_edition_id", access.edition.id)
    .maybeSingle();
  if (personError) return NextResponse.json({ error: personError.message }, { status: 500 });
  if (!person) return NextResponse.json({ error: "Conference recipient not found" }, { status: 404 });
  if (!isValidRecipientEmail(person.email)) return NextResponse.json({ error: "Recipient does not have a valid email" }, { status: 409 });
  if (person.identity_status === "disabled") return NextResponse.json({ error: "Recipient identity is disabled" }, { status: 409 });
  if (person.user_id) return NextResponse.json({ error: "Recipient is already connected to an account" }, { status: 409 });
  const { count: roleCount, error: roleError } = await supabaseAdmin
    .from("conference_person_roles")
    .select("id", { count: "exact", head: true })
    .eq("conference_edition_id", access.edition.id)
    .eq("person_id", person.id)
    .not("role_status", "in", "(declined,cancelled)");
  if (roleError) return NextResponse.json({ error: roleError.message }, { status: 500 });
  if (!roleCount) return NextResponse.json({ error: "Assign an active conference role before issuing a claim" }, { status: 409 });

  const token = createRecipientClaimToken();
  const tokenHash = hashRecipientClaimToken(token);
  const expiresAt = new Date(Date.now() + expiryDays * 24 * 60 * 60 * 1000).toISOString();
  const configuredOrigin = process.env.SCHOLARVAULT_APP_URL || process.env.NEXT_PUBLIC_APP_URL;
  if (process.env.NODE_ENV === "production" && !configuredOrigin) {
    return NextResponse.json({ error: "ScholarVault application URL is not configured" }, { status: 500 });
  }
  const appOrigin = configuredOrigin || request.nextUrl.origin;
  const claimUrl = `${appOrigin.replace(/\/$/, "")}/claim/conference/${token}`;
  const { data: claimId, error } = await supabaseAdmin.rpc("issue_conference_recipient_claim", {
    p_conference_edition_id: access.edition.id,
    p_person_id: person.id,
    p_created_by: access.userId,
    p_token_hash: tokenHash,
    p_claim_url: claimUrl,
    p_expires_at: expiresAt,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({
    claim: { id: claimId, person_id: person.id, expires_at: expiresAt, claim_url: claimUrl },
    delivery: "queued",
  }, { status: 201, headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireRecipientManager(slug);
  if (access.response || !access.userId || !access.edition) return access.response;
  const body = await request.json().catch(() => null);
  const claimId = String(body?.claim_id || "");
  const { data: claim, error: lookupError } = await supabaseAdmin
    .from("conference_recipient_claims")
    .select("id,person_id,claim_status")
    .eq("id", claimId)
    .eq("conference_edition_id", access.edition.id)
    .maybeSingle();
  if (lookupError) return NextResponse.json({ error: lookupError.message }, { status: 500 });
  if (!claim) return NextResponse.json({ error: "Claim not found" }, { status: 404 });
  if (claim.claim_status !== "pending") return NextResponse.json({ error: "Only pending claims can be revoked" }, { status: 409 });

  const revokedAt = new Date().toISOString();
  const { data: revokedClaim, error } = await supabaseAdmin.from("conference_recipient_claims")
    .update({ claim_status: "revoked", revoked_at: revokedAt })
    .eq("id", claim.id)
    .eq("conference_edition_id", access.edition.id)
    .eq("claim_status", "pending")
    .select("id")
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!revokedClaim) return NextResponse.json({ error: "Claim is no longer pending" }, { status: 409 });
  await supabaseAdmin.from("conference_audit_log").insert({
    organization_id: access.edition.organization_id,
    conference_edition_id: access.edition.id,
    actor_user_id: access.userId,
    action: "recipient_claim.revoked",
    entity_type: "recipient_claim",
    entity_id: claim.id,
    previous_data: { claim_status: "pending" },
    new_data: { claim_status: "revoked", revoked_at: revokedAt },
  });
  return NextResponse.json({ success: true });
}
