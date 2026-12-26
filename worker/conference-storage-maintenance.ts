import type { SupabaseClient } from "@supabase/supabase-js";
const BUCKET = "conference-submissions";
const LIMIT = 20 * 1024 * 1024;
const PDF = "application/pdf";
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

// One narrowly scoped configuration migration. Use the supported Storage API,
// never modify storage.buckets/objects via SQL. No credential is returned or logged.
export async function enableConferenceDocxMime(db: Pick<SupabaseClient, "storage">): Promise<"updated" | "already" | "unexpected" | "failed"> {
  const before = await db.storage.getBucket(BUCKET);
  const bucket = before.data;
  if (before.error || !bucket) return "failed";
  // Refuse to change any visibility, size or MIME setting not matching the
  // verified production baseline (private, 20 MB, PDF only).
  if (bucket.id !== BUCKET || bucket.public !== false || Number(bucket.file_size_limit) !== LIMIT || !Array.isArray(bucket.allowed_mime_types)) return "unexpected";
  const types = bucket.allowed_mime_types;
  if (types.length === 2 && types.includes(PDF) && types.includes(DOCX)) return "already";
  if (types.length !== 1 || types[0] !== PDF) return "unexpected";
  const update = await db.storage.updateBucket(BUCKET, { public:false, fileSizeLimit:LIMIT, allowedMimeTypes:[PDF,DOCX] });
  if (update.error) return "failed";
  const after = await db.storage.getBucket(BUCKET);
  if (after.error || !after.data || after.data.public !== false || Number(after.data.file_size_limit)!==LIMIT ||
    !Array.isArray(after.data.allowed_mime_types) || after.data.allowed_mime_types.length!==2 ||
    !after.data.allowed_mime_types.includes(PDF) || !after.data.allowed_mime_types.includes(DOCX)) return "failed";
  return "updated";
}
