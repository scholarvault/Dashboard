import {countryOption} from "../../../src/app/countries";
import {formContact,contactFields} from "../../../src/lib/abstractContact";
// Website compatibility handler from ScholarVault v2 3d309c4.
import { NextRequest, NextResponse } from "../shim/next-server";
import { appendCors, checksum, createReference, getEditionBySlug } from "../src/features/conferences/server";
import { createGuestSecret, guestIntakeEnabled, hashSecret } from "../src/features/conferences/guestAccess";
import { scheduleConferenceEmail } from "../src/features/conferences/emailDelivery";
import { supabaseAdmin } from "../shim/supabase-admin";
import JSZip from "jszip";

const MAX_PDF_SIZE = 20 * 1024 * 1024;

function getAllowedOriginsForEdition(
  edition?: { allowed_embed_origins?: string[] | null; website_url?: string | null } | null,
): string[] {
  const allowed = new Set<string>();
  if (edition?.allowed_embed_origins && Array.isArray(edition.allowed_embed_origins)) {
    for (const origin of edition.allowed_embed_origins) {
      if (origin) allowed.add(origin.trim().replace(/\/+$/, ""));
    }
  }
  if (edition?.website_url) {
    try {
      const parsed = new URL(edition.website_url);
      allowed.add(parsed.origin);
    } catch {}
  }
  return Array.from(allowed);
}

function pdfEscape(text: string): string {
  return text
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, "?")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function wrapPdfLines(text: string, maxChars: number): string[] {
  const out: string[] = [];
  for (const para of text.replace(/\r\n/g, "\n").split("\n")) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    let line = "";
    for (const w of words) {
      if (!line) line = w;
      else if ((line + " " + w).length <= maxChars) line += " " + w;
      else {
        out.push(line);
        line = w;
      }
    }
    if (line) out.push(line);
    if (!words.length) out.push("");
  }
  return out;
}

