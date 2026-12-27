/**
 * Swappable WhatsApp provider adapter behind a single 4-function contract:
 *   - sendText
 *   - sendMedia
 *   - checkNumber
 *   - verifyWebhook
 *
 * Today's active engine is Evolution API v2 (including local v2.3.7 on
 * 127.0.0.1:8080 or via Cloudflare Tunnel). Switching to OpenWA (MIT) or
 * official Meta WhatsApp Cloud API requires only changing provider config.
 */

export type WhatsAppProviderKind = "evolution" | "openwa" | "meta";

export interface WhatsAppConfig {
  provider: WhatsAppProviderKind;
  baseUrl: string;
  apiKey?: string;
  instance?: string;
  webhookSecret?: string;
  verifyToken?: string;
  accessToken?: { clientId: string; clientSecret: string };
}

export interface WhatsAppConnectionStatus {
  ok: boolean;
  provider: WhatsAppProviderKind;
  state: "open" | "connecting" | "close" | "unconfigured" | "error";
  instance: string;
  instances?: string[];
  qrBase64?: string;
  pairingCode?: string;
  version?: string;
  status: number | null;
  latencyMs: number;
  detail?: string;
}

export interface WhatsAppSendResult {
  ok: boolean;
  provider: WhatsAppProviderKind;
  messageId?: string;
  remoteJid?: string;
  status: number | null;
  latencyMs: number;
  detail?: string;
  raw?: unknown;
}

export interface WhatsAppCheckResult {
  ok: boolean;
  exists: boolean;
  normalized: string;
  jid?: string;
  status: number | null;
  latencyMs: number;
  detail?: string;
}

export interface WhatsAppChatSummary {
  id: string;
  remoteJid: string;
  /** The phone JID to send to when the chat is addressed by a linked ID (@lid). */
  phoneJid?: string;
  name: string;
  unreadCount: number;
  lastMessageAt?: number;
  lastMessagePreview?: string;
  lastMessageFromMe?: boolean;
  /** A group chat (@g.us), not a person. */
  isGroup?: boolean;
  /** The labels WhatsApp has on this chat. */
  labels?: { id: string; name: string; color?: string }[];
}

export interface WhatsAppChatMessage {
  id: string;
  remoteJid: string;
  fromMe: boolean;
  text: string;
  type: string;
  timestamp: number;
  status?: "pending" | "sent" | "delivered" | "read" | "failed";
  pushName?: string;
  /** True when the message was revoked for everyone. */
  deleted?: boolean;
  /** The message this one quotes, when it is a reply. */
  quoted?: { author: string; preview: string };
  /** A poll, with the vote counts the engine has stored. */
  poll?: { name: string; options: { name: string; votes: number }[]; selectableCount: number };
  /** Media metadata, so the bubble can ask for the bytes lazily. */
  media?: { kind: "image" | "video" | "audio" | "document" | "sticker"; mimetype: string; fileName?: string; caption?: string };
  /** Reactions on this message, from both sides. */
  reactions?: { emoji: string; count: number; mine: boolean }[];
}

export type NormalizedWhatsAppEvent =
  | {
      kind: "message";
      provider: WhatsAppProviderKind;
      instance: string;
      messageId: string;
      remoteJid: string;
      phone: string;
      fromMe: boolean;
      pushName?: string;
      text: string;
      timestamp: number;
    }
  | {
      kind: "status";
      provider: WhatsAppProviderKind;
      instance: string;
      messageId: string;
      remoteJid: string;
      status: "pending" | "server_ack" | "delivery_ack" | "read" | "played" | "failed";
      timestamp: number;
    }
  | {
      kind: "connection";
      provider: WhatsAppProviderKind;
      instance: string;
      state: "open" | "connecting" | "close";
      qrBase64?: string;
    };

export interface WhatsAppAdapter {
  readonly provider: WhatsAppProviderKind;
  checkConnection(pair?:boolean | "current"): Promise<WhatsAppConnectionStatus>;
  sendText(to: string, text: string, options?: { quotedMessageId?: string; delayMs?: number }): Promise<WhatsAppSendResult>;
  sendMedia(
    to: string,
    media: string,
    options: { mediaType: "image" | "document" | "video" | "audio"; caption?: string; fileName?: string; mimeType?: string },
  ): Promise<WhatsAppSendResult>;
  checkNumber(phone: string): Promise<WhatsAppCheckResult>;
  /** Tell WhatsApp the organizer is typing, so the customer sees it. Optional: not every engine has it. */
  sendPresence?(to: string, presence: "composing" | "recording" | "paused"): Promise<{ ok: boolean; detail?: string }>;
  /** React to one message. Optional: engines without reactions return 501. */
  react?(remoteJid: string, messageId: string, fromMe: boolean, emoji: string): Promise<{ ok: boolean; detail?: string }>;
  /** Revoke one of our own messages for everyone. */
  deleteMessage?(remoteJid: string, messageId: string, fromMe: boolean): Promise<{ ok: boolean; detail?: string }>;
  /** Mark incoming messages as read, so the customer sees blue ticks. */
  markRead?(remoteJid: string, messageIds: string[]): Promise<{ ok: boolean; detail?: string }>;
  /** Fetch the bytes of one media message, for the bubble to render it. */
  mediaBase64?(remoteJid: string, messageId: string, fromMe: boolean): Promise<{ ok: boolean; base64?: string; mimetype?: string; fileName?: string; caption?: string; detail?: string }>;
  /** Chat-level actions: archive, unread, block. */
  /** Name, photo and "about" line for a contact. */
  profile?(jid: string): Promise<{ ok: boolean; name?: string; picture?: string; status?: string; isBusiness?: boolean; detail?: string }>;
  /** A business account's address, catalogue and categories. */
  businessProfile?(jid: string): Promise<{
    ok: boolean;
    business?: { description?: string; category?: string; email?: string; website?: string; address?: string; catalogue: { name: string; price?: string }[] };
    detail?: string;
  }>;
  /** The labels this WhatsApp account has made. */
  labels?(): Promise<{ ok: boolean; labels: { id: string; name: string; color?: string }[]; detail?: string }>;
  /** Add or remove one label on a chat. */
  handleLabel?(jid: string, labelId: string, action: "add" | "remove"): Promise<{ ok: boolean; detail?: string }>;
  /** A group's subject, description and members. */
  groupInfo?(jid: string): Promise<{
    ok: boolean;
    group?: { subject?: string; description?: string; size?: number; participants: { id: string; name?: string; admin?: string }[] };
    detail?: string;
  }>;

  archiveChat?(jid: string, archive: boolean): Promise<{ ok: boolean; detail?: string }>;
  markChatUnread?(jid: string): Promise<{ ok: boolean; detail?: string }>;
  blockUser?(number: string, status: "block" | "unblock"): Promise<{ ok: boolean; detail?: string }>;
  /** Polls, contacts and stickers: each is a separate engine call. */
  sendPoll?(to: string, name: string, values: string[]): Promise<WhatsAppSendResult>;
  sendContact?(to: string, fullName: string, phone: string): Promise<WhatsAppSendResult>;
  sendSticker?(to: string, sticker: string): Promise<WhatsAppSendResult>;
  verifyWebhook(request: Request, rawBody: string): Promise<boolean>;
  normalizeWebhook(payload: unknown): NormalizedWhatsAppEvent[];
  listChats(limit?: number): Promise<{ ok: boolean; chats: WhatsAppChatSummary[]; status: number | null; detail?: string }>;
  listMessages(remoteJid: string, limit?: number): Promise<{ ok: boolean; messages: WhatsAppChatMessage[]; status: number | null; detail?: string }>;
}

/**
 * WhatsApp text can carry invisible markers (U+FFFC object replacement, zero
 * width joiners, bidi marks). They render as a broken box or shift a line, so
 * every string that reaches the screen goes through here first.
 */
