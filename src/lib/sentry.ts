/**
 * Sentry in the app (17 Dec 2026). Off, and not even downloaded, unless the build has VITE_SENTRY_DSN (set it in
 * Cloudflare's build settings for production). Then it loads after the first paint and reports uncaught errors,
 * crashed screens (router.tsx's RouteError) and what people write on the error screen (sendFeedback).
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

export function sentryUser(id: string | null) {
  void sentry?.then((S) => S?.setUser(id ? { id } : null));
}

export function captureError(error: unknown, where?: string) {
  void sentry?.then((S) => S?.captureException(error, where ? { tags: { where } } : undefined));
}

/** What someone wrote on the error screen, sent to Sentry's user feedback. False when Sentry is off. */
export async function sendFeedback(message: string, email?: string): Promise<boolean> {
  const S = await (sentry ?? Promise.resolve(null));
  if (!S) return false;
  S.captureFeedback({ message: message.slice(0, 2000), email, url: location.href });
  return true;
}
