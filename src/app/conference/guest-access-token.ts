/**
 * The boot script removes guest secrets before React or instrumentation starts.
 * A lexical, path-bound cache survives remounts but never persists across tabs,
 * reloads, local storage, analytics or account scopes.
 */
type Captured = { path: string; token: string };
declare global { interface Window { __svGuestAccess?: Captured } }
let captured: Captured | undefined;
const trimPath = (path: string) => path.replace(/\/$/, "");
if (typeof window !== "undefined") {
  captured = window.__svGuestAccess;
  delete window.__svGuestAccess;
}
export function guestAccessToken(path = location.pathname): string {
  return captured?.path === trimPath(path) ? captured.token : "";
}
export function clearGuestAccessToken(path = location.pathname) {
  if (captured?.path === trimPath(path)) captured = undefined;
}