export function cleanText(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const out = raw
    .replace(/[\uFFFC\uFFFD\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();
  return out || undefined;
}

export function normalizePhone(raw: string): string {
  const cleaned = raw.trim().replace(/@s\.whatsapp\.net$/i, "").replace(/[^\d]/g, "");
  if (!cleaned) return "";
  if (cleaned.length === 10 && /^[6-9]/.test(cleaned)) return `91${cleaned}`;
  return cleaned;
}

/** One readable line for a stored WhatsApp message record (Evolution shape). */
export function messagePreview(record: Record<string, unknown> | null | undefined): string {
  if (!record) return "";
  const msg = (record.message ?? {}) as Record<string, unknown>;
  const pick = (key: string, field = "text") => {
    const part = msg[key] as Record<string, unknown> | undefined;
    return part && typeof part[field] === "string" ? (part[field] as string) : "";
  };
  const direct = typeof msg.conversation === "string" ? msg.conversation : "";
  if (direct) return direct;
  const extended = pick("extendedTextMessage");
  if (extended) return extended;
  const template = (msg.templateMessage ?? {}) as Record<string, unknown>;
  const hydrated = (template.hydratedTemplate ?? template.hydratedFourRowTemplate ?? {}) as Record<string, unknown>;
  if (typeof hydrated.hydratedContentText === "string" && hydrated.hydratedContentText) return hydrated.hydratedContentText;
  const captioned = pick("imageMessage", "caption") || pick("videoMessage", "caption") || pick("documentMessage", "caption");
  if (captioned) return captioned;
  if (msg.imageMessage) return "Photo";
  if (msg.videoMessage) return "Video";
  if (msg.audioMessage) return "Voice message";
  if (msg.stickerMessage) return "Sticker";
  if (msg.documentMessage) {
    const doc = msg.documentMessage as Record<string, unknown>;
    return typeof doc.fileName === "string" && doc.fileName ? doc.fileName : "Document";
  }
  if (msg.locationMessage) return "Location";
  if (msg.contactMessage) return "Contact";
  const poll = (msg.pollCreationMessageV3 ?? msg.pollCreationMessage ?? msg.pollCreationMessageV2) as Record<string, unknown> | undefined;
  if (poll && typeof poll.name === "string" && poll.name) return `Poll: ${poll.name}`;
  const reaction = msg.reactionMessage as Record<string, unknown> | undefined;
  if (reaction) {
    const emoji = String(reaction.text ?? "");
    return emoji ? `Reacted ${emoji}` : "Removed a reaction";
  }
  const protocol = msg.protocolMessage as Record<string, unknown> | undefined;
  if (protocol && String(protocol.type ?? "").toUpperCase() === "REVOKE") return "This message was deleted";
  return "";
}

/** The quoted message inside a reply, if this record is one. */
export function quotedPreview(record: Record<string, unknown> | null | undefined): { author: string; preview: string } | undefined {
  if (!record) return undefined;
  const msg = (record.message ?? {}) as Record<string, unknown>;
  const contexts: Array<Record<string, unknown>> = [];
  if (record.contextInfo && typeof record.contextInfo === "object") contexts.push(record.contextInfo as Record<string, unknown>);
  for (const key of ["extendedTextMessage", "imageMessage", "videoMessage", "documentMessage", "audioMessage", "stickerMessage"]) {
    const part = msg[key] as Record<string, unknown> | undefined;
    if (part?.contextInfo && typeof part.contextInfo === "object") contexts.push(part.contextInfo as Record<string, unknown>);
  }
  for (const ctx of contexts) {
    const quoted = ctx.quotedMessage as Record<string, unknown> | undefined;
    if (!quoted) continue;
    const preview = messagePreview({ message: quoted });
    if (!preview) continue;
    const participant = String(ctx.participant ?? "").trim();
    const author = participant ? `+${normalizePhone(participant)}` : "You";
    return { author, preview };
  }
  return undefined;
}

/** A poll record, without its votes; the votes are attached later. */
export function pollOf(record: Record<string, unknown> | null | undefined): { name: string; options: { name: string; votes: number }[]; selectableCount: number } | undefined {
  if (!record) return undefined;
  const msg = (record.message ?? {}) as Record<string, unknown>;
  const poll = (msg.pollCreationMessageV3 ?? msg.pollCreationMessage ?? msg.pollCreationMessageV2) as Record<string, unknown> | undefined;
  if (!poll) return undefined;
  const name = typeof poll.name === "string" ? poll.name : "";
  const raw = Array.isArray(poll.options) ? (poll.options as Array<Record<string, unknown>>) : [];
  const options = raw.map((o) => ({ name: String(o.optionName ?? ""), votes: 0 })).filter((o) => o.name);
  if (!name || !options.length) return undefined;
  return { name, options, selectableCount: Number(poll.selectableOptionsCount ?? 1) || 1 };
}

/** Media metadata for a record, so the bubble can fetch the bytes on demand. */
export function mediaOf(record: Record<string, unknown> | null | undefined): { kind: "image" | "video" | "audio" | "document" | "sticker"; mimetype: string; fileName?: string; caption?: string } | undefined {
  if (!record) return undefined;
  const msg = (record.message ?? {}) as Record<string, unknown>;
  const part = (key: string) => msg[key] as Record<string, unknown> | undefined;
  const str = (v: unknown) => (typeof v === "string" ? v : undefined);
  const img = part("imageMessage");
  if (img) return { kind: "image", mimetype: str(img.mimetype) ?? "image/jpeg", caption: str(img.caption) };
  const vid = part("videoMessage");
  if (vid) return { kind: "video", mimetype: str(vid.mimetype) ?? "video/mp4", caption: str(vid.caption) };
  const aud = part("audioMessage");
  if (aud) return { kind: "audio", mimetype: str(aud.mimetype) ?? "audio/ogg" };
  const doc = part("documentMessage");
  if (doc) return { kind: "document", mimetype: str(doc.mimetype) ?? "application/octet-stream", fileName: str(doc.fileName), caption: str(doc.caption) };
  const stk = part("stickerMessage");
  if (stk) return { kind: "sticker", mimetype: str(stk.mimetype) ?? "image/webp" };
  return undefined;
}

export function maskSecret(value?: string): string {
  if (!value) return "";
  const v = value.trim();
  if (v.length <= 8) return "••••••••";
  return `${v.slice(0, 4)}••••${v.slice(-4)}`;
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function hmacSha256Hex(secret: string, body: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(body));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function friendlyNetworkError(raw?: string, status?: number | null): string {
  if (raw && /abort/i.test(raw)) return "The WhatsApp engine took too long to answer. Try Refresh.";
  if (raw) return raw;
  return `HTTP ${status ?? "error"}`;
}

function trimBase(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

function mapConnectionState(raw?: string): "open" | "connecting" | "close" {
  const s = (raw ?? "").toLowerCase();
  if (s === "open" || s === "connected" || s === "ready") return "open";
  if (s === "connecting" || s === "qr" || s === "pairing") return "connecting";
  return "close";
}

async function timedJson(url: string, init: RequestInit, timeoutMs = 6000): Promise<{ ok: boolean; status: number | null; ms: number; json: unknown; text: string; error?: string }> {
  const start = Date.now();
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    // Access credentials and API keys must not follow cross-origin redirects.
    const protectedRequest = new Headers(init.headers).has("CF-Access-Client-Secret");
    const res = await fetch(url, { ...init, ...(protectedRequest ? {redirect:"manual" as const} : {}), signal: ac.signal });
    const ms = Math.max(1, Date.now() - start);
    const text = await res.text();
    let json: unknown = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }
    return { ok: res.ok, status: res.status, ms, json, text };
  } catch (err) {
    return {
      ok: false,
      status: null,
      ms: Math.max(1, Date.now() - start),
      json: null,
      text: "",
      error: err instanceof Error ? err.message : "Network error",
    };
  } finally {
    clearTimeout(timer);
  }
}

/* ── 1. Evolution API v2 Adapter ──────────────────────────── */

class EvolutionWhatsAppAdapter implements WhatsAppAdapter {
  readonly provider = "evolution" as const;
  private readonly cfg: WhatsAppConfig;

  constructor(cfg: WhatsAppConfig) {
    this.cfg = {
      ...cfg,
      baseUrl: trimBase(cfg.baseUrl || "http://127.0.0.1:8080"),
      instance: (cfg.instance || "scholarvault").trim(),
    };
  }

  private headers(): Record<string, string> {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    if (this.cfg.apiKey?.trim()) h.apikey = this.cfg.apiKey.trim();
    if (this.cfg.accessToken) {
      h["CF-Access-Client-Id"] = this.cfg.accessToken.clientId;
      h["CF-Access-Client-Secret"] = this.cfg.accessToken.clientSecret;
    }
    return h;
  }

  async checkConnection(pair:boolean | "current"=false): Promise<WhatsAppConnectionStatus> {
    const instance = this.cfg.instance || "scholarvault";
    const root = await timedJson(`${this.cfg.baseUrl}/`, { method: "GET", ...(this.cfg.accessToken ? {headers:this.headers()} : {}) }, 3500);
    if (!root.ok) {
      return {
        ok: false,
        provider: this.provider,
        state: "error",
        instance,
        status: root.status,
        latencyMs: root.ms,
        detail: root.error || `Evolution API returned HTTP ${root.status ?? "unreachable"}`,
      };
    }

    const version = typeof (root.json as Record<string, unknown> | null)?.version === "string" ? String((root.json as Record<string, unknown>).version) : undefined;
    if (!this.cfg.apiKey?.trim()) {
      return {
        ok: false,
        provider: this.provider,
        state: "unconfigured",
        instance,
        version,
        status: 401,
        latencyMs: root.ms,
        detail: `Evolution v${version ?? "2"} is reachable, but EVOLUTION_API_KEY is needed to read instances.`,
      };
    }

    // Read the requested instance directly. Listing every instance was slower than the
    // client timeout and could silently pair the first unrelated instance.
    const activeName = instance;
    const stateRes = await timedJson(`${this.cfg.baseUrl}/instance/connectionState/${encodeURIComponent(instance)}`, { method:"GET", headers:this.headers() }, 8000);
    if (!stateRes.ok) return {
      ok:false,provider:this.provider,state:"error",instance,version,status:stateRes.status,latencyMs:stateRes.ms,
      detail:stateRes.status===401?"Evolution rejected the API key.":stateRes.status===404?"Instance not found. Check the instance name.":stateRes.status?"Evolution returned HTTP "+stateRes.status:"No response from Evolution. Check the server address and retry.",
    };
    const stateObj = (stateRes.json as { instance?: { state?: string }; state?: string } | null) ?? null;
    const state = mapConnectionState(stateObj?.instance?.state ?? stateObj?.state);

    let qrBase64: string | undefined;
    let pairingCode: string | undefined;
    if (pair && (pair !== "current" || (stateObj?.instance?.state ?? stateObj?.state)==="connecting") && state !== "open" && (stateObj?.instance?.state || stateObj?.state)) {
      const qrRes = await timedJson(`${this.cfg.baseUrl}/instance/connect/${encodeURIComponent(activeName)}`, { method: "GET", headers: this.headers() }, 12000);
      if(!qrRes.ok) return {ok:false,provider:this.provider,state:"error",instance,version,status:qrRes.status,latencyMs:qrRes.ms,detail:"Evolution did not return a pairing code. Try again."};
      const qrObj = (qrRes.json as { base64?: string; pairingCode?: string; qrcode?: { base64?: string } } | null) ?? null;
      qrBase64 = qrObj?.base64 ?? qrObj?.qrcode?.base64;
      pairingCode = qrObj?.pairingCode;
    }

    return {
      ok: state === "open",
      provider: this.provider,
      state: qrBase64 || pairingCode ? "connecting" : state,
      instance: activeName,
      qrBase64,
      pairingCode,
      version,
      status: stateRes.status,
      latencyMs: stateRes.ms,
      detail: state === "open" ? `Connected to ${activeName}` : qrBase64 ? "Waiting for WhatsApp QR scan" : pairingCode ? "Use your WhatsApp pairing code" : pair ? "Evolution is still connecting. Request a fresh QR in a moment." : `Instance ${activeName} is ${state}`,
    };
  }

  /** Evolution needs the quoted message body, not just its id, to draw the reply. */
  private async quotedPayload(messageId: string): Promise<{ key: Record<string, unknown>; message: unknown } | null> {
    const instance = this.cfg.instance || "scholarvault";
    const res = await timedJson(`${this.cfg.baseUrl}/chat/findMessages/${encodeURIComponent(instance)}`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({ where: { key: { id: messageId } }, page: 1, offset: 1 }),
    }, 8000);
    const body = res.json as { messages?: { records?: Array<Record<string, unknown>> } } | Array<Record<string, unknown>> | null;
    const records = Array.isArray(body) ? body : (body?.messages?.records ?? []);
    const rec = records[0];
    if (!rec || !rec.message) return null;
    const key = (rec.key ?? {}) as Record<string, unknown>;
    return {
      key: {
        id: String(key.id ?? messageId),
        remoteJid: String(key.remoteJid ?? ""),
        fromMe: Boolean(key.fromMe),
      },
      message: rec.message,
    };
  }

  async sendText(to: string, text: string, options?: { quotedMessageId?: string; delayMs?: number }): Promise<WhatsAppSendResult> {
    const number = normalizePhone(to);
    if (!number) {
      return { ok: false, provider: this.provider, status: 400, latencyMs: 1, detail: "Invalid phone number" };
    }
    const instance = this.cfg.instance || "scholarvault";
    const body: Record<string, unknown> = {
      number,
      text,
      delay: options?.delayMs ?? 900,
    };
    if (options?.quotedMessageId) {
      // Evolution needs the quoted message body, not just its id, to draw the reply.
      const quoted = await this.quotedPayload(options.quotedMessageId);
      body.quoted = quoted ?? { key: { id: options.quotedMessageId } };
    }
    const res = await timedJson(`${this.cfg.baseUrl}/message/sendText/${encodeURIComponent(instance)}`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify(body),
    }, 25_000); // a send waits for WhatsApp to accept it; 6 s cut real messages off (12 Dec 2026)
    const j = (res.json as { key?: { id?: string; remoteJid?: string }; message?: string; error?: string } | null) ?? null;
    return {
      ok: res.ok,
      provider: this.provider,
      messageId: j?.key?.id,
      remoteJid: j?.key?.remoteJid ?? `${number}@s.whatsapp.net`,
      status: res.status,
      latencyMs: res.ms,
      detail: res.ok ? "Sent via Evolution API" : j?.message || j?.error || res.error || `HTTP ${res.status}`,
      raw: res.json,
    };
  }

  async sendPresence(to: string, presence: "composing" | "recording" | "paused"): Promise<{ ok: boolean; detail?: string }> {
    const number = normalizePhone(to);
    if (!number) return { ok: false, detail: "Invalid phone number" };
    const instance = this.cfg.instance || "scholarvault";
    const res = await timedJson(`${this.cfg.baseUrl}/chat/sendPresence/${encodeURIComponent(instance)}`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({ number, presence, delay: 0 }),
    }, 6000);
    return { ok: res.ok, detail: res.ok ? undefined : res.error || `HTTP ${res.status}` };
  }

  async sendMedia(
    to: string,
    media: string,
    options: { mediaType: "image" | "document" | "video" | "audio"; caption?: string; fileName?: string; mimeType?: string },
  ): Promise<WhatsAppSendResult> {
    const number = normalizePhone(to);
    if (!number) {
      return { ok: false, provider: this.provider, status: 400, latencyMs: 1, detail: "Invalid phone number" };
    }
    const instance = this.cfg.instance || "scholarvault";
    // The browser sends a data URL; Evolution wants the bare base64 and the mime.
    const dataMatch = /^data:([^;]+);base64,(.*)$/s.exec(media);
    const rawMedia = dataMatch ? dataMatch[2] : media;
    const mime = options.mimeType ?? dataMatch?.[1] ?? (options.mediaType === "document" ? "application/pdf" : "image/png");
    const res = await timedJson(`${this.cfg.baseUrl}/message/sendMedia/${encodeURIComponent(instance)}`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({
        number,
        mediatype: options.mediaType,
        mimetype: mime,
        caption: options.caption ?? "",
        media: rawMedia,
        fileName: options.fileName,
      }),
    }, 60_000); // a PDF upload takes longer than a text
    const j = (res.json as { key?: { id?: string; remoteJid?: string }; message?: string } | null) ?? null;
    return {
      ok: res.ok,
      provider: this.provider,
      messageId: j?.key?.id,
      remoteJid: j?.key?.remoteJid ?? `${number}@s.whatsapp.net`,
      status: res.status,
      latencyMs: res.ms,
      detail: res.ok ? "Media sent via Evolution API" : j?.message || res.error || `HTTP ${res.status}`,
      raw: res.json,
    };
  }

  async react(remoteJid: string, messageId: string, fromMe: boolean, emoji: string): Promise<{ ok: boolean; detail?: string }> {
    const instance = this.cfg.instance || "scholarvault";
    const res = await timedJson(`${this.cfg.baseUrl}/message/sendReaction/${encodeURIComponent(instance)}`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({ key: { remoteJid, fromMe, id: messageId }, reaction: emoji }),
    }, 8000);
    return { ok: res.ok, detail: res.ok ? undefined : res.error || `HTTP ${res.status}` };
  }

  async deleteMessage(remoteJid: string, messageId: string, fromMe: boolean): Promise<{ ok: boolean; detail?: string }> {
    const instance = this.cfg.instance || "scholarvault";
    const res = await timedJson(`${this.cfg.baseUrl}/chat/deleteMessageForEveryone/${encodeURIComponent(instance)}`, {
      method: "DELETE",
      headers: this.headers(),
      body: JSON.stringify({ id: messageId, remoteJid, fromMe }),
    }, 8000);
    return { ok: res.ok, detail: res.ok ? undefined : res.error || `HTTP ${res.status}` };
  }

  async markRead(remoteJid: string, messageIds: string[]): Promise<{ ok: boolean; detail?: string }> {
    if (!messageIds.length) return { ok: true };
    const instance = this.cfg.instance || "scholarvault";
    const res = await timedJson(`${this.cfg.baseUrl}/chat/markMessageAsRead/${encodeURIComponent(instance)}`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({ readMessages: messageIds.map((id) => ({ remoteJid, fromMe: false, id })) }),
    }, 8000);
    return { ok: res.ok, detail: res.ok ? undefined : res.error || `HTTP ${res.status}` };
  }

  async mediaBase64(remoteJid: string, messageId: string, fromMe: boolean): Promise<{ ok: boolean; base64?: string; mimetype?: string; fileName?: string; caption?: string; detail?: string }> {
    const instance = this.cfg.instance || "scholarvault";
    const res = await timedJson(`${this.cfg.baseUrl}/chat/getBase64FromMediaMessage/${encodeURIComponent(instance)}`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({ message: { key: { id: messageId, remoteJid, fromMe } }, convertToMp4: false }),
    }, 25000);
    const j = (res.json as {
      base64?: string;
      mimetype?: string;
      fileName?: string;
      caption?: string;
      response?: { message?: string[] };
    } | null) ?? null;
    if (!res.ok || !j?.base64) {
      const raw = j?.response?.message?.[0] ?? res.error ?? `HTTP ${res.status}`;
      // Evolution answers 400 with an empty body when WhatsApp no longer holds the bytes.
      const expired = /fetch stream/i.test(raw) || res.status === 400 || res.status === 404;
      return { ok: false, detail: expired ? "This media link expired. Open it on WhatsApp." : raw };
    }
    return { ok: true, base64: j.base64, mimetype: j.mimetype, fileName: j.fileName, caption: j.caption };
  }

  /** Name, photo and "about" line, straight from WhatsApp. */
  async profile(jid: string): Promise<{ ok: boolean; name?: string; picture?: string; status?: string; isBusiness?: boolean; detail?: string }> {
    const number = normalizePhone(jid);
    if (!number) return { ok: false, detail: "Invalid phone number" };
    const instance = this.cfg.instance || "scholarvault";
    const res = await timedJson(`${this.cfg.baseUrl}/chat/fetchProfile/${encodeURIComponent(instance)}`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({ number }),
    }, 10000);
    const j = (res.json as {
      name?: string;
      picture?: string;
      status?: { status?: string };
      isBusiness?: boolean;
      numberExists?: boolean;
    } | null) ?? null;
    if (!res.ok || !j) return { ok: false, detail: res.error || `HTTP ${res.status}` };
    return {
      ok: true,
      name: j.name,
      picture: j.picture,
      status: cleanText(j.status?.status),
      isBusiness: j.isBusiness,
    };
  }

  /** Address, catalogue and categories for a business account. */
  async businessProfile(jid: string): Promise<{
    ok: boolean;
    business?: { description?: string; category?: string; email?: string; website?: string; address?: string; catalogue: { name: string; price?: string }[] };
    detail?: string;
  }> {
    const number = normalizePhone(jid);
    if (!number) return { ok: false, detail: "Invalid phone number" };
    const instance = this.cfg.instance || "scholarvault";
    const res = await timedJson(`${this.cfg.baseUrl}/chat/fetchBusinessProfile/${encodeURIComponent(instance)}`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({ number }),
    }, 10000);
    const j = (res.json as Record<string, unknown> | null) ?? null;
    if (!res.ok || !j) return { ok: false, detail: res.error || `HTTP ${res.status}` };
    const p = ((j.businessProfile ?? j) as Record<string, unknown>) ?? {};
    const text = cleanText;
    const site = Array.isArray(p.website) ? text(p.website[0]) : text(p.website);
    const catalog = (p.catalog ?? p.catalogue) as Record<string, unknown> | undefined;
    const products = Array.isArray(catalog?.products) ? (catalog?.products as Array<Record<string, unknown>>) : [];
    return {
      ok: true,
      business: {
        description: text(p.description),
        category: text(p.category),
        email: text(p.email),
        website: site,
        address: text(p.address),
        catalogue: products
          .map((x) => ({ name: String(x.name ?? ""), price: text(x.price) }))
          .filter((x) => x.name)
          .slice(0, 8),
      },
    };
  }

  /** The labels this account has made, for the chat menu. */
  async labels(): Promise<{ ok: boolean; labels: { id: string; name: string; color?: string }[]; detail?: string }> {
    const instance = this.cfg.instance || "scholarvault";
    const res = await timedJson(`${this.cfg.baseUrl}/label/findLabels/${encodeURIComponent(instance)}`, {
      method: "GET",
      headers: this.headers(),
    }, 10000);
    const raw = res.json as unknown;
    const rows = Array.isArray(raw) ? raw : Array.isArray((raw as { labels?: unknown })?.labels) ? ((raw as { labels: unknown[] }).labels as unknown[]) : [];
    if (!res.ok) return { ok: false, labels: [], detail: res.error || `HTTP ${res.status}` };
    return {
      ok: true,
      labels: rows
        .map((r) => r as Record<string, unknown>)
        .map((r) => ({ id: String(r.id ?? r.labelId ?? ""), name: String(r.name ?? r.label ?? ""), color: typeof r.color === "string" ? r.color : undefined }))
        .filter((l) => l.id && l.name),
    };
  }

  /** Add or remove one label on a chat. */
  async handleLabel(jid: string, labelId: string, action: "add" | "remove"): Promise<{ ok: boolean; detail?: string }> {
    const number = normalizePhone(jid);
    if (!number || !labelId) return { ok: false, detail: "Missing number or label" };
    const instance = this.cfg.instance || "scholarvault";
    const res = await timedJson(`${this.cfg.baseUrl}/label/handleLabel/${encodeURIComponent(instance)}`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({ number, labelId, action }),
    }, 10000);
    return { ok: res.ok, detail: res.ok ? undefined : res.error || `HTTP ${res.status}` };
  }

  /** A group's subject, description and members. */
  async groupInfo(jid: string): Promise<{
    ok: boolean;
    group?: { subject?: string; description?: string; size?: number; participants: { id: string; name?: string; admin?: string }[] };
    detail?: string;
  }> {
    const instance = this.cfg.instance || "scholarvault";
    const res = await timedJson(`${this.cfg.baseUrl}/group/findGroupInfos/${encodeURIComponent(instance)}?groupJid=${encodeURIComponent(jid)}`, {
      method: "GET",
      headers: this.headers(),
    }, 10000);
    const j = (res.json as Record<string, unknown> | null) ?? null;
    if (!res.ok || !j) return { ok: false, detail: res.error || `HTTP ${res.status}` };
    const raw = Array.isArray(j.participants) ? (j.participants as Array<Record<string, unknown>>) : [];
    const participants = raw
      .map((p) => ({ id: String(p.id ?? p.jid ?? ""), name: typeof p.name === "string" ? p.name : undefined, admin: typeof p.admin === "string" ? p.admin : undefined }))
      .filter((p) => p.id);
    return {
      ok: true,
      group: {
        subject: cleanText(j.subject),
        description: cleanText(j.desc) ?? cleanText(j.description),
        size: Number(j.size ?? participants.length) || participants.length,
        participants,
      },
    };
  }

  /** Evolution 2.3.7 needs the chat's last message to archive or unread it. */
  private async lastMessageFor(jid: string): Promise<Record<string, unknown> | null> {
    const instance = this.cfg.instance || "scholarvault";
    const res = await timedJson(`${this.cfg.baseUrl}/chat/findChats/${encodeURIComponent(instance)}`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({}),
    }, 12000);
    const rows = Array.isArray(res.json) ? (res.json as Array<Record<string, unknown>>) : [];
    const row = rows.find((r) => {
      const last = (r.lastMessage ?? {}) as Record<string, unknown>;
      const key = (last.key ?? {}) as Record<string, unknown>;
      return String(r.remoteJid ?? "") === jid || String(key.remoteJidAlt ?? "") === jid;
    });
    const last = row?.lastMessage as Record<string, unknown> | undefined;
    if (!last) return null;
    const key = (last.key ?? {}) as Record<string, unknown>;
    return {
      key: { id: key.id, remoteJid: key.remoteJid ?? jid, fromMe: Boolean(key.fromMe) },
      messageTimestamp: last.messageTimestamp ?? Math.floor(Date.now() / 1000),
    };
  }

  async archiveChat(jid: string, archive: boolean): Promise<{ ok: boolean; detail?: string }> {
    const lastMessage = await this.lastMessageFor(jid);
    if (!lastMessage) return { ok: false, detail: "No message in this chat to anchor the archive." };
    const instance = this.cfg.instance || "scholarvault";
    const res = await timedJson(`${this.cfg.baseUrl}/chat/archiveChat/${encodeURIComponent(instance)}`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({ chat: jid, archive, lastMessage }),
    }, 10000);
    return { ok: res.ok, detail: res.ok ? undefined : res.error || `HTTP ${res.status}` };
  }

  async markChatUnread(jid: string): Promise<{ ok: boolean; detail?: string }> {
    const lastMessage = await this.lastMessageFor(jid);
    if (!lastMessage) return { ok: false, detail: "No message in this chat to anchor the unread mark." };
    const instance = this.cfg.instance || "scholarvault";
    const res = await timedJson(`${this.cfg.baseUrl}/chat/markChatUnread/${encodeURIComponent(instance)}`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({ chat: jid, lastMessage }),
    }, 10000);
    return { ok: res.ok, detail: res.ok ? undefined : res.error || `HTTP ${res.status}` };
  }

  async blockUser(number: string, status: "block" | "unblock"): Promise<{ ok: boolean; detail?: string }> {
    const instance = this.cfg.instance || "scholarvault";
    const res = await timedJson(`${this.cfg.baseUrl}/chat/updateBlockStatus/${encodeURIComponent(instance)}`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({ number: normalizePhone(number), status }),
    }, 8000);
    return { ok: res.ok, detail: res.ok ? undefined : res.error || `HTTP ${res.status}` };
  }

  /** Latest reaction per person per message, counted by emoji. */
  private async reactionCounts(): Promise<Map<string, Map<string, { count: number; mine: boolean }>>> {
    const out = new Map<string, Map<string, { count: number; mine: boolean }>>();
    const instance = this.cfg.instance || "scholarvault";
    const res = await timedJson(`${this.cfg.baseUrl}/chat/findMessages/${encodeURIComponent(instance)}`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({ where: { messageType: "reactionMessage" }, page: 1, offset: 500 }),
    }, 12000);
    const body = res.json as { messages?: { records?: Array<Record<string, unknown>> } } | null;
    // A changed reaction leaves the old record behind, so keep the newest per reactor.
    const latest = new Map<string, { emoji: string; mine: boolean; ts: number; target: string }>();
    for (const rec of body?.messages?.records ?? []) {
      const msg = (rec.message ?? {}) as Record<string, unknown>;
      const reaction = (msg.reactionMessage ?? {}) as Record<string, unknown>;
      const target = (reaction.key ?? {}) as Record<string, unknown>;
      const targetId = String(target.id ?? "");
      if (!targetId) continue;
      const key = (rec.key ?? {}) as Record<string, unknown>;
      const reactor = `${String(key.remoteJid ?? "")}|${String(key.participant ?? "")}|${Boolean(key.fromMe)}`;
      const ts = Number(rec.messageTimestamp ?? 0);
      const slot = `${targetId}|${reactor}`;
      const prev = latest.get(slot);
      if (!prev || ts >= prev.ts) {
        latest.set(slot, { emoji: String(reaction.text ?? ""), mine: Boolean(key.fromMe), ts, target: targetId });
      }
    }
    for (const value of latest.values()) {
      if (!value.emoji) continue;
      const byEmoji = out.get(value.target) ?? new Map<string, { count: number; mine: boolean }>();
      const current = byEmoji.get(value.emoji) ?? { count: 0, mine: false };
      byEmoji.set(value.emoji, { count: current.count + 1, mine: current.mine || value.mine });
      out.set(value.target, byEmoji);
    }
    return out;
  }

  /** Poll votes are stored as their own records; count them by poll id. */
  private async pollVotes(): Promise<Map<string, Map<string, number>>> {
    const out = new Map<string, Map<string, number>>();
    const instance = this.cfg.instance || "scholarvault";
    const res = await timedJson(`${this.cfg.baseUrl}/chat/findMessages/${encodeURIComponent(instance)}`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({ where: { messageType: "pollUpdateMessage" }, page: 1, offset: 300 }),
    }, 12000);
    const body = res.json as { messages?: { records?: Array<Record<string, unknown>> } } | null;
    for (const rec of body?.messages?.records ?? []) {
      const msg = (rec.message ?? {}) as Record<string, unknown>;
      const update = (msg.pollUpdateMessage ?? {}) as Record<string, unknown>;
      const vote = (update.vote ?? {}) as Record<string, unknown>;
      const key = (update.pollCreationMessageKey ?? {}) as Record<string, unknown>;
      const pollId = String(key.id ?? "");
      const selected = Array.isArray(vote.selectedOptions) ? (vote.selectedOptions as unknown[]).map(String) : [];
      if (!pollId || !selected.length) continue;
      const counts = out.get(pollId) ?? new Map<string, number>();
      for (const opt of selected) counts.set(opt, (counts.get(opt) ?? 0) + 1);
      out.set(pollId, counts);
    }
    return out;
  }

  async sendPoll(to: string, name: string, values: string[]): Promise<WhatsAppSendResult> {
    const number = normalizePhone(to);
    if (!number) return { ok: false, provider: this.provider, status: 400, latencyMs: 1, detail: "Invalid phone number" };
    const instance = this.cfg.instance || "scholarvault";
    const res = await timedJson(`${this.cfg.baseUrl}/message/sendPoll/${encodeURIComponent(instance)}`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({ number, name, selectableCount: 1, values }),
    }, 10000);
    const j = (res.json as { key?: { id?: string; remoteJid?: string }; message?: string } | null) ?? null;
    return {
      ok: res.ok,
      provider: this.provider,
      messageId: j?.key?.id,
      remoteJid: j?.key?.remoteJid ?? `${number}@s.whatsapp.net`,
      status: res.status,
      latencyMs: res.ms,
      detail: res.ok ? "Poll sent" : j?.message || res.error || `HTTP ${res.status}`,
      raw: res.json,
    };
  }

  async sendContact(to: string, fullName: string, phone: string): Promise<WhatsAppSendResult> {
    const number = normalizePhone(to);
    const contactPhone = normalizePhone(phone);
    if (!number || !contactPhone) return { ok: false, provider: this.provider, status: 400, latencyMs: 1, detail: "Invalid phone number" };
    const instance = this.cfg.instance || "scholarvault";
    const res = await timedJson(`${this.cfg.baseUrl}/message/sendContact/${encodeURIComponent(instance)}`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({ number, contact: [{ fullName, wuid: contactPhone, phoneNumber: contactPhone }] }),
    }, 10000);
    const j = (res.json as { key?: { id?: string; remoteJid?: string }; message?: string } | null) ?? null;
    return {
      ok: res.ok,
      provider: this.provider,
      messageId: j?.key?.id,
      remoteJid: j?.key?.remoteJid ?? `${number}@s.whatsapp.net`,
      status: res.status,
      latencyMs: res.ms,
      detail: res.ok ? "Contact sent" : j?.message || res.error || `HTTP ${res.status}`,
      raw: res.json,
    };
  }

  async sendSticker(to: string, sticker: string): Promise<WhatsAppSendResult> {
    const number = normalizePhone(to);
    if (!number) return { ok: false, provider: this.provider, status: 400, latencyMs: 1, detail: "Invalid phone number" };
    const instance = this.cfg.instance || "scholarvault";
    const res = await timedJson(`${this.cfg.baseUrl}/message/sendSticker/${encodeURIComponent(instance)}`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({ number, sticker }),
    }, 12000);
    const j = (res.json as { key?: { id?: string; remoteJid?: string }; message?: string } | null) ?? null;
    return {
      ok: res.ok,
      provider: this.provider,
      messageId: j?.key?.id,
      remoteJid: j?.key?.remoteJid ?? `${number}@s.whatsapp.net`,
      status: res.status,
      latencyMs: res.ms,
      detail: res.ok ? "Sticker sent" : j?.message || res.error || `HTTP ${res.status}`,
      raw: res.json,
    };
  }

  async checkNumber(phone: string): Promise<WhatsAppCheckResult> {
    const normalized = normalizePhone(phone);
    if (!normalized) {
      return { ok: false, exists: false, normalized: "", status: 400, latencyMs: 1, detail: "Invalid phone number" };
    }
    const instance = this.cfg.instance || "scholarvault";
    const res = await timedJson(`${this.cfg.baseUrl}/chat/whatsappNumbers/${encodeURIComponent(instance)}`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({ numbers: [normalized] }),
    });
    const rows = Array.isArray(res.json) ? (res.json as Array<{ exists?: boolean; jid?: string }>) : [];
    const first = rows[0];
    return {
      ok: res.ok,
      exists: Boolean(first?.exists),
      normalized,
      jid: first?.jid,
      status: res.status,
      latencyMs: res.ms,
      detail: res.ok ? (first?.exists ? "Registered on WhatsApp" : "Not registered on WhatsApp") : res.error || `HTTP ${res.status}`,
    };
  }

  async verifyWebhook(request: Request, _rawBody: string): Promise<boolean> {
    const expected = (this.cfg.webhookSecret || this.cfg.apiKey || "").trim();
    if (!expected) return true;
    const supplied =
      request.headers.get("x-webhook-secret") ||
      request.headers.get("x-evolution-secret") ||
      request.headers.get("apikey") ||
      request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ||
      new URL(request.url).searchParams.get("secret") ||
      "";
    return timingSafeEqual(supplied.trim(), expected);
  }

  normalizeWebhook(payload: unknown): NormalizedWhatsAppEvent[] {
    if (!payload || typeof payload !== "object") return [];
    const p = payload as Record<string, unknown>;
    const event = String(p.event ?? "").toUpperCase();
    const instance = String(p.instance ?? this.cfg.instance ?? "scholarvault");
    const data = (p.data ?? p) as Record<string, unknown>;

    if (event === "MESSAGES_UPSERT" || event === "SEND_MESSAGE") {
      const key = (data.key ?? {}) as Record<string, unknown>;
      const msg = (data.message ?? {}) as Record<string, unknown>;
      const remoteJid = String(key.remoteJid ?? "");
      const text =
        (msg.conversation as string | undefined) ||
        ((msg.extendedTextMessage as Record<string, unknown> | undefined)?.text as string | undefined) ||
        ((msg.imageMessage as Record<string, unknown> | undefined)?.caption as string | undefined) ||
        ((msg.documentMessage as Record<string, unknown> | undefined)?.caption as string | undefined) ||
        "";
      return [
        {
          kind: "message",
          provider: this.provider,
          instance,
          messageId: String(key.id ?? crypto.randomUUID()),
          remoteJid,
          phone: normalizePhone(remoteJid),
          fromMe: Boolean(key.fromMe),
          pushName: typeof data.pushName === "string" ? data.pushName : undefined,
          text,
          timestamp: Number(data.messageTimestamp ?? Math.floor(Date.now() / 1000)) * 1000,
        },
      ];
    }

    if (event === "MESSAGES_UPDATE") {
      const items = Array.isArray(data) ? (data as Array<Record<string, unknown>>) : [data];
      return items.map((item) => {
        const key = (item.key ?? {}) as Record<string, unknown>;
        const update = (item.update ?? item) as Record<string, unknown>;
        const rawStatus = String(update.status ?? item.status ?? "SERVER_ACK").toUpperCase();
        const status =
          rawStatus === "READ"
            ? "read"
            : rawStatus === "DELIVERY_ACK"
              ? "delivery_ack"
              : rawStatus === "PLAYED"
                ? "played"
                : rawStatus === "ERROR"
                  ? "failed"
                  : "server_ack";
        return {
          kind: "status" as const,
          provider: this.provider,
          instance,
          messageId: String(key.id ?? item.id ?? ""),
          remoteJid: String(key.remoteJid ?? item.remoteJid ?? ""),
          status,
          timestamp: Date.now(),
        };
      });
    }

    if (event === "CONNECTION_UPDATE" || event === "QRCODE_UPDATED") {
      const qrcode = (data.qrcode as Record<string, unknown> | undefined) ?? undefined;
      return [
        {
          kind: "connection",
          provider: this.provider,
          instance,
          state: mapConnectionState(String(data.state ?? (event === "QRCODE_UPDATED" ? "connecting" : "close"))),
          qrBase64: typeof qrcode?.base64 === "string" ? qrcode.base64 : undefined,
        },
      ];
    }

    return [];
  }

  /** remoteJid → saved contact name, so a chat we only ever wrote to still has a name. */
  private async contactNames(): Promise<Map<string, string>> {
    const instance = this.cfg.instance || "scholarvault";
    const out = new Map<string, string>();
    const res = await timedJson(`${this.cfg.baseUrl}/chat/findContacts/${encodeURIComponent(instance)}`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({ where: {} }),
    }, 8000);
    if (!res.ok || !Array.isArray(res.json)) return out;
    for (const row of res.json as Array<Record<string, unknown>>) {
      const jid = String(row.remoteJid ?? "");
      const name = String(row.pushName ?? "").trim() || String(row.name ?? "").trim();
      if (jid && name) out.set(jid, name);
    }
    return out;
  }

  async listChats(limit = 30): Promise<{ ok: boolean; chats: WhatsAppChatSummary[]; status: number | null; detail?: string }> {
    const instance = this.cfg.instance || "scholarvault";
    const res = await timedJson(`${this.cfg.baseUrl}/chat/findChats/${encodeURIComponent(instance)}`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({}),
    }, 12000);
    if (!res.ok || !Array.isArray(res.json)) {
      return { ok: false, chats: [], status: res.status, detail: friendlyNetworkError(res.error, res.status) };
    }
    // The chat row carries no name for a chat we only ever wrote to, and the
    // push name on our own message is the account's own label ("Você" on a
    // Portuguese phone). The contact book has the real name, so read it once.
    const contactNames = await this.contactNames();
    const chats = (res.json as Array<Record<string, unknown>>)
      .map((c) => {
        const remoteJid = String(c.remoteJid ?? c.id ?? "");
        const last = (c.lastMessage ?? null) as Record<string, unknown> | null;
        const lastKey = (last?.key ?? {}) as Record<string, unknown>;
        const phoneJid = typeof lastKey.remoteJidAlt === "string" ? lastKey.remoteJidAlt : undefined;
        const lastPushName = !lastKey.fromMe && typeof last?.pushName === "string" ? last.pushName.trim() : "";
        const chatPushName = typeof c.pushName === "string" ? c.pushName.trim() : "";
        const chatTitle = typeof c.name === "string" ? c.name.trim() : typeof c.subject === "string" ? c.subject.trim() : "";
        const pushName = contactNames.get(remoteJid) || chatPushName || lastPushName || chatTitle;
        const phone = normalizePhone(phoneJid ?? (remoteJid.endsWith("@s.whatsapp.net") ? remoteJid : ""));
        const stamp = Number(last?.messageTimestamp ?? 0);
        const updated = typeof c.updatedAt === "string" ? Date.parse(c.updatedAt) : NaN;
        const rawLabels = Array.isArray(c.labels) ? (c.labels as Array<Record<string, unknown>>) : [];
        return {
          id: String(c.id ?? remoteJid),
          remoteJid,
          phoneJid,
          name: pushName || (phone ? `+${phone}` : "Unknown"),
          unreadCount: Number(c.unreadCount ?? 0),
          lastMessageAt: stamp ? stamp * 1000 : Number.isFinite(updated) ? updated : undefined,
          lastMessagePreview: messagePreview(last),
          lastMessageFromMe: Boolean(lastKey.fromMe),
          isGroup: remoteJid.endsWith("@g.us"),
          labels: rawLabels
            .map((l) => ({ id: String(l.id ?? ""), name: String(l.name ?? ""), color: typeof l.color === "string" ? l.color : undefined }))
            .filter((l) => l.id && l.name),
        } satisfies WhatsAppChatSummary;
      })
      .filter((c) => c.remoteJid)
      .sort((a, b) => (b.lastMessageAt ?? 0) - (a.lastMessageAt ?? 0));
    // The same person can appear twice: once under a linked id and once under
    // their phone. Prefer the phone thread, which is the one we can address.
    const isPhoneJid = (jid: string) => jid.endsWith("@s.whatsapp.net");
    const byPhone = new Map<string, WhatsAppChatSummary>();
    for (const c of chats) {
      const key = c.phoneJid ?? c.remoteJid;
      const prev = byPhone.get(key);
      if (!prev) {
        byPhone.set(key, c);
        continue;
      }
      const prevPhone = isPhoneJid(prev.remoteJid);
      const curPhone = isPhoneJid(c.remoteJid);
      if (curPhone && !prevPhone) byPhone.set(key, c);
      else if (curPhone === prevPhone && (c.lastMessageAt ?? 0) > (prev.lastMessageAt ?? 0)) byPhone.set(key, c);
    }
    const deduped = [...byPhone.values()].sort((a, b) => (b.lastMessageAt ?? 0) - (a.lastMessageAt ?? 0)).slice(0, limit);
    return { ok: true, chats: deduped, status: res.status };
  }

  async listMessages(remoteJid: string, limit = 60): Promise<{ ok: boolean; messages: WhatsAppChatMessage[]; status: number | null; detail?: string }> {
    const instance = this.cfg.instance || "scholarvault";
    const res = await timedJson(`${this.cfg.baseUrl}/chat/findMessages/${encodeURIComponent(instance)}`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({ where: { key: { remoteJid } }, page: 1, offset: limit }),
    }, 12000);
    if (!res.ok) {
      return { ok: false, messages: [], status: res.status, detail: friendlyNetworkError(res.error, res.status) };
    }
    const body = res.json as { messages?: { records?: Array<Record<string, unknown>> } } | Array<Record<string, unknown>> | null;
    const records = Array.isArray(body) ? body : (body?.messages?.records ?? []);
    // Reactions arrive from the other phone under a linked id, so they are read
    // instance-wide and matched by the message they point at.
    const reactionMap = await this.reactionCounts();
    const messages = records
      .filter((m) => {
        // Reactions and revokes are stored as messages; they are not bubbles.
        const type = String(m.messageType ?? "");
        return type !== "reactionMessage" && type !== "protocolMessage";
      })
      .map((m) => {
        const key = (m.key ?? {}) as Record<string, unknown>;
        const updates = Array.isArray(m.MessageUpdate) ? (m.MessageUpdate as Array<Record<string, unknown>>) : [];
        const lastStatus = updates.length ? String(updates[updates.length - 1]?.status ?? "").toUpperCase() : "";
        const revoked =
          Boolean(key.deleted) || updates.some((u) => String(u?.status ?? "").toUpperCase() === "DELETED");
        const id = String(key.id ?? m.id ?? crypto.randomUUID());
        const byEmoji = reactionMap.get(id);
        return {
          id,
          remoteJid: String(key.remoteJid ?? remoteJid),
          fromMe: Boolean(key.fromMe),
          text: revoked ? "This message was deleted" : messagePreview(m),
          type: String(m.messageType ?? "conversation"),
          timestamp: Number(m.messageTimestamp ?? 0) * 1000,
          deleted: revoked || undefined,
          status: lastStatus
            ? lastStatus === "READ"
              ? ("read" as const)
              : lastStatus === "DELIVERY_ACK"
                ? ("delivered" as const)
                : lastStatus === "ERROR"
                  ? ("failed" as const)
                  : ("sent" as const)
            : undefined,
          pushName: typeof m.pushName === "string" ? m.pushName : undefined,
          quoted: quotedPreview(m),
          poll: pollOf(m),
          media: mediaOf(m),
          reactions: byEmoji
            ? [...byEmoji.entries()].map(([emoji, value]) => ({ emoji, count: value.count, mine: value.mine }))
            : undefined,
        } satisfies WhatsAppChatMessage;
      })
      .sort((a, b) => a.timestamp - b.timestamp);
    if (messages.some((m) => m.poll)) {
      const votes = await this.pollVotes();
      for (const m of messages) {
        if (!m.poll) continue;
        const counts = votes.get(m.id);
        m.poll.options = m.poll.options.map((o) => ({ ...o, votes: counts?.get(o.name) ?? 0 }));
      }
    }
    return { ok: true, messages, status: res.status };
  }
}

