/**
 * Bring your own video, for organizers who are not the platform admin.
 *
 * The Virtual Stage runs on ScholarVault's own Cloudflare account, which only the platform admin uses. Every other
 * organizer connects their own provider here:
 *
 *   cloudflare  Cloudflare RealtimeKit: account id, app id, API token (the same engine as our stage)
 *   livekit     LiveKit Cloud or self-hosted: server URL, API key, API secret
 *   link        a meeting link they already use (Zoom, Google Meet, Teams, Jitsi): no keys at all
 *
 * Every key is tested against the provider before it is saved. Secrets are encrypted with AES-GCM under the Worker
 * setting CONNECTOR_KEY (32 random bytes, base64) and stored in connector_connections.config as ciphertext; they
 * are never sent back to the browser. Without CONNECTOR_KEY nothing secret is stored.
 */

export type VideoProvider = "cloudflare" | "livekit" | "link";
export type VideoInput = {
  provider: VideoProvider;
  accountId?: string;
  appId?: string;
  apiToken?: string;
  url?: string;
  apiKey?: string;
  apiSecret?: string;
  link?: string;
};
export type VideoCheck = { ok: boolean; note: string; ms: number };

const enc = new TextEncoder();
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0));
const b64url = (u: Uint8Array) => b64(u).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function aesKey(secret: string) {
  const raw = unb64(secret);
  if (raw.length !== 32) throw new Error("CONNECTOR_KEY must be 32 bytes, base64.");
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function sealSecret(secret: string, plain: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aesKey(secret), enc.encode(plain)));
  return `v1.${b64(iv)}.${b64(ct)}`;
}

export async function openSecret(secret: string, sealed: string): Promise<string> {
  const [v, iv, ct] = sealed.split(".");
  if (v !== "v1" || !iv || !ct) throw new Error("Unknown secret format.");
  const out = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv) }, await aesKey(secret), unb64(ct));
  return new TextDecoder().decode(out);
}

/** A short-lived LiveKit admin token (HS256), enough to list rooms once. */
async function livekitToken(apiKey: string, apiSecret: string) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(enc.encode(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const payload = b64url(enc.encode(JSON.stringify({ iss: apiKey, sub: apiKey, nbf: now - 10, exp: now + 120, video: { roomList: true } })));
  const key = await crypto.subtle.importKey("raw", enc.encode(apiSecret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`${header}.${payload}`)));
  return `${header}.${payload}.${b64url(sig)}`;
}

const MEETING_HOSTS = [/(^|\.)zoom\.us$/, /^meet\.google\.com$/, /(^|\.)teams\.microsoft\.com$/, /(^|\.)teams\.live\.com$/, /^meet\.jit\.si$/, /(^|\.)webex\.com$/, /(^|\.)whereby\.com$/];

/** Calls the provider once with the given keys. Says plainly what came back. */
export async function checkVideo(input: VideoInput): Promise<VideoCheck> {
  const t0 = Date.now();
  const done = (ok: boolean, note: string): VideoCheck => ({ ok, note, ms: Date.now() - t0 });
  try {
    if (input.provider === "cloudflare") {
      const { accountId, appId, apiToken } = input;
      if (!accountId || !appId || !apiToken) return done(false, "Give the account ID, the RealtimeKit app ID and an API token.");
      const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/realtime/kit/${encodeURIComponent(appId)}/meetings?per_page=1`, {
        headers: { Authorization: `Bearer ${apiToken}` },
      });
      const body = (await res.json().catch(() => ({}))) as { success?: boolean; errors?: { message?: string }[]; paging?: { total_count?: number } };
      if (!res.ok || body.success === false) return done(false, body.errors?.[0]?.message ?? `Cloudflare answered ${res.status}.`);
      const n = body.paging?.total_count;
      return done(true, `RealtimeKit answered${typeof n === "number" ? `: ${n} meeting${n === 1 ? "" : "s"} on this app` : ""}.`);
    }
    if (input.provider === "livekit") {
      const { url, apiKey, apiSecret } = input;
      if (!url || !apiKey || !apiSecret) return done(false, "Give the server URL, the API key and the API secret.");
      const base = url.trim().replace(/^wss:/, "https:").replace(/^ws:/, "http:").replace(/\/+$/, "");
      if (!/^https:\/\//.test(base)) return done(false, "The server URL should start with wss:// or https://.");
      const res = await fetch(`${base}/twirp/livekit.RoomService/ListRooms`, {
        method: "POST",
        headers: { Authorization: `Bearer ${await livekitToken(apiKey, apiSecret)}`, "Content-Type": "application/json" },
        body: "{}",
      });
      if (res.status === 401 || res.status === 403) return done(false, "LiveKit refused the key or secret.");
      if (!res.ok) return done(false, `LiveKit answered ${res.status}.`);
      const body = (await res.json().catch(() => ({}))) as { rooms?: unknown[] };
      return done(true, `LiveKit answered: ${body.rooms?.length ?? 0} room${body.rooms?.length === 1 ? "" : "s"} open now.`);
    }
    if (input.provider === "link") {
      let u: URL;
      try {
        u = new URL(String(input.link ?? "").trim());
      } catch {
        return done(false, "That is not a link.");
      }
      if (u.protocol !== "https:") return done(false, "Use the https:// link.");
      const known = MEETING_HOSTS.some((r) => r.test(u.hostname));
      return done(true, known ? `A ${u.hostname} meeting link.` : `Saved as given. ${u.hostname} is not one we recognise, so check it opens.`);
    }
    return done(false, "Pick a provider.");
  } catch (e) {
    return done(false, e instanceof Error ? e.message : "The provider did not answer.");
  }
}

/** What is stored: public fields in the clear, secrets sealed. */
export async function sealVideo(key: string | undefined, input: VideoInput): Promise<Record<string, unknown>> {
  if (input.provider === "link") return { provider: "link", link: String(input.link ?? "").trim() };
  if (!key) throw new Error("This server has no CONNECTOR_KEY, so it cannot store keys safely. Ask the ScholarVault team.");
  if (input.provider === "cloudflare")
    return { provider: "cloudflare", accountId: input.accountId, appId: input.appId, apiToken: await sealSecret(key, String(input.apiToken)), tokenHint: hint(input.apiToken) };
  return { provider: "livekit", url: input.url, apiKey: input.apiKey, apiSecret: await sealSecret(key, String(input.apiSecret)), secretHint: hint(input.apiSecret) };
}

/** What the browser may see: never a secret, only its last four characters. */
export function publicVideo(config: Record<string, unknown> | null) {
  if (!config?.provider) return null;
  const { apiToken: _t, apiSecret: _s, ...rest } = config;
  return rest;
}

const hint = (s?: string) => (s && s.length > 4 ? `…${s.slice(-4)}` : "…");
