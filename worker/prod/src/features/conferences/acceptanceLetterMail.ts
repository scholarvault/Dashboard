// Shared official PDF preparation for the outbox and the authorized download.
import { createHash } from "node:crypto";
import { generateAcceptanceLetterPdf } from "./acceptanceLetterEngine";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AcceptanceLetterFormat } from "./acceptanceLetterEngine";

export const acceptanceLetterSubmissionColumns = "*, track:conference_tracks(id,name,code), authors:conference_submission_authors(*), registration:conference_registrations(id,participation_mode,payment_status,registration_status)";

type Edition = { id: string; slug?: string; name?: string; short_name?: string | null; starts_at?: string | null; series?: { acronym?: string | null } | null; settings?: { acceptance_letter?: unknown } | null };
type Author = { email?: string | null; author_order?: number | null; is_corresponding?: boolean | null };
type Submission = { acceptance_letter_recipient_id?: string; id: string; conference_edition_id: string; submission_number: string; decision_status: string; withdrawn_at?: string | null; updated_at?: string | null; submitted_at?: string | null; authors?: Author[]; presentation_modality?: string; registration?: { participation_mode?: string } };
type MailRow = { conference_edition_id?: string | null; template_key: string; recipient_email: string; template_data?: Record<string, unknown> | null };
type Attachment = { filename: string; content: string };
const norm = (s: unknown) => String(s || "").trim().toLowerCase();

/** Edition identity is authoritative, including old outbox rows missing a tag. */
export function withEditionMailIdentity<T extends MailRow>(row: T, edition: Edition | null): T {
  if (!edition) return row;
  const year = String(edition.starts_at || "").match(/^20\d{2}/)?.[0];
  const acronym = edition.series?.acronym?.trim();
  const tag = edition.short_name?.trim() || (acronym ? [acronym, year].filter(Boolean).join(" ") : edition.name);
  return { ...row, template_data: { ...row.template_data, conferenceName: edition.name || row.template_data?.conferenceName, conferenceTag: tag || row.template_data?.conferenceTag } };
}

export function acceptanceRecipientMatches(submission: Submission, edition: Edition, row: MailRow): boolean {
  if (submission.conference_edition_id !== edition.id || row.conference_edition_id !== edition.id ||
      submission.decision_status !== "accepted" || submission.withdrawn_at ||
      submission.submission_number !== row.template_data?.submissionNumber) return false;
  const authors = (submission.authors || []).filter(a=>norm(a.email));
  const author = authors.find(a=>a.is_corresponding) ||
    [...authors].sort((a,b)=>(Number(a.author_order)||999)-(Number(b.author_order)||999))[0];
  return Boolean(author && norm(author.email) === norm(row.recipient_email));
}

export async function officialAcceptancePdf(db: SupabaseClient, submission: Submission, edition: Edition, origin: string, format?: AcceptanceLetterFormat | null) {
  // Attach and download the same official document, with stable issuance date and PDF metadata.
  // Resend retries retain the same provider idempotency key.
  const decision = await db.from("conference_decisions").select("decided_at").eq("submission_id", submission.id)
    .eq("decision","accepted").order("decided_at",{ascending:false}).limit(1).maybeSingle();
  if (decision.error) throw new Error("Could not verify acceptance decision date");
  const date = new Date(decision.data?.decided_at || submission.updated_at || submission.submitted_at || 0);
  if (!Number.isFinite(date.getTime()) || !date.getTime()) throw new Error("Acceptance issuance date unavailable");
  const doc = await generateAcceptanceLetterPdf({ ...submission, acceptance_letter_issue_at: date.toISOString() }, edition, edition.settings?.acceptance_letter as never, origin, format || undefined);
  doc.setCreationDate(date);
  doc.setFileId(createHash("sha256").update(`${edition.id}:${submission.id}:${date.toISOString()}:${format || "default"}${submission.acceptance_letter_recipient_id?":"+submission.acceptance_letter_recipient_id:""}`).digest("hex").slice(0,32));
  const pdf = Buffer.from(doc.output("arraybuffer"));
  if (!pdf.length || pdf.subarray(0, 5).toString() !== "%PDF-") throw new Error("Acceptance letter PDF could not be generated");
  return pdf;
}

/** Never attach a document from another edition, a nonaccepted submission, or another address. */
export async function prepareOfficialAcceptanceAttachment(db: SupabaseClient, edition: Edition | null, row: MailRow): Promise<Attachment[]> {
  if (row.template_key !== "submission_accepted") return [];
  if (!edition || !row.conference_edition_id || typeof row.template_data?.submissionNumber !== "string") throw new Error("Acceptance letter record unavailable");
  const {data: submission, error} = await db.from("conference_submissions").select(acceptanceLetterSubmissionColumns)
    .eq("conference_edition_id", edition.id).eq("submission_number",row.template_data.submissionNumber).maybeSingle();
  if (error || !submission || !acceptanceRecipientMatches(submission, edition, row)) throw new Error("Acceptance letter recipient or submission is no longer eligible");
  const pdf = await officialAcceptancePdf(db, submission, edition, "https://app.scholarvault.in");
  if (pdf.length > 10*1024*1024) throw new Error("Acceptance letter PDF is too large");
  return [{ filename: `Acceptance_Letter_${submission.submission_number}.pdf`, content: pdf.toString("base64") }];
}
