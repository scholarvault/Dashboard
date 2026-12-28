// Ported from the production app (ScholarVault Web App v2) on 12 Dec 2026. Keep in step with it.
// @ts-nocheck
import { NextRequest, NextResponse } from "../../../../../../../../shim/next-server";
import { supabaseAdmin } from "../../../../../../../../shim/supabase-admin";
import { acceptanceLetterSubmissionColumns } from "../../../../../../../features/conferences/acceptanceLetterMail";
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
  incomingFormat?: AcceptanceLetterFormat,
  reference?: string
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

  let submission: any = {
    ...SAMPLE_SUBMISSION,
    submission_number: `${(edition?.short_name || "SAMPLE").replace(/\s+/g, "-")}-SAMPLE-001`,
  };

  if (reference) {
    const result = await supabaseAdmin.from("conference_submissions").select(acceptanceLetterSubmissionColumns).eq("conference_edition_id", edition.id).eq("submission_number", reference).eq("decision_status", "accepted").maybeSingle();
    if (result.error || !result.data || result.data.withdrawn_at) return NextResponse.json({error:"Accepted paper not found in this conference."},{status:404});
    const decision = await supabaseAdmin.from("conference_decisions").select("decided_at").eq("submission_id",result.data.id).eq("decision","accepted").order("decided_at",{ascending:false}).limit(1).maybeSingle();
    if (decision.error) return NextResponse.json({error:"Could not verify acceptance date."},{status:500});
    submission = {...result.data, acceptance_letter_issue_at: decision.data?.decided_at || result.data.updated_at || result.data.submitted_at};
  }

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
  return handleSampleGeneration(request, slug, incomingSettings, incomingFormat, typeof body.reference === "string" ? body.reference : undefined);
}
