/**
 * After a deploy (17 Dec 2026). A page that stayed open still points at the old build's files, which are gone, so
 * opening another screen failed with "'text/html' is not a valid JavaScript MIME type" (the host sends the app's page
 * for a missing file) or "Failed to fetch dynamically imported module". The fix is a fresh load of the new build.
 *
 *   isStaleBuild(error)  whether an error is that
 *   reloadOnce()         reloads now, at most once in 30 seconds (so a real outage can't loop); true if it did
 *   watchStaleBuild()    reloads on Vite's preload error and on such an error that nothing caught
 */
const STALE = /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|not a valid JavaScript MIME type|Unable to preload CSS|ChunkLoadError|Loading chunk \S+ failed/i;
const KEY = "sv:stale-reload";

export function isStaleBuild(error: unknown) {
  const msg = error instanceof Error ? `${error.name} ${error.message}` : String(error ?? "");
  return STALE.test(msg);
}

export function reloadOnce() {
  try {
    const last = Number(sessionStorage.getItem(KEY) ?? 0);
    if (Date.now() - last < 30_000) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    /* private mode: still reload, the guard just isn't kept */
  }
  location.reload();
  return true;
}

export function watchStaleBuild() {
  window.addEventListener("vite:preloadError", (e) => {
    if (reloadOnce()) e.preventDefault();
  });
  window.addEventListener("unhandledrejection", (e) => {
    if (isStaleBuild(e.reason)) reloadOnce();
  });
}