/* ── 2. OpenWA (rmyndharis/OpenWA, MIT) Adapter ───────────── */

class OpenWAWhatsAppAdapter implements WhatsAppAdapter {
  readonly provider = "openwa" as const;
  private readonly cfg: WhatsAppConfig;

  constructor(cfg: WhatsAppConfig) {
    this.cfg = {
      ...cfg,
      baseUrl: trimBase(cfg.baseUrl || "http://127.0.0.1:2785"),
      instance: (cfg.instance || "scholarvault").trim(),
    };
  }

  private headers(): Record<string, string> {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    if (this.cfg.apiKey?.trim()) h["x-api-key"] = this.cfg.apiKey.trim();
    return h;
  }

  async checkConnection(): Promise<WhatsAppConnectionStatus> {
    const session = this.cfg.instance || "scholarvault";
    const res = await timedJson(`${this.cfg.baseUrl}/api/sessions/${encodeURIComponent(session)}`, { method: "GET", headers: this.headers() }, 4500);
    const body = (res.json as { status?: string; state?: string; qr?: string } | null) ?? null;
    const state = res.ok ? mapConnectionState(body?.status ?? body?.state) : this.cfg.apiKey ? "error" : "unconfigured";
    return {
      ok: res.ok && state === "open",
      provider: this.provider,
      state,
      instance: session,
      qrBase64: body?.qr,
      status: res.status,
      latencyMs: res.ms,
      detail: res.ok ? `OpenWA session ${session} is ${state}` : res.error || `OpenWA HTTP ${res.status ?? "unreachable"}`,
    };
  }

