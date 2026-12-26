/** Browser-side convenience checks; the API must independently validate the file bytes. */
export const MAX_ABSTRACT_ATTACHMENT = 20 * 1024 * 1024;
export function validateAbstractAttachment(file: Pick<File, "name" | "size"> | null): string | undefined {
  if (!file) return;
  if (!/\.(pdf|docx)$/i.test(file.name)) return "Attach a PDF or DOCX file.";
  if (!file.size) return "The attachment is empty. Choose another file or remove it.";
  if (file.size > MAX_ABSTRACT_ATTACHMENT) return "The attachment exceeds 20 MB.";
}
