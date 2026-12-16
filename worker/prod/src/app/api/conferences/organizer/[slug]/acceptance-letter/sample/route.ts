// Ported from the production app (ScholarVault Web App v2) on 12 Dec 2026. Keep in step with it.
// @ts-nocheck
import { NextRequest, NextResponse } from "../../../../../../../../shim/next-server";
import { requireCredentialLifecycleAccess } from "../../../../../../../features/conferences/credentialLifecycle";
import {
  generateAcceptanceLetterPdf,
  DEFAULT_LETTER_SETTINGS,
  AcceptanceLetterSettings,
  AcceptanceLetterFormat,
} from "../../../../../../../features/conferences/acceptanceLetterEngine";

// Port fix (16 Dec 2026): a neutral sample paper. Everything about the conference comes from the organizer's own
// edition (name, dates, kind of event, place, chairs, seal), so the sample shows exactly what their authors will get.
const SAMPLE_SUBMISSION = {
  submission_number: "SAMPLE-001",
  title: "Sample paper title (your accepted paper's title appears here)",
  track: { name: "Sample track" },
  authors: [
    { name: "Sample Author", institution: "Example University", country: "India", is_corresponding: true },
    { name: "Sample Co-author", institution: "Example Institute" },
  ],
};

async function handleSampleGeneration(
  request: NextRequest,
  slug: string,
  incomingSettings?: Partial<AcceptanceLetterSettings>,
  incomingFormat?: AcceptanceLetterFormat
) {
  const access = await requireCredentialLifecycleAccess(slug);
  if ("response" in access) return access.response;

  const { edition } = access;
  const effectiveSettings: AcceptanceLetterSettings = {
    ...DEFAULT_LETTER_SETTINGS,
    ...(edition?.settings?.acceptance_letter || {}),
    ...(incomingSettings || {}),
  };

  const origin = request.nextUrl.origin || "https://scholarvault.in";
  const format = incomingFormat || (request.nextUrl.searchParams.get("format") as AcceptanceLetterFormat | null) || effectiveSettings.default_format;

  const submission = {
    ...SAMPLE_SUBMISSION,
    submission_number: `${(edition?.short_name || "SAMPLE").replace(/\s+/g, "-")}-SAMPLE-001`,
  };

  const doc = await generateAcceptanceLetterPdf(
    submission,
    edition,
    effectiveSettings,
    origin,
    format || undefined
  );

  const pdfBuffer = Buffer.from(doc.output("arraybuffer"));
  const filename = `Sample_Acceptance_Letter_${(edition?.short_name || "Conference").replace(/\s+/g, "_")}.pdf`;

  return new NextResponse(pdfBuffer, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-cache, no-store, must-revalidate",
    },
  });
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  return handleSampleGeneration(request, slug);
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const body = await request.json().catch(() => ({}));
  const incomingSettings = body.settings as Partial<AcceptanceLetterSettings> | undefined;
  const incomingFormat = body.format as AcceptanceLetterFormat | undefined;
  return handleSampleGeneration(request, slug, incomingSettings, incomingFormat);
}
