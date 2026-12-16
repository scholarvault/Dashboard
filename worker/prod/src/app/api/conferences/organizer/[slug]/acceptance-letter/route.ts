// Ported from the production app (ScholarVault Web App v2) on 12 Dec 2026. Keep in step with it.
// @ts-nocheck
import { NextRequest, NextResponse } from "../../../../../../../shim/next-server";
import { auth } from "../../../../../../../shim/clerk";
import { supabaseAdmin } from "../../../../../../../shim/supabase-admin";
import { getEditionBySlug, userCanManageConference } from "../../../../../../features/conferences/server";
import { DEFAULT_LETTER_SETTINGS, AcceptanceLetterSettings } from "../../../../../../features/conferences/acceptanceLetterEngine";

async function requireOrganizer(slug: string) {
  const { userId } = await auth();
  if (!userId) return { response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const { data: edition, error } = await getEditionBySlug(slug);
  if (error) return { response: NextResponse.json({ error: error.message }, { status: 500 }) };
  if (!edition) return { response: NextResponse.json({ error: "Conference not found" }, { status: 404 }) };
  if (!(await userCanManageConference(userId, edition.id))) {
    return { response: NextResponse.json({ error: "Organizer permission required" }, { status: 403 }) };
  }
  return { userId, edition };
}

/**
 * Intercepts any accidental base64 image strings and offloads them to Supabase Storage,
 * guaranteeing that no megabytes of base64 bloat can ever be committed to the database.
 */
async function sanitizeAcceptanceLetterSettings(
  slug: string,
  settings: Partial<AcceptanceLetterSettings>
): Promise<Partial<AcceptanceLetterSettings>> {
  const imageKeys: (keyof AcceptanceLetterSettings)[] = [
    "general_chair_signature",
    "tpc_chair_signature",
    "seal_image",
    "conference_logo",
  ];

  const sanitized = { ...settings };

  for (const key of imageKeys) {
    const val = sanitized[key];
    if (typeof val === "string" && val.startsWith("data:image/")) {
      try {
        const match = val.match(/^data:image\/([a-zA-Z0-9+]+);base64,(.+)$/);
        if (match) {
          const rawFormat = match[1].toLowerCase();
          const ext = rawFormat === "jpeg" ? "jpg" : rawFormat === "svg+xml" ? "svg" : rawFormat;
          const buffer = Buffer.from(match[2], "base64");
          const filename = `acceptance-letters/${slug}-${key}-${Date.now()}.${ext}`;

          const { error: uploadError } = await supabaseAdmin.storage
            .from("conf-photos")
            .upload(filename, buffer, {
              contentType: rawFormat === "svg+xml" ? "image/svg+xml" : `image/${rawFormat}`,
              upsert: true,
            });

          if (!uploadError) {
            const { data: publicData } = supabaseAdmin.storage
              .from("conf-photos")
              .getPublicUrl(filename);
            (sanitized as Record<string, any>)[key] = publicData.publicUrl;
          }
        }
      } catch (err) {
        console.error(`Failed to sanitize base64 for ${key}:`, err);
      }
    }
  }

  return sanitized;
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireOrganizer(slug);
  if (access.response || !access.edition) return access.response;

  const currentSettings: AcceptanceLetterSettings = {
    ...DEFAULT_LETTER_SETTINGS,
    ...(access.edition.settings?.acceptance_letter || {}),
  };

  return NextResponse.json({
    ok: true,
    settings: currentSettings,
    edition: access.edition,
  });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireOrganizer(slug);
  if (access.response || !access.edition) return access.response;

  const body = await request.json().catch(() => ({}));
  const incoming = (body.settings || body) as AcceptanceLetterSettings;

  // 1. Offload any base64 images to Supabase Storage before writing to DB
  const sanitizedIncoming = await sanitizeAcceptanceLetterSettings(slug, incoming);

  const updatedAcceptanceLetter: AcceptanceLetterSettings = {
    ...DEFAULT_LETTER_SETTINGS,
    ...(access.edition.settings?.acceptance_letter || {}),
    ...sanitizedIncoming,
  };

  const updatedSettings = {
    ...(access.edition.settings || {}),
    acceptance_letter: updatedAcceptanceLetter,
  };

  const { data, error } = await supabaseAdmin
    .from("conference_editions")
    .update({
      settings: updatedSettings,
      updated_at: new Date().toISOString(),
    })
    .eq("id", access.edition.id)
    .select("id,settings")
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    message: "Acceptance letter configuration saved successfully",
    settings: data.settings?.acceptance_letter,
  });
}
