/** Google Drive file open, deliberately limited to the file selected in the official Picker.
 * No Google tokens, file metadata, or resource keys are persisted or sent to ScholarVault.
 * The caller receives a normal File, to be processed by the existing upload flow. */
export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
export const PDF_MIME = "application/pdf";
export const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
export const MAX_DRIVE_FILE_BYTES = 20 * 1024 * 1024;
export type DriveConfig = { clientId: string; developerKey: string; appId: string };
export type PickedDriveFile = { id?: unknown; resourceKey?: unknown };
export type DriveDownloadOptions = { signal?: AbortSignal; maxBytes?: number; mimeTypes?: readonly string[] };

export function readGoogleDriveConfig(env: Record<string, unknown>): DriveConfig | null {
  if (env.VITE_GOOGLE_DRIVE_PICKER_ENABLED !== "true") return null;
  const { VITE_GOOGLE_DRIVE_CLIENT_ID: clientId, VITE_GOOGLE_DRIVE_API_KEY: developerKey, VITE_GOOGLE_DRIVE_APP_ID: appId } = env;
  if (typeof clientId !== "string" || !/^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(clientId)) return null;
  if (typeof developerKey !== "string" || !/^AIza[A-Za-z0-9_-]{30,50}$/.test(developerKey)) return null;
  if (typeof appId !== "string" || !/^\d{6,20}$/.test(appId) || !clientId.startsWith(appId + "-")) return null;
  return { clientId, developerKey, appId };
}
export function narrowDriveToken(token: { access_token?: unknown; scope?: unknown; error?: unknown }) {
  if (token.error || typeof token.access_token !== "string" || !token.access_token || typeof token.scope !== "string") return null;
  const scopes = new Set(token.scope.trim().split(/\s+/));
  return scopes.size === 1 && scopes.has(DRIVE_SCOPE) ? token.access_token : null;
}
const validKey = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{1,256}$/.test(value);
const FILE_EXTENSIONS: Record<string, string> = { [PDF_MIME]: ".pdf", [DOCX_MIME]: ".docx" };
function filename(name: string, mime: string) {
  const ext = FILE_EXTENSIONS[mime];
  const clean = name.replace(/[\\/\u0000-\u001f\u007f]/g, "_").trim().slice(0, 240) || "document";
  return ext && !clean.toLowerCase().endsWith(ext) ? clean + ext : clean;
}
function safeMime(value: unknown, allowed: readonly string[]): value is string {
  return typeof value === "string" && allowed.includes(value);
}
function parseLimit(requested?: number) {
  return typeof requested === "number" && Number.isSafeInteger(requested) && requested > 0 ? Math.min(requested, MAX_DRIVE_FILE_BYTES) : MAX_DRIVE_FILE_BYTES;
}
function statusProblem(status: number) {
  if (status === 401) return "Google authorization expired. Choose the file again.";
  if (status === 403 || status === 404) return "Google Drive did not allow this download. Select another file or upload a local copy.";
  if (status === 429) return "Google Drive is busy. Please try again shortly.";
  return "Could not retrieve this Google Drive file. Try again or upload a local copy.";
}
async function cappedBlob(response: Response, mime: string, max: number): Promise<Blob> {
  const declared = response.headers.get("content-length");
  if (declared !== null && /^\d+$/.test(declared) && Number(declared) > max) {
    await response.body?.cancel();
    throw new Error("The selected file exceeds the upload limit.");
  }
  if (!response.body) throw new Error("Google Drive returned no document.");
  const reader = response.body.getReader();
  const chunks: ArrayBuffer[] = [];
  let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > max) {
        await reader.cancel();
        throw new Error("The selected file exceeds the upload limit.");
      }
      // Use an owned ArrayBuffer and never allocate more than the validated total.
      chunks.push(Uint8Array.from(value).buffer);
    }
  } finally { reader.releaseLock(); }
  if (!total) throw new Error("This Google Drive document is empty.");
  return new Blob(chunks, { type: mime });
}
export async function downloadPickedDriveFile(
  picked: PickedDriveFile,
  accessToken: string,
  options: DriveDownloadOptions = {},
  request: typeof fetch = fetch,
): Promise<File> {
  if (!validKey(picked.id) || (picked.resourceKey !== undefined && picked.resourceKey !== null && !validKey(picked.resourceKey))) {
    throw new Error("Google Drive returned an invalid file selection.");
  }
  if (!accessToken) throw new Error("Google authorization expired. Choose the file again.");
  const allowed = options.mimeTypes ?? [PDF_MIME, DOCX_MIME];
  const max = parseLimit(options.maxBytes);
  const url = new URL("https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(picked.id));
  url.searchParams.set("supportsAllDrives", "true");
  const headers: Record<string, string> = { Authorization: "Bearer " + accessToken };
  if (validKey(picked.resourceKey)) headers["X-Goog-Drive-Resource-Keys"] = picked.id + "/" + picked.resourceKey;
  const init: RequestInit = { method: "GET", headers, signal: options.signal, redirect: "error", credentials: "omit", cache: "no-store", referrerPolicy: "no-referrer" };
  // Never follow a URL from the Picker callback; validate fresh metadata for the selected ID only.
  const metadataUrl = new URL(url);
  metadataUrl.searchParams.set("fields", "id,name,mimeType,size,trashed,capabilities(canDownload)");
  const meta = await request(metadataUrl, init);
  if (!meta.ok) throw new Error(statusProblem(meta.status));
  const metadata = await meta.json() as { id?: unknown; name?: unknown; mimeType?: unknown; size?: unknown; trashed?: unknown; capabilities?: { canDownload?: unknown } };
  if (metadata.id !== picked.id || metadata.trashed !== false || metadata.capabilities?.canDownload !== true) throw new Error("This file is unavailable for download.");
  if (typeof metadata.name !== "string" || !safeMime(metadata.mimeType, allowed)) throw new Error("This file type is not supported. Select a PDF or DOCX instead.");
  // Blob file sizes are returned as decimal strings; reject malformed values, rather than guessing.
  const size = typeof metadata.size === "string" && /^\d+$/.test(metadata.size) ? Number(metadata.size) : NaN;
  if (!Number.isSafeInteger(size) || size <= 0) throw new Error("Google Drive could not confirm the file size.");
  if (size > max) throw new Error("The selected file exceeds the upload limit.");
  url.searchParams.set("alt", "media");
  const raw = await request(url, init);
  if (!raw.ok) throw new Error(statusProblem(raw.status));
  const blob = await cappedBlob(raw, metadata.mimeType, max);
  if (blob.size !== size) throw new Error("The file changed while downloading. Please select it again.");
  const magic = new Uint8Array(await blob.slice(0, 5).arrayBuffer());
  if (metadata.mimeType === PDF_MIME && new TextDecoder().decode(magic) !== "%PDF-") throw new Error("The selected PDF is not valid.");
  if (metadata.mimeType === DOCX_MIME && (magic[0] !== 0x50 || magic[1] !== 0x4b || magic[2] !== 0x03 || magic[3] !== 0x04)) throw new Error("The selected DOCX is not valid.");
  options.signal?.throwIfAborted();
  return new File([blob], filename(metadata.name, metadata.mimeType), { type: metadata.mimeType });
}
