/**
 * Sentry in the app (17 Dec 2026). Off, and not even downloaded, unless the build has VITE_SENTRY_DSN (set it in
 * Cloudflare's build settings for production). Then it loads after the first paint and reports uncaught errors,
 * crashed screens (router.tsx's RouteError) and what people write on the error screen (sendFeedback).
 * Sentry off (no DSN): the same errors and notes go to our own crash log instead (POST /api/errors → client_errors),
 * once per error per visit.
 * No personal data beyond Sentry's defaults (it doesn't collect IPs or cookies unless told to); the account id only.
 */
type SentryApi = typeof import("@sentry/react");

const DSN = import.meta.env.VITE_SENTRY_DSN as string | undefined;
let sentry: Promise<SentryApi | null> | null = null;

export const sentryOn = Boolean(DSN && import.meta.env.PROD);

export function initSentry() {
  if (!sentryOn || sentry) return;
  sentry = import("@sentry/react")
    .then((S) => {
      S.init({
        dsn: DSN,
        environment: (import.meta.env.VITE_SENTRY_ENVIRONMENT as string | undefined) ?? "production",
        release: import.meta.env.VITE_RELEASE as string | undefined,
        tracesSampleRate: 0.05,
        // A page left open through a deploy reloads itself (stale-build.ts): not a bug worth a report.
        ignoreErrors: [/Failed to fetch dynamically imported module/i, /Importing a module script failed/i, /not a valid JavaScript MIME type/i],
      });
      return S;
    })
    .catch(() => null);
}

let who: string | null = null;
export function sentryUser(id: string | null) {
  who = id;
  void sentry?.then((S) => S?.setUser(id ? { id } : null));
}

const logged = new Set<string>();
function logOwn(body: { message: string; stack?: string; note?: string; kind: "crash" | "report" }) {
  const key = `${body.kind}:${body.message}:${body.note ?? ""}`;
  if (logged.has(key)) return Promise.resolve(false);
  logged.add(key);
  return fetch("/api/errors", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...body, route: location.pathname, release: import.meta.env.VITE_RELEASE ?? null, userId: who }),
    keepalive: true,
  })
    .then((r) => r.ok)
    .catch(() => false);
}

const describe = (error: unknown) => (error instanceof Error ? { message: `${error.name}: ${error.message}`, stack: error.stack } : { message: String(error) });

export function captureError(error: unknown, where?: string) {
  if (sentryOn) return void sentry?.then((S) => S?.captureException(error, where ? { tags: { where } } : undefined));
  if (import.meta.env.DEV) return; // a local edit mid-way is not a crash worth keeping
  void logOwn({ ...describe(error), kind: "crash" });
}

/** What someone wrote on the error screen: Sentry's user feedback, or our crash log when Sentry is off. */
export async function sendFeedback(message: string, error?: unknown): Promise<boolean> {
  const S = await (sentry ?? Promise.resolve(null));
  if (S) {
    S.captureFeedback({ message: message.slice(0, 2000), url: location.href });
    return true;
  }
  return logOwn({ ...(error ? describe(error) : { message: "Report from the error screen" }), note: message.slice(0, 2000), kind: "report" });
}

/** Uncaught errors and promise rejections, wherever they happen (Sentry catches its own when it's on). */
export function watchErrors() {
  if (sentryOn) return;
  window.addEventListener("error", (e) => captureError(e.error ?? e.message, "window"));
  window.addEventListener("unhandledrejection", (e) => captureError(e.reason, "promise"));
}
