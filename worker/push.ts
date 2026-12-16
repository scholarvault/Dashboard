/**
 * Push notifications for the installed web app (16 Dec 2026).
 *
 *   GET  /push/key           the VAPID public key the browser subscribes with (public)
 *   POST /push/subscribe     { endpoint, keys: { p256dh, auth }, platform? }  → pwa_push_devices (one row per device)
 *   POST /push/unsubscribe   { endpoint }
 *   POST /push/test          sends "Alerts are on" to your own devices
 *
 * withPush(db, send) wraps a request's Supabase client: every successful insert or upsert into
 * conference_notifications (decisions, reviews, payments, certificates, broadcasts) is also pushed to that person's
 * devices, after the response, through waitUntil. Rows already marked read (receipts) are not pushed. One hook, so
 * the ~20 places that write notices need no change.
 *
 * Keys: NEXT_PUBLIC_VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY (already in the environment). Sent with
 * @block65/webcrypto-web-push (RFC 8291 aes128gcm + RFC 8292 VAPID; Web Crypto, so it runs on Workers and Apple
 * accepts it). A device the push service says is gone (404/410) is removed from pwa_push_devices.
 */
import type { Hono } from "hono";
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildPushPayload, type PushSubscription, type VapidKeys } from "@block65/webcrypto-web-push";

export type PushEnv = { NEXT_PUBLIC_VAPID_PUBLIC_KEY?: string; VAPID_PRIVATE_KEY?: string; VAPID_SUBJECT?: string };
export type PushNote = { title: string; body?: string | null; url?: string | null; tag?: string };