  async sendText(to: string, text: string): Promise<WhatsAppSendResult> {
    const number = normalizePhone(to);
    if (!number) return { ok: false, provider: this.provider, status: 400, latencyMs: 1, detail: "Invalid phone number" };
    const session = this.cfg.instance || "scholarvault";
    const res = await timedJson(`${this.cfg.baseUrl}/api/${encodeURIComponent(session)}/sendText`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({ chatId: `${number}@c.us`, text }),
    });
    const j = (res.json as { id?: string; message?: string } | null) ?? null;
    return {
      ok: res.ok,
      provider: this.provider,
      messageId: j?.id,
      remoteJid: `${number}@c.us`,
      status: res.status,
      latencyMs: res.ms,
      detail: res.ok ? "Sent via OpenWA" : j?.message || res.error || `HTTP ${res.status}`,
      raw: res.json,
    };
  }

  async sendMedia(
    to: string,
    media: string,
    options: { mediaType: "image" | "document" | "video" | "audio"; caption?: string; fileName?: string },
  ): Promise<WhatsAppSendResult> {
    const number = normalizePhone(to);
    if (!number) return { ok: false, provider: this.provider, status: 400, latencyMs: 1, detail: "Invalid phone number" };
    const session = this.cfg.instance || "scholarvault";
    const res = await timedJson(`${this.cfg.baseUrl}/api/${encodeURIComponent(session)}/sendFile`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({ chatId: `${number}@c.us`, file: media, caption: options.caption ?? "", filename: options.fileName }),
    });
    const j = (res.json as { id?: string; message?: string } | null) ?? null;
    return {
      ok: res.ok,
      provider: this.provider,
      messageId: j?.id,
      remoteJid: `${number}@c.us`,
      status: res.status,
      latencyMs: res.ms,
      detail: res.ok ? "Media sent via OpenWA" : j?.message || res.error || `HTTP ${res.status}`,
      raw: res.json,
    };
  }

  async checkNumber(phone: string): Promise<WhatsAppCheckResult> {
    const normalized = normalizePhone(phone);
    if (!normalized) return { ok: false, exists: false, normalized: "", status: 400, latencyMs: 1, detail: "Invalid phone number" };
    const session = this.cfg.instance || "scholarvault";
    const res = await timedJson(`${this.cfg.baseUrl}/api/${encodeURIComponent(session)}/checkNumberStatus`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({ phone: normalized }),
    });
    const j = (res.json as { numberExists?: boolean; id?: { _serialized?: string } } | null) ?? null;
    return {
      ok: res.ok,
      exists: Boolean(j?.numberExists),
      normalized,
      jid: j?.id?._serialized,
      status: res.status,
      latencyMs: res.ms,
      detail: res.ok ? (j?.numberExists ? "Registered on WhatsApp" : "Not registered on WhatsApp") : res.error || `HTTP ${res.status}`,
    };
  }

  async verifyWebhook(request: Request, rawBody: string): Promise<boolean> {
    const secret = this.cfg.webhookSecret?.trim();
    if (!secret) return true;
    const sig = (request.headers.get("x-openwa-signature") || "").replace(/^sha256=/i, "").trim().toLowerCase();
    if (!sig) return false;
    const expected = await hmacSha256Hex(secret, rawBody);
    return timingSafeEqual(sig, expected);
  }

  normalizeWebhook(payload: unknown): NormalizedWhatsAppEvent[] {
    if (!payload || typeof payload !== "object") return [];
    const p = payload as Record<string, unknown>;
    const ev = String(p.event ?? p.type ?? "");
    const session = String(p.session ?? this.cfg.instance ?? "scholarvault");
    if (ev === "message" || p.body) {
      const from = String(p.from ?? p.chatId ?? "");
      return [
        {
          kind: "message",
          provider: this.provider,
          instance: session,
          messageId: String(p.id ?? crypto.randomUUID()),
          remoteJid: from,
          phone: normalizePhone(from),
          fromMe: Boolean(p.fromMe),
          pushName: typeof p.senderName === "string" ? p.senderName : undefined,
          text: String(p.body ?? p.caption ?? ""),
          timestamp: Number(p.timestamp ?? Math.floor(Date.now() / 1000)) * 1000,
        },
      ];
    }
    return [];
  }

  async listChats(): Promise<{ ok: boolean; chats: WhatsAppChatSummary[]; status: number | null; detail?: string }> {
    return { ok: false, chats: [], status: 501, detail: "OpenWA chat sync runs once the OpenWA engine is connected." };
  }

  async listMessages(): Promise<{ ok: boolean; messages: WhatsAppChatMessage[]; status: number | null; detail?: string }> {
    return { ok: false, messages: [], status: 501, detail: "OpenWA history runs once the OpenWA engine is connected." };
  }
}

