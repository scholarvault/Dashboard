// ScholarVault v2 3d309c4. Retain the public API contract.
import { NextResponse } from "../shim/next-server";
import { auth } from "../shim/clerk";
import { supabaseAdmin } from "../shim/supabase-admin";
import { isPlatformAdminUser } from "../src/features/conferences/server";
import { resolveCanonicalConferenceIdentity } from "../src/features/conferences/canonicalIdentity";

export async function GET(request: Request, { params }: { params: Promise<{ number: string }> }) {
  const { number } = await params;
  const { userId } = await auth();
  if (!userId) {
    // The public registry page links straight here. A signed-out visitor used
    // to land on raw JSON; send them to sign in and back to the same page.
    if ((request.headers.get("accept") || "").includes("text/html")) {
      const next = `/credentials/${encodeURIComponent(number)}`;
      return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(next)}`, request.url));
    }
    return NextResponse.json({ error: "Sign in to download this certificate" }, { status: 401 });
  }
  // The organizer menu links straight here, so it can ask for a redirect. A
  // plain link keeps the browser's user gesture; window.open() after an await
  // is treated as a popup and silently blocked.
  const wantsRedirect = new URL(request.url).searchParams.get("redirect") === "1";
  const identity = await resolveCanonicalConferenceIdentity(userId);
  const { data: credential, error } = await supabaseAdmin.from("conference_credentials").select("id,user_id,person_id,conference_edition_id,credential_number,status,storage_bucket,storage_path").eq("credential_number", number).maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!credential) return NextResponse.json({ error: "Credential not found" }, { status: 404 });
  if (credential.status !== "issued") return NextResponse.json({ error: "This credential is not available for download" }, { status: 409 });

  let allowed = credential.user_id === userId || identity.personIds.includes(String(credential.person_id || "")) || await isPlatformAdminUser(userId);
  if (!allowed) {
    const { data: membership } = await supabaseAdmin.from("conference_members").select("id").eq("conference_edition_id", credential.conference_edition_id).eq("user_id", userId).eq("status", "active").in("role", ["chair", "organizer", "certificate_manager"]).limit(1);
    allowed = Boolean(membership?.length);
  }
  if (!allowed) return NextResponse.json({ error: "You do not have access to this certificate" }, { status: 403 });
  if (!credential.storage_bucket || !credential.storage_path) return NextResponse.json({ error: "The certificate PDF has not been uploaded" }, { status: 409 });
  const { data, error: signedError } = await supabaseAdmin.storage.from(credential.storage_bucket).createSignedUrl(credential.storage_path, 60, { download: `${credential.credential_number}.pdf` });
  if (signedError || !data?.signedUrl) return NextResponse.json({ error: signedError?.message || "Download could not be prepared" }, { status: 500 });
  await supabaseAdmin.from("conference_credential_events").insert({ credential_id: credential.id, conference_edition_id: credential.conference_edition_id, event_type: "pdf_downloaded", actor_user_id: userId, metadata: { source: "researcher_portal" } });
  if (wantsRedirect) return NextResponse.redirect(data.signedUrl, 302);
  return NextResponse.json({ url: data.signedUrl, expiresIn: 60 });
}