function vapidOf(env: PushEnv): VapidKeys | null {
  if (!env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return null;
  return { subject: env.VAPID_SUBJECT || "mailto:support@scholarvault.in", publicKey: env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY };
}

/** Sends one notice to every device a person has turned alerts on for. Returns how many took it. */
export async function pushTo(env: PushEnv, db: SupabaseClient, userId: string, note: PushNote): Promise<number> {
  const vapid = vapidOf(env);
  if (!vapid || !userId) return 0;
  const devices = await db.from("pwa_push_devices").select("id,endpoint,p256dh,auth,failures").eq("user_id", userId).limit(10);
  let ok = 0;
  for (const d of devices.data ?? []) {
    const sub: PushSubscription = { endpoint: String(d.endpoint), expirationTime: null, keys: { p256dh: String(d.p256dh), auth: String(d.auth) } };
    const data = JSON.stringify({ title: note.title.slice(0, 120), body: (note.body ?? "").slice(0, 300), url: note.url || "/", tag: note.tag });
    try {
      const payload = await buildPushPayload({ data, options: { ttl: 24 * 60 * 60, urgency: "normal" } }, sub, vapid);
      const res = await fetch(sub.endpoint, payload);
      if (res.status === 404 || res.status === 410) await db.from("pwa_push_devices").delete().eq("id", d.id);
      else if (res.ok) {
        ok++;
        await db.from("pwa_push_devices").update({ last_used_at: new Date().toISOString(), failures: 0 }).eq("id", d.id);
      } else await db.from("pwa_push_devices").update({ failures: Number(d.failures ?? 0) + 1 }).eq("id", d.id);
    } catch {
      // A bad key or a network hiccup: the in-app notice is already saved, so nothing is lost.
    }
  }
  return ok;
}

type Row = { user_id?: string | null; title?: string; body?: string | null; action_url?: string | null; read_at?: string | null; notification_type?: string };

/** The new, unread notices in an insert or upsert, as pushes. */
function notesOf(values: unknown): { userId: string; note: PushNote }[] {
  const rows = (Array.isArray(values) ? values : [values]) as Row[];
  return rows
    .filter((r) => r && r.user_id && r.title && !r.read_at)
    .map((r) => ({ userId: String(r.user_id), note: { title: String(r.title), body: r.body ?? null, url: r.action_url ?? "/", tag: r.notification_type } }));
}

/**
 * Wraps a query builder so awaiting it (directly or after .select()/.single()) runs `after` once it succeeded.
 * Builder methods that return the builder itself keep the wrapper.
 */
function onSuccess<T extends object>(builder: T, after: () => void): T {
  let fired = false;
  const wrap = (target: object): object =>
    new Proxy(target, {
      get(t, key) {
        const v = (t as Record<string | symbol, unknown>)[key];
        if (key === "then" && typeof v === "function") {
          return (res?: (x: unknown) => unknown, rej?: (e: unknown) => unknown) =>
            (v as (a: (x: unknown) => unknown) => Promise<unknown>).call(t, (r: unknown) => {
              const err = (r as { error?: unknown } | null)?.error;
              if (!err && !fired) {
                fired = true;
                after();
              }
              return r;
            }).then(res, rej);
        }
        if (typeof v !== "function") return v;
        return (...a: unknown[]) => {
          const out = (v as (...x: unknown[]) => unknown).apply(t, a);
          return out && typeof out === "object" && typeof (out as { then?: unknown }).then === "function" ? wrap(out as object) : out;
        };
      },
    });
  return wrap(builder) as T;
}

/** A Supabase client whose conference_notifications writes are also pushed. `schedule` is waitUntil. */
export function withPush(db: SupabaseClient, env: PushEnv, schedule: (p: Promise<unknown>) => void): SupabaseClient {
  if (!vapidOf(env)) return db;
  return new Proxy(db, {
    get(t, key) {
      const v = (t as unknown as Record<string | symbol, unknown>)[key];
      if (key !== "from" || typeof v !== "function") return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(t) : v;
      return (table: string) => {
        const q = (v as (x: string) => Record<string, unknown>).call(t, table);
        if (table !== "conference_notifications") return q;
        return new Proxy(q, {
          get(qt, qk) {
            const qv = (qt as Record<string | symbol, unknown>)[qk];
            if ((qk === "insert" || qk === "upsert") && typeof qv === "function") {
              return (values: unknown, opts?: unknown) => {
                const notes = notesOf(values);
                const b = (qv as (a: unknown, o?: unknown) => object).call(qt, values, opts);
                if (!notes.length) return b;
                // A push failing never affects the notice, which is already saved.
                return onSuccess(b, () => schedule(Promise.all(notes.map((n) => pushTo(env, t, n.userId, n.note).catch(() => 0)))));
              };
            }
            return typeof qv === "function" ? (qv as (...a: unknown[]) => unknown).bind(qt) : qv;
          },
        });
      };
    },
  });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mountPush(app: Hono<any>) {
  app.get("/push/key", (c) => {
    const key = (c.env as PushEnv).NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    return key && (c.env as PushEnv).VAPID_PRIVATE_KEY ? c.json({ key }) : c.json({ error: "Push isn't set up on this server." }, 503);
  });

  app.post("/push/subscribe", async (c) => {
    const db = c.get("db") as SupabaseClient | undefined;
    const userId = c.get("userId") as string | undefined;
    if (!db || !userId) return c.json({ error: "Sign in first." }, 401);
    const b = (await c.req.json().catch(() => ({}))) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown }; platform?: unknown };
    const endpoint = typeof b.endpoint === "string" ? b.endpoint : "";
    if (!/^https:\/\//.test(endpoint) || endpoint.length > 1000) return c.json({ error: "That isn't a push address." }, 400);
    const p256dh = typeof b.keys?.p256dh === "string" ? b.keys.p256dh : "";
    const auth = typeof b.keys?.auth === "string" ? b.keys.auth : "";
    if (!p256dh || !auth) return c.json({ error: "The device's keys are missing." }, 400);
    const platform = typeof b.platform === "string" ? b.platform.slice(0, 40) : null;
    const r = await db.from("pwa_push_devices").upsert({ user_id: userId, endpoint, p256dh, auth, platform, failures: 0 }, { onConflict: "endpoint" }).select("id").single();
    if (r.error) return c.json({ error: r.error.message }, 500);
    return c.json({ ok: true });
  });

  app.post("/push/unsubscribe", async (c) => {
    const db = c.get("db") as SupabaseClient | undefined;
    const userId = c.get("userId") as string | undefined;
    if (!db || !userId) return c.json({ error: "Sign in first." }, 401);
    const b = (await c.req.json().catch(() => ({}))) as { endpoint?: unknown };
    if (typeof b.endpoint !== "string") return c.json({ error: "endpoint is required." }, 400);
    await db.from("pwa_push_devices").delete().eq("endpoint", b.endpoint).eq("user_id", userId);
    return c.json({ ok: true });
  });

  app.post("/push/test", async (c) => {
    const db = c.get("db") as SupabaseClient | undefined;
    const userId = c.get("userId") as string | undefined;
    if (!db || !userId) return c.json({ error: "Sign in first." }, 401);
    const n = await pushTo(c.env as PushEnv, db, userId, { title: "Alerts are on", body: "Decisions, reviews and payments will reach you here, even with ScholarVault closed.", url: "/research/settings#app", tag: "test" });
    return n ? c.json({ sent: n }) : c.json({ error: "No device took it. Turn alerts on in this browser first." }, 409);
  });
}
