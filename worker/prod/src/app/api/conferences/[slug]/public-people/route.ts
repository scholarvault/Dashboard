// Ported from the production app (ScholarVault Web App v2). Keep in step with it.
// @ts-nocheck
import { NextRequest, NextResponse } from "../../../../../../shim/next-server";
import { appendCors, getEditionBySlug } from "../../../../../features/conferences/server";
import { supabaseAdmin } from "../../../../../../shim/supabase-admin";

export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { data: edition, error } = await getEditionBySlug(slug);
  if (error || !edition || edition.status === "draft" || edition.status === "archived") {
    return NextResponse.json({ error: "Conference not found" }, { status: 404 });
  }

  const { data, error: peopleError } = await supabaseAdmin
    .from("conference_people")
    .select("id,display_name,institution,country,metadata,roles:conference_person_roles(role_code,role_status)")
    .eq("conference_edition_id", edition.id);
  if (peopleError) {
    return appendCors(NextResponse.json({ error: "People are temporarily unavailable" }, { status: 503 }), request.headers.get("origin"), edition.allowed_embed_origins || []);
  }

  const people = (data || []).flatMap((person) => {
    const metadata = person.metadata && typeof person.metadata === "object" ? person.metadata as Record<string, unknown> : {};
    const profile = metadata.public_profile && typeof metadata.public_profile === "object" ? metadata.public_profile as Record<string, unknown> : {};
    if (profile.public_display !== true) return [];
    const roles = Array.isArray(person.roles) ? person.roles : [];
    return roles.filter((role) => ["accepted", "confirmed", "completed"].includes(role.role_status)).map((role) => ({
      id: person.id,
      name: person.display_name,
      institution: person.institution,
      country: person.country,
      role: role.role_code,
      designation: String(profile.designation || ""),
      photo_url: String(profile.photo_url || ""),
      topic: String(profile.session_topic || ""),
      expertise: String(profile.bio || ""),
      profile_url: "",
      sort_order: Number(profile.sort_order || 0),
    }));
  }).sort((a, b) => a.sort_order - b.sort_order);

  return appendCors(NextResponse.json({ people }), request.headers.get("origin"), edition.allowed_embed_origins || []);
}

export async function OPTIONS(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { data: edition } = await getEditionBySlug(slug);
  return appendCors(new NextResponse(null, { status: 204 }), request.headers.get("origin"), edition?.allowed_embed_origins || []);
}
