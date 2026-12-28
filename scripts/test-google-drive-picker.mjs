import assert from "node:assert/strict";
import { readGoogleDriveConfig, narrowDriveToken, downloadPickedDriveFile, DRIVE_SCOPE, PDF_MIME, DOCX_MIME } from "../src/app/files/google-drive-file.ts";
let count = 0;
function check(condition) { assert(condition); count++; }
const env = {
 VITE_GOOGLE_DRIVE_PICKER_ENABLED: "true", VITE_GOOGLE_DRIVE_CLIENT_ID: "12345678-example.apps.googleusercontent.com",
 VITE_GOOGLE_DRIVE_API_KEY: "AIza00000000000000000000000000000000000", VITE_GOOGLE_DRIVE_APP_ID: "12345678",
};
check(readGoogleDriveConfig(env)?.appId === "12345678");
check(readGoogleDriveConfig({ ...env, VITE_GOOGLE_DRIVE_PICKER_ENABLED: "false" }) === null);
check(readGoogleDriveConfig({ ...env, VITE_GOOGLE_DRIVE_APP_ID: "87654321" }) === null);
check(readGoogleDriveConfig({ ...env, VITE_GOOGLE_DRIVE_API_KEY: "" }) === null);
check(narrowDriveToken({ access_token: "mock-token", scope: DRIVE_SCOPE }) === "mock-token");
check(narrowDriveToken({ access_token: "mock-token", scope: "https://www.googleapis.com/auth/drive.readonly" }) === null);
check(narrowDriveToken({ access_token: "mock-token", scope: DRIVE_SCOPE + " https://www.googleapis.com/auth/drive" }) === null);
check(narrowDriveToken({ access_token: "mock-token", scope: DRIVE_SCOPE, error: "access_denied" }) === null);
const fileId = "selected-id";
const bytes = new TextEncoder().encode("%PDF-1.5\n%%EOF");
const meta = { id: fileId, name: "Research paper", mimeType: PDF_MIME, size: String(bytes.length), trashed: false, capabilities: { canDownload: true } };
const calls = [];
function mock(overrides = {}, body = bytes) {
 return async (url, init) => {
   const u = new URL(url);
   assert.equal(u.origin, "https://www.googleapis.com");
   assert.equal(u.pathname, "/drive/v3/files/" + fileId);
   assert.equal(init.headers.Authorization, "Bearer mock-token");
   assert.equal(init.redirect, "error");
   assert.equal(init.credentials, "omit");
   calls.push([u, init]);
   return u.searchParams.has("alt") ? new Response(body) : Response.json({ ...meta, ...overrides });
 };
}
const selected = await downloadPickedDriveFile({ id: fileId, resourceKey: "mock-key", url: "https://malicious.invalid" }, "mock-token", {}, mock());
check(selected.name === "Research paper.pdf" && selected.type === PDF_MIME);
check(calls.length === 2 && calls[0][1].headers["X-Goog-Drive-Resource-Keys"] === "selected-id/mock-key");
check(await selected.text() === new TextDecoder().decode(bytes));
async function rejects(fn, match) { await assert.rejects(fn, match); count++; }
const get = (overrides, body, options) => downloadPickedDriveFile({ id: fileId }, "mock-token", options, mock(overrides, body));
await rejects(() => get({ capabilities: { canDownload: false } }), /unavailable/);
await rejects(() => get({ trashed: true }), /unavailable/);
await rejects(() => get({ id: "other-id" }), /unavailable/);
await rejects(() => get({ mimeType: "application/vnd.google-apps.document" }), /not supported/);
await rejects(() => get({ size: "99999999" }), /upload limit/);
await rejects(() => get({ size: "NaN" }), /confirm the file size/);
await rejects(() => get({ size: String(bytes.length + 1) }), /changed/);
await rejects(() => get({ size: "4" }, new Uint8Array([0, 1, 2, 3])), /PDF is not valid/);
await rejects(() => get({ mimeType: DOCX_MIME, size: "5" }, new Uint8Array([0, 1, 2, 3, 4])), /DOCX is not valid/);
await rejects(() => get({ size: "2" }, new Uint8Array(10), { maxBytes: 5 }), /upload limit/);
await rejects(() => downloadPickedDriveFile({ id: "file/other" }, "mock-token", {}, mock()), /invalid file selection/);
await rejects(() => downloadPickedDriveFile({ id: fileId, resourceKey: "a,b" }, "mock-token", {}, mock()), /invalid file selection/);
const controller = new AbortController(); controller.abort();
await rejects(() => get({}, bytes, { signal: controller.signal }), /abort/i);
console.log("Google Drive provider checks passed:", count);