/** Minimal single-font PDF built from the pasted abstract text (no file upload needed). */
function buildAbstractPdf(title: string, authorLine: string, abstract: string): Buffer {
  const pageWidth = 595;
  const pageHeight = 842;
  const margin = 56;
  const lineHeight = 15;
  const pages: string[] = [];
  let ops: string[] = [];
  let y = pageHeight - margin;
  const newPage = () => {
    if (ops.length) {
      pages.push(ops.join("\n"));
      ops = [];
    }
    y = pageHeight - margin;
  };
  const draw = (text: string, size: number, bold: boolean, maxChars: number) => {
    for (const line of wrapPdfLines(text, maxChars)) {
      if (y < margin + lineHeight) newPage();
      if (line) ops.push(`BT /${bold ? "F2" : "F1"} ${size} Tf 1 0 0 1 ${margin} ${y} Tm (${pdfEscape(line)}) Tj ET`);
      y -= lineHeight;
    }
  };
  draw(title, 14, true, 70);
  y -= 6;
  draw(authorLine, 10, false, 95);
  y -= 10;
  draw(abstract, 11, false, 90);
  if (ops.length) pages.push(ops.join("\n"));
  if (!pages.length) pages.push("");

  const objects: string[] = [];
  const firstPageId = 5;
  const pageIds = pages.map((_, i) => firstPageId + i * 2);
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`;
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
  objects[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";
  pages.forEach((content, i) => {
    const pageId = firstPageId + i * 2;
    const contentId = pageId + 1;
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`;
    objects[contentId] = `<< /Length ${Buffer.byteLength(content, "latin1")} >>\nstream\n${content}\nendstream`;
  });
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (let i = 1; i < objects.length; i++) {
    offsets[i] = Buffer.byteLength(pdf, "latin1");
    pdf += `${i} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let i = 1; i < objects.length; i++) pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, "latin1");
}

function validateZipDirectory(bytes: Buffer) {
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--)
    if (bytes.readUInt32LE(i) === 0x06054b50 && i + 22 + bytes.readUInt16LE(i + 20) === bytes.length) { eocd = i; break; }
  if (eocd < 0) throw new Error("The DOCX archive is incomplete.");
  const count = bytes.readUInt16LE(eocd + 10);
  const start = bytes.readUInt32LE(eocd + 16);
  const size = bytes.readUInt32LE(eocd + 12);
  if (bytes.readUInt16LE(eocd + 4) || bytes.readUInt16LE(eocd + 6) || bytes.readUInt16LE(eocd + 8) !== count ||
      !count || count > 3000 || start + size !== eocd) throw new Error("Unsupported DOCX archive.");
  let at = start, total = 0;
  const names = new Set<string>();
  for (let i = 0; i < count; i++) {
    if (at + 46 > eocd || bytes.readUInt32LE(at) !== 0x02014b50) throw new Error("Invalid DOCX archive.");
    const flags = bytes.readUInt16LE(at + 8), method = bytes.readUInt16LE(at + 10);
    const compressed = bytes.readUInt32LE(at + 20), expanded = bytes.readUInt32LE(at + 24);
    const length = bytes.readUInt16LE(at + 28), extra = bytes.readUInt16LE(at + 30), comment = bytes.readUInt16LE(at + 32);
    const offset = bytes.readUInt32LE(at + 42);
    const next = at + 46 + length + extra + comment;
    if ((flags & 1) || ![0, 8].includes(method) || next > eocd || compressed > bytes.length ||
        offset + 30 > start || bytes.readUInt32LE(offset) !== 0x04034b50 || expanded > MAX_PDF_SIZE || (total += expanded) > 64 * 1024 * 1024) throw new Error("Unsupported or oversized DOCX archive.");
    const name = bytes.subarray(at + 46, at + 46 + length).toString("utf8");
    if (!name || names.has(name) || /(?:^|\/)\.\.(?:\/|$)|\\|^\//.test(name) || /vbaProject\.bin$/i.test(name)) throw new Error("The DOCX archive contains unsafe content.");
    names.add(name);
    at = next;
  }
  if (at !== eocd || !names.has("[Content_Types].xml") || !names.has("word/document.xml") || !names.has("_rels/.rels")) throw new Error("The uploaded archive is not a Word document.");
}
function readZipText(file: JSZip.JSZipObject | null, cap:number): Promise<string> {
  if (!file) return Promise.reject(new Error("missing XML"));
  return new Promise((resolve,reject)=>{
    const chunks: Uint8Array[]=[];
    let size=0;
    const stream=file.nodeStream("nodebuffer");
    stream.on("data",(chunk: Buffer)=>{
      if ((size += chunk.byteLength)>cap) { stream.pause(); reject(new Error("XML too large")); return; }
      chunks.push(chunk);
    }).on("error",reject).on("end",()=>resolve(Buffer.concat(chunks).toString("utf8")));
  });
}
async function validateDocx(bytes: Buffer) {
  validateZipDirectory(bytes);
  try {
    const zip = await JSZip.loadAsync(bytes);
    const types = await readZipText(zip.file("[Content_Types].xml"),256*1024);
    const doc = await readZipText(zip.file("word/document.xml"),4*1024*1024);
    if (!types?.includes("application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml") ||
        !doc || !/\b(?:w:)?document\b/.test(doc) || /<!DOCTYPE|<!ENTITY/i.test(types + doc))
      throw new Error("not Word");
  } catch { throw new Error("The uploaded file is not a valid DOCX."); }
}

function respondWithCors(
  response: Response,
  origin: string | null,
  edition?: { allowed_embed_origins?: string[] | null; website_url?: string | null } | null,
) {
  const allowed = getAllowedOriginsForEdition(edition);
  return appendCors(response, origin, allowed);
}

export async function OPTIONS(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const { data: edition } = await getEditionBySlug(slug);
  return respondWithCors(
    new NextResponse(null, { status: 204 }),
    request.headers.get("origin"),
    edition,
  );
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const origin = request.headers.get("origin");
  const { slug } = await params;
  const { data: edition, error } = await getEditionBySlug(slug);
  if (error || !edition) return respondWithCors(NextResponse.json({ ok: false, error: { code: "not_found", message: "Conference not found" } }, { status: 404 }), origin, null);
  if (!origin || !(/^https:\/\/([a-z0-9-]+\.)*scholarvault\.in$/i.test(origin) || getAllowedOriginsForEdition(edition).includes(origin))) return NextResponse.json({error:"Website not authorized"},{status:403});
  if(Number(request.headers.get("content-length"))>22*1024*1024) return NextResponse.json({error:"Submission too large"},{status:413});
  if (!guestIntakeEnabled(edition)) return respondWithCors(NextResponse.json({ ok: false, error: { code: "disabled", message: "Guest submission is not enabled for this conference" } }, { status: 403 }), origin, edition);
  if (!["published", "submission_open", "live"].includes(edition.status) || (edition.submission_opens_at && new Date(edition.submission_opens_at) > new Date()) || (edition.submission_closes_at && new Date(edition.submission_closes_at) < new Date())) return respondWithCors(NextResponse.json({ ok: false, error: { code: "closed", message: "Abstract submission is not open" } }, { status: 409 }), origin, edition);

  const form = await request.formData();
  const title = String(form.get("title") || "").trim();
  const abstract = String(form.get("abstract") || "").trim();
  const name = String(form.get("author_name") || "").trim();
  const email = String(form.get("author_email") || "").trim().toLowerCase();
  const institution = String(form.get("institution") || "").trim() || null;
  const country = String(form.get("country") || "").trim() || null;
  const requestedTrack = String(form.get("track_id") || form.get("track") || "").trim();
  const file = form.get("paper");
  const hasFile = file instanceof File && file.size > 0;
  const fileNameLower = hasFile ? file.name.toLowerCase() : "";
  const isPdf = hasFile && (file.type === "application/pdf" || fileNameLower.endsWith(".pdf"));
  const isDocx = hasFile && (file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" || fileNameLower.endsWith(".docx"));
  const fileMime = isPdf ? "application/pdf" : isDocx ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document" : "";
  if (typeof form.get("title")!=="string" || typeof form.get("abstract")!=="string" || title.length<5 || title.length>500 || abstract.length<50 || abstract.length>10000 || title.replace(/\s+/gu," ").toLowerCase()===abstract.replace(/\s+/gu," ").toLowerCase() || !name || !/^\S+@\S+\.\S+$/.test(email)) return respondWithCors(NextResponse.json({ ok: false, error: { code: "validation", message: "Enter a distinct paper title (5-500 characters), valid abstract and author details." } }, { status: 422 }), origin, edition);
  let contact;
  try { if(!form.get("dial_region")&&countryOption(country))form.set("dial_region",countryOption(country)!.value); contact=formContact(form) } catch(e){return respondWithCors(NextResponse.json({ok:false,error:{code:"contact",message:(e as Error).message}},{status:422}),origin,edition)}
  const settings = (edition.settings ?? {}) as Record<string, any>;
  const minWords = Number(settings.abstract_words?.min ?? settings.abstract_min_words ?? 0);
  const maxWords = Number(settings.abstract_words?.max ?? settings.abstract_max_words ?? 0);
  const wordCount = abstract.split(/\s+/u).length;
  if (Number.isInteger(minWords) && Number.isInteger(maxWords) && minWords > 0 && maxWords >= minWords && maxWords <= 2000 && (wordCount < minWords || wordCount > maxWords)) {
    return respondWithCors(NextResponse.json({ ok: false, error: { code: "validation", message: `This conference requires ${minWords}–${maxWords} words. Your abstract has ${wordCount}.` } }, { status: 422 }), origin, edition);
  }
  if (hasFile && (file.size > MAX_PDF_SIZE || !fileMime)) return respondWithCors(NextResponse.json({ ok: false, error: { code: "file", message: "Upload a PDF or DOCX up to 20 MB." } }, { status: 422 }), origin, edition);
  // Validate bytes before creating a guest or submission record. ZIP magic alone is not a Word document.
  let validatedUploadBuffer: Buffer | null = null;
  if (hasFile) {
    try {
      validatedUploadBuffer = Buffer.from(await file.arrayBuffer());
      if (isDocx) await validateDocx(validatedUploadBuffer);
      else if (!validatedUploadBuffer.subarray(0, 5).equals(Buffer.from("%PDF-")) || validatedUploadBuffer.lastIndexOf("%%EOF") < Math.max(0, validatedUploadBuffer.length - 2048))
        throw new Error("Invalid PDF");
    } catch {
      return respondWithCors(NextResponse.json({ ok: false, error: { code: "file", message: `The uploaded file is not a valid ${isDocx ? "DOCX" : "PDF"}.` } }, { status: 422 }), origin, edition);
    }
  }
  let trackId: string | null = null;
  let trackName: string = requestedTrack || "General Conference Track";
  if (requestedTrack) {
    const trackQuery = supabaseAdmin.from("conference_tracks").select("id, name").eq("conference_edition_id", edition.id);
    const { data: track } = /^[0-9a-f-]{36}$/i.test(requestedTrack)
      ? await trackQuery.eq("id", requestedTrack).maybeSingle()
      : await trackQuery.eq("name", requestedTrack).maybeSingle();
    if (!track) return respondWithCors(NextResponse.json({ ok: false, error: { code: "track", message: "Choose a valid conference track." } }, { status: 422 }), origin, edition);
    trackId = track.id;
    trackName = track.name || trackName;
  }
  const { data: guest, error: guestError } = await supabaseAdmin.from("conference_guest_authors").upsert({ email, full_name: name, institution, country }, { onConflict: "email_normalized" }).select("id").single();
  if (guestError || !guest) return respondWithCors(NextResponse.json({ ok: false, error: { code: "save", message: "We could not prepare your submission." } }, { status: 500 }), origin, edition);
  const isStudentGrant =
    String(form.get("student_grant") || form.get("apply_student_grant") || "").toLowerCase() === "yes" ||
    String(form.get("grant_applicant") || "") === "true";

  const customAnswers: Record<string, any> = {
    student_grant: isStudentGrant ? "Yes (100% Fee Waiver)" : "No",
    apply_student_grant: isStudentGrant ? "yes" : "no",
    grant_applicant: isStudentGrant ? "true" : "false",
    author_name: name,
    author_email: email,
    author_institution: institution,
    author_country: country, ...contactFields(contact),
    coauthors: String(form.get("coauthors") || form.get("co_authors") || "").trim() || "None",
    ror_id: String(form.get("ror_id") || "").trim() || null,
  };

  const submissionNumber = createReference("SV", edition.series?.acronym || edition.short_name);
  const { data: submission, error: submissionError } = await supabaseAdmin.from("conference_submissions").insert({ conference_edition_id: edition.id, track_id: trackId, guest_author_id: guest.id, submission_number: submissionNumber, submission_type: "abstract", title, abstract, keywords: String(form.get("keywords") || "").split(",").map((v) => v.trim()).filter(Boolean), custom_answers: customAnswers, submission_status: "submitted", screening_status: "pending", review_status: "unassigned", decision_status: "pending", email_verification_status: "pending", submitted_at: new Date().toISOString() }).select("*").single();
  if (submissionError || !submission) return respondWithCors(NextResponse.json({ ok: false, error: { code: "save", message: "We could not save your submission." } }, { status: 500 }), origin, edition);
  let buffer: Buffer;
  let uploadMime: string;
  let uploadName: string;
  if (hasFile && validatedUploadBuffer) {
    buffer = validatedUploadBuffer;
    uploadMime = fileMime;
    uploadName = file.name;
  } else {
    // No file attached: build a plain PDF from the pasted abstract so the organizer and reviewers can still download it.
    buffer = buildAbstractPdf(title, [name, institution, country].filter(Boolean).join(", "), abstract);
    uploadMime = "application/pdf";
    uploadName = "abstract.pdf";
  }
  const cleanName = uploadName.replace(/[^A-Za-z0-9._-]/g, "_").slice(-140) || (uploadMime === "application/pdf" ? "abstract.pdf" : "abstract.docx");
  const storagePath = `${edition.id}/guest/${guest.id}/${submission.id}/v1-${cleanName}`;
  const { error: uploadError } = await supabaseAdmin.storage.from("conference-submissions").upload(storagePath, buffer, { contentType: uploadMime, upsert: false });
  if (uploadError) { await supabaseAdmin.from("conference_submissions").delete().eq("id", submission.id); return respondWithCors(NextResponse.json({ ok: false, error: { code: "upload", message: "File upload failed. Please retry." } }, { status: 500 }), origin, edition); }
  const rawToken = createGuestSecret();
  const tokenExpires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const writes = await Promise.all([
    supabaseAdmin.from("conference_submission_authors").insert({ submission_id: submission.id, user_id: null, name, email, institution, country, author_order: 1, is_corresponding: true, is_presenting: true }),
    supabaseAdmin.from("conference_submission_versions").insert({ submission_id: submission.id, version_number: 1, version_type: "original", storage_bucket: "conference-submissions", storage_path: storagePath, original_filename: uploadName, mime_type: uploadMime, file_size: buffer.length, checksum: checksum(buffer), uploaded_by_guest_id: guest.id }),
    supabaseAdmin.from("conference_submission_events").insert({ submission_id: submission.id, event_type: "guest_submission_received", new_state: { submission_status: "submitted", email_verification_status: "pending" }, actor_guest_id: guest.id, visible_to_author: true }),
    supabaseAdmin.from("conference_guest_access_tokens").insert({ submission_id: submission.id, purpose: "email_confirmation", token_hash: hashSecret(rawToken), expires_at: tokenExpires }),
    supabaseAdmin.from("conference_email_outbox").insert({
      conference_edition_id: edition.id,
      event_key: "guest_submission_confirmation",
      idempotency_key: `guest_submission_confirmation:${submission.id}`,
      recipient_email: email,
      template_key: "guest_submission_confirmation",
      template_data: {
        conferenceName: edition.name,
        conferenceTag: edition.short_name || edition.series?.acronym || "SVRIAS 2026",
        submissionNumber,
        paperTitle: title,
        recipientName: name,
        trackName,
        actionUrl: `/conference/${slug}/access?token=${encodeURIComponent(rawToken)}`,
      },
    }),
  ]);
  const failed = writes.find((result: { error?: unknown }) => result.error)?.error;
  if (failed) { await Promise.all([supabaseAdmin.storage.from("conference-submissions").remove([storagePath]), supabaseAdmin.from("conference_submissions").delete().eq("id", submission.id)]); return respondWithCors(NextResponse.json({ ok: false, error: { code: "save", message: "We could not complete your submission." } }, { status: 500 }), origin, edition); }
  await scheduleConferenceEmail(`guest_submission_confirmation:${submission.id}`);

  const salesWebhookUrl =
    (edition?.settings as Record<string, any>)?.sales_sheet_webhook_url ||
    process.env.CONFERENCE_SALES_SHEET_WEBHOOK_URL;

  if (salesWebhookUrl) {
    const isStudentGrant =
      String(form.get("student_grant") || form.get("apply_student_grant") || "").toLowerCase() === "yes" ||
      String(form.get("grant_applicant") || "") === "true";

    const webhookPayload = {
      timestamp: new Date().toISOString(),
      reference: submissionNumber,
      title,
      track: trackName,
      author_name: name,
      author_email: email,
      institution: institution || "",
      country: country || "",
      coauthors: String(form.get("coauthors") || form.get("co_authors") || "").trim() || "None",
      student_grant: isStudentGrant ? "Yes (100% Fee Waiver)" : "No",
    };

    void fetch(salesWebhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(webhookPayload),
    }).catch((err) => {
      console.warn("[Sales Sheet Sync Error]", err);
    });
  }

  return respondWithCors(NextResponse.json({ ok: true, data: { reference: submissionNumber, email, status: "email_pending" } }, { status: 201 }), origin, edition);
}
