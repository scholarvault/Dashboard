// ScholarVault v2 3d309c4. Retain the public API contract.
import { NextResponse } from "../shim/next-server";
import { auth } from "../shim/clerk";
import { supabaseAdmin } from "../shim/supabase-admin";
import { resolveCanonicalConferenceIdentity } from "../src/features/conferences/canonicalIdentity";

export async function GET(_request: Request, { params }: { params: Promise<{ number: string }> }) {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Sign in to preview this certificate" }, { status: 401 });

  const { number } = await params;
  const identity = await resolveCanonicalConferenceIdentity(userId);
  const { data: credential, error } = await supabaseAdmin
    .from("conference_credentials")
    .select("user_id,person_id,status,storage_bucket,storage_path")
    .eq("credential_number", number)
    .eq("status", "issued")
    .is("superseded_by_id", null)
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!credential) return NextResponse.json({ error: "Current issued credential not found" }, { status: 404 });
  const isOwner = credential.user_id === userId || identity.personIds.includes(String(credential.person_id || ""));
  if (!isOwner) return NextResponse.json({ error: "You do not have access to this certificate" }, { status: 403 });
  if (!credential.storage_bucket || !credential.storage_path) return NextResponse.json({ error: "The original certificate PDF is unavailable" }, { status: 409 });

  const { data: file, error: downloadError } = await supabaseAdmin.storage.from(credential.storage_bucket).download(credential.storage_path);
  if (downloadError || !file) return NextResponse.json({ error: downloadError?.message || "Preview could not be prepared" }, { status: 500 });
  return new Response(await file.arrayBuffer(), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${encodeURIComponent(number)}.pdf"`,
      "Cache-Control": "private, max-age=86400, stale-while-revalidate=604800",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