/* ── 3. Official Meta WhatsApp Cloud API Adapter ──────────── */

class MetaCloudWhatsAppAdapter implements WhatsAppAdapter {
  readonly provider = "meta" as const;
  private readonly cfg: WhatsAppConfig;

  constructor(cfg: WhatsAppConfig) {
    this.cfg = {
      ...cfg,
      baseUrl: trimBase(cfg.baseUrl || "https://graph.facebook.com/v21.0"),
      instance: (cfg.instance || "").trim(), // phone_number_id
    };
  }

  private headers(): Record<string, string> {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    if (this.cfg.apiKey?.trim()) h.Authorization = `Bearer ${this.cfg.apiKey.trim()}`;
    return h;
  }

  async checkConnection(): Promise<WhatsAppConnectionStatus> {
    const phoneId = this.cfg.instance || "";
    if (!phoneId || !this.cfg.apiKey?.trim()) {
      return {
        ok: false,
        provider: this.provider,
        state: "unconfigured",
        instance: phoneId || "phone_number_id",
        status: null,
        latencyMs: 1,
        detail: "Provide Phone Number ID and Meta System User Access Token.",
      };
    }
    const res = await timedJson(`${this.cfg.baseUrl}/${encodeURIComponent(phoneId)}?fields=display_phone_number,verified_name,quality_rating`, {
      method: "GET",
      headers: this.headers(),
    });
    const j = (res.json as { display_phone_number?: string; verified_name?: string; error?: { message?: string } } | null) ?? null;
    return {
      ok: res.ok,
      provider: this.provider,
      state: res.ok ? "open" : "error",
      instance: j?.display_phone_number ?? phoneId,
      status: res.status,
      latencyMs: res.ms,
      detail: res.ok ? `${j?.verified_name ?? "Verified Business"} (${j?.display_phone_number ?? phoneId})` : j?.error?.message || `HTTP ${res.status ?? "error"}`,
    };
  }

  async sendText(to: string, text: string): Promise<WhatsAppSendResult> {
    const number = normalizePhone(to);
    if (!number) return { ok: false, provider: this.provider, status: 400, latencyMs: 1, detail: "Invalid phone number" };
    const phoneId = this.cfg.instance || "";
    const res = await timedJson(`${this.cfg.baseUrl}/${encodeURIComponent(phoneId)}/messages`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({ messaging_product: "whatsapp", to: number, type: "text", text: { body: text } }),
    });
    const j = (res.json as { messages?: Array<{ id?: string }>; error?: { message?: string } } | null) ?? null;
    return {
      ok: res.ok,
      provider: this.provider,
      messageId: j?.messages?.[0]?.id,
      remoteJid: `${number}@s.whatsapp.net`,
      status: res.status,
      latencyMs: res.ms,
      detail: res.ok ? "Sent via Meta Cloud API" : j?.error?.message || `HTTP ${res.status}`,
      raw: res.json,
    };
  }

  async sendMedia(
    to: string,
    media: string,
    options: { mediaType: "image" | "document" | "video" | "audio"; caption?: string; fileName?: string },
  ): Promise<WhatsAppSendResult> {
    const number = normalizePhone(to);
    if (!number) return { ok: false, provider: this.provider, status: 400, latencyMs: 1, detail: "Invalid phone number" };
    const phoneId = this.cfg.instance || "";
    const payload: Record<string, unknown> = {
      messaging_product: "whatsapp",
      to: number,
      type: options.mediaType,
      [options.mediaType]: {
        link: media,
        ...(options.caption ? { caption: options.caption } : {}),
        ...(options.mediaType === "document" && options.fileName ? { filename: options.fileName } : {}),
      },
    };
    const res = await timedJson(`${this.cfg.baseUrl}/${encodeURIComponent(phoneId)}/messages`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify(payload),
    });
    const j = (res.json as { messages?: Array<{ id?: string }>; error?: { message?: string } } | null) ?? null;
    return {
      ok: res.ok,
      provider: this.provider,
      messageId: j?.messages?.[0]?.id,
      remoteJid: `${number}@s.whatsapp.net`,
      status: res.status,
      latencyMs: res.ms,
      detail: res.ok ? "Media sent via Meta Cloud API" : j?.error?.message || `HTTP ${res.status}`,
      raw: res.json,
    };
  }

  async checkNumber(phone: string): Promise<WhatsAppCheckResult> {
    const normalized = normalizePhone(phone);
    // Meta Cloud API validates phone deliverability on send/contacts; normalize E.164 here.
    return {
      ok: Boolean(normalized),
      exists: Boolean(normalized),
      normalized,
      jid: normalized ? `${normalized}@s.whatsapp.net` : undefined,
      status: normalized ? 200 : 400,
      latencyMs: 1,
      detail: normalized ? "E.164 format ready for Meta Cloud API" : "Invalid phone number",
    };
  }

  async verifyWebhook(request: Request, rawBody: string): Promise<boolean> {
    const secret = this.cfg.webhookSecret?.trim();
    if (!secret) return true;
    const sig = (request.headers.get("x-hub-signature-256") || "").replace(/^sha256=/i, "").trim().toLowerCase();
    if (!sig) return false;
    const expected = await hmacSha256Hex(secret, rawBody);
    return timingSafeEqual(sig, expected);
  }

  normalizeWebhook(payload: unknown): NormalizedWhatsAppEvent[] {
    if (!payload || typeof payload !== "object") return [];
    const out: NormalizedWhatsAppEvent[] = [];
    const entries = ((payload as { entry?: Array<Record<string, unknown>> }).entry ?? []) as Array<Record<string, unknown>>;
    for (const entry of entries) {
      const changes = (entry.changes ?? []) as Array<{ value?: Record<string, unknown> }>;
      for (const ch of changes) {
        const val = ch.value ?? {};
        const phoneId = String(((val.metadata as Record<string, unknown> | undefined)?.phone_number_id) ?? this.cfg.instance ?? "");
        const msgs = (val.messages ?? []) as Array<Record<string, unknown>>;
        for (const m of msgs) {
          const from = String(m.from ?? "");
          out.push({
            kind: "message",
            provider: this.provider,
            instance: phoneId,
            messageId: String(m.id ?? crypto.randomUUID()),
            remoteJid: `${from}@s.whatsapp.net`,
            phone: normalizePhone(from),
            fromMe: false,
            text: String(((m.text as Record<string, unknown> | undefined)?.body) ?? ""),
            timestamp: Number(m.timestamp ?? Math.floor(Date.now() / 1000)) * 1000,
          });
        }
        const statuses = (val.statuses ?? []) as Array<Record<string, unknown>>;
        for (const s of statuses) {
          const st = String(s.status ?? "sent").toLowerCase();
          out.push({
            kind: "status",
            provider: this.provider,
            instance: phoneId,
            messageId: String(s.id ?? ""),
            remoteJid: `${String(s.recipient_id ?? "")}@s.whatsapp.net`,
            status: st === "read" ? "read" : st === "delivered" ? "delivery_ack" : st === "failed" ? "failed" : "server_ack",
            timestamp: Number(s.timestamp ?? Math.floor(Date.now() / 1000)) * 1000,
          });
        }
      }
    }
    return out;
  }

  async listChats(): Promise<{ ok: boolean; chats: WhatsAppChatSummary[]; status: number | null; detail?: string }> {
    return { ok: false, chats: [], status: 501, detail: "Meta Cloud API builds threads from inbound webhooks." };
  }

  async listMessages(): Promise<{ ok: boolean; messages: WhatsAppChatMessage[]; status: number | null; detail?: string }> {
    return { ok: false, messages: [], status: 501, detail: "Meta Cloud API builds threads from inbound webhooks." };
  }
}

export function createWhatsAppAdapter(cfg: WhatsAppConfig): WhatsAppAdapter {
  switch (cfg.provider) {
    case "openwa":
      return new OpenWAWhatsAppAdapter(cfg);
    case "meta":
      return new MetaCloudWhatsAppAdapter(cfg);
    case "evolution":
    default:
      return new EvolutionWhatsAppAdapter(cfg);
  }
}
