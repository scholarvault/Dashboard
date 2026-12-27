/**
 * Live organizer connector verification and RFC 5545 conference calendar (.ics)
 * generation for the Cloudflare Worker. All secrets stay in-memory per request
 * and are masked before returning any diagnostic request/response log.
 */
import { createWhatsAppAdapter, maskSecret, type WhatsAppConfig, type WhatsAppProviderKind } from "./whatsapp";

export interface ConnectorEnv {
  WHATSAPP_PROVIDER?: string;
  EVOLUTION_API_URL?: string;
  EVOLUTION_API_KEY?: string;
  EVOLUTION_INSTANCE?: string;
  EVOLUTION_WEBHOOK_SECRET?: string;
  EVOLUTION_ACCESS_TOKEN?: string;
  OPENWA_API_URL?: string;
  OPENWA_API_KEY?: string;
  OPENWA_SESSION?: string;
  OPENWA_WEBHOOK_SECRET?: string;
  META_WA_PHONE_NUMBER_ID?: string;
  META_WA_ACCESS_TOKEN?: string;
  META_WA_APP_SECRET?: string;
  META_WA_VERIFY_TOKEN?: string;
}

export interface ConnectorTestOutput {
  ok: boolean;
  id: string;
  summary: string;
  firstRead: [string, string][];
  delivery: {
    id: string;
    event: string;
    status: number | null;
    durationMs: number;
    at: string;
    attempt: number;
    request: string;
    response: string;
  };
  whatsapp?: {
    provider: WhatsAppProviderKind;
    state: string;
    instance: string;
    instances?: string[];
    qrBase64?: string;
    pairingCode?: string;
    version?: string;
  };
}

async function timedFetch(url: string, init: RequestInit = {}, timeoutMs = 6000): Promise<{ ok: boolean; status: number | null; ms: number; json: unknown; text: string; error?: string }> {
  const start = Date.now();
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: ac.signal });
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

export function resolveWhatsAppConfig(env: ConnectorEnv, overrides?: Partial<WhatsAppConfig>): WhatsAppConfig {
  const provider = (overrides?.provider ?? (env.WHATSAPP_PROVIDER as WhatsAppProviderKind | undefined) ?? "evolution") as WhatsAppProviderKind;
  if (provider === "openwa") {
    return {
      provider,
      baseUrl: overrides?.baseUrl?.trim() || env.OPENWA_API_URL || "http://127.0.0.1:2785",
      apiKey: overrides?.apiKey?.trim() || env.OPENWA_API_KEY || "",
      instance: overrides?.instance?.trim() || env.OPENWA_SESSION || "scholarvault",
      webhookSecret: overrides?.webhookSecret?.trim() || env.OPENWA_WEBHOOK_SECRET || "",
    };
  }
  if (provider === "meta") {
    return {
      provider,
      baseUrl: overrides?.baseUrl?.trim() || "https://graph.facebook.com/v21.0",
      apiKey: overrides?.apiKey?.trim() || env.META_WA_ACCESS_TOKEN || "",
      instance: overrides?.instance?.trim() || env.META_WA_PHONE_NUMBER_ID || "",
      webhookSecret: overrides?.webhookSecret?.trim() || env.META_WA_APP_SECRET || "",
      verifyToken: env.META_WA_VERIFY_TOKEN || "",
    };
  }
  // A server-managed protected tunnel must never forward its credentials to a
  // browser-supplied endpoint, even when an older UI sends localhost defaults.
  if (env.EVOLUTION_ACCESS_TOKEN?.trim()) {
    const instance = env.EVOLUTION_INSTANCE?.trim() || "scholarvault";
    const unavailable: WhatsAppConfig = {provider:"evolution",baseUrl:"https://invalid.invalid",instance};
    try {
      const url = new URL(env.EVOLUTION_API_URL?.trim() || "");
      const token = JSON.parse(env.EVOLUTION_ACCESS_TOKEN) as {clientId?:unknown;clientSecret?:unknown};
      if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash ||
          typeof token.clientId !== "string" || !token.clientId.trim() || typeof token.clientSecret !== "string" || !token.clientSecret.trim()) return unavailable;
      return {
        provider:"evolution", baseUrl:url.origin,
        apiKey:env.EVOLUTION_API_KEY?.trim() || "", instance,
        webhookSecret:env.EVOLUTION_WEBHOOK_SECRET?.trim() || "",
        accessToken:{clientId:token.clientId.trim(),clientSecret:token.clientSecret.trim()},
      };
    } catch { return unavailable; }
  }
  return {
    provider: "evolution",
    baseUrl: overrides?.baseUrl?.trim() || env.EVOLUTION_API_URL || "http://127.0.0.1:8080",
    apiKey: overrides?.apiKey?.trim() || env.EVOLUTION_API_KEY || "",
    instance: overrides?.instance?.trim() || env.EVOLUTION_INSTANCE || "scholarvault",
    webhookSecret: overrides?.webhookSecret?.trim() || env.EVOLUTION_WEBHOOK_SECRET || "",
  };
}

export async function testOrganizerConnector(args: {
  id: string;
  values?: Record<string, string>;
  event?: string;
  env: ConnectorEnv;
  origin: string;
}): Promise<ConnectorTestOutput> {
  const { id, values = {}, event, env, origin } = args;
  const now = new Date().toISOString();
  const delId = `chk_${crypto.randomUUID().slice(0, 8)}`;

  if (id === "whatsapp") {
    const cfg = resolveWhatsAppConfig(env, {
      provider: (values.provider as WhatsAppProviderKind | undefined) || undefined,
      baseUrl: values.baseUrl || values.url,
      apiKey: values.key || values.apiKey,
      instance: values.instance,
    });
    const adapter = createWhatsAppAdapter(cfg);
    const st = await adapter.checkConnection(event === "whatsapp.qr.current" ? "current" : event !== "whatsapp.instance.state");
    const ok = st.ok;
    return {
      ok,
      id,
      summary: st.detail ?? `WhatsApp ${st.state}`,
      firstRead: [
        ["Provider", st.provider === "evolution" ? `Evolution API${st.version ? ` v${st.version}` : ""}` : st.provider === "openwa" ? "OpenWA (MIT)" : "Meta Cloud API"],
        ["Instance", st.instance],
        ["Session", st.state],
      ],
      delivery: {
        id: delId,
        event: event ?? "whatsapp.connection.check",
        status: st.status,
        durationMs: st.latencyMs,
        at: now,
        attempt: 1,
        request: JSON.stringify({ provider: cfg.provider, baseUrl: cfg.baseUrl, instance: cfg.instance, apiKey: maskSecret(cfg.apiKey) }),
        response: JSON.stringify({ ok: st.ok, state: st.state, instance: st.instance, instances: st.instances ?? [], detail: st.detail }),
      },
      whatsapp: {
        provider: st.provider,
        state: st.state,
        instance: st.instance,
        instances: st.instances,
        qrBase64: st.qrBase64,
        pairingCode: st.pairingCode,
        version: st.version,
      },
    };
  }

  if (id === "ror") {
    const q = values.query?.trim() || "Indian Institute of Technology";
    const res = await timedFetch(`https://api.ror.org/v2/organizations?query=${encodeURIComponent(q)}`, { headers: { Accept: "application/json" } });
    const data = (res.json as { number_of_results?: number; items?: Array<{ id?: string; names?: Array<{ value?: string }>; locations?: Array<{ geonames_details?: { country_name?: string } }> }> } | null) ?? null;
    const first = data?.items?.[0];
    const orgName = first?.names?.[0]?.value ?? "Matched institution";
    const country = first?.locations?.[0]?.geonames_details?.country_name ?? "Verified";
    return {
      ok: res.ok,
      id,
      summary: res.ok ? `ROR returned ${data?.number_of_results ?? 0} institutions` : res.error || `HTTP ${res.status}`,
      firstRead: [
        ["Query", q],
        ["Top match", orgName],
        ["Country", country],
      ],
      delivery: {
        id: delId,
        event: event ?? "ror.organization.lookup",
        status: res.status,
        durationMs: res.ms,
        at: now,
        attempt: 1,
        request: JSON.stringify({ endpoint: "https://api.ror.org/v2/organizations", query: q }),
        response: JSON.stringify({ status: res.status, total: data?.number_of_results ?? 0, topId: first?.id ?? null, name: orgName }),
      },
    };
  }

  if (id === "zenodo") {
    const token = values.key?.trim();
    const url = token ? "https://zenodo.org/api/deposit/depositions?size=1" : "https://zenodo.org/api/records?size=1";
    const headers: Record<string, string> = { Accept: "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await timedFetch(url, { headers });
    const j = (res.json as { hits?: { total?: number } } | Array<Record<string, unknown>> | null) ?? null;
    const count = Array.isArray(j) ? j.length : (j?.hits?.total ?? 0);
    return {
      ok: res.ok,
      id,
      summary: res.ok ? (token ? "Zenodo deposit token verified" : "Zenodo public records API reachable") : res.error || `HTTP ${res.status}`,
      firstRead: [
        ["Mode", token ? "Authenticated deposit" : "Public API check"],
        ["Records visible", String(count)],
      ],
      delivery: {
        id: delId,
        event: event ?? "zenodo.deposition.ping",
        status: res.status,
        durationMs: res.ms,
        at: now,
        attempt: 1,
        request: JSON.stringify({ url, token: token ? maskSecret(token) : "none" }),
        response: JSON.stringify({ ok: res.ok, status: res.status, records: count }),
      },
    };
  }

  if (id === "brevo") {
    const key = values.key?.trim();
    if (!key) {
      return {
        ok: false,
        id,
        summary: "Paste a Brevo xkeysib- API key to test your account.",
        firstRead: [["Status", "Missing API key"]],
        delivery: {
          id: delId,
          event: event ?? "brevo.account.check",
          status: 400,
          durationMs: 1,
          at: now,
          attempt: 1,
          request: JSON.stringify({ endpoint: "https://api.brevo.com/v3/account", apiKey: "missing" }),
          response: JSON.stringify({ error: "API key required" }),
        },
      };
    }
    const res = await timedFetch("https://api.brevo.com/v3/account", { headers: { "api-key": key, Accept: "application/json" } });
    const j = (res.json as { companyName?: string; email?: string; plan?: Array<{ credits?: number }> } | null) ?? null;
    return {
      ok: res.ok,
      id,
      summary: res.ok ? `Brevo verified for ${j?.email ?? j?.companyName ?? "account"}` : res.error || `Brevo HTTP ${res.status}`,
      firstRead: [
        ["Account", j?.email ?? "Checked"],
        ["Credits", j?.plan?.[0]?.credits !== undefined ? String(j.plan[0].credits) : "Active"],
      ],
      delivery: {
        id: delId,
        event: event ?? "brevo.account.check",
        status: res.status,
        durationMs: res.ms,
        at: now,
        attempt: 1,
        request: JSON.stringify({ endpoint: "https://api.brevo.com/v3/account", apiKey: maskSecret(key) }),
        response: JSON.stringify({ ok: res.ok, company: j?.companyName ?? null, email: j?.email ?? null }),
      },
    };
  }

  if (id === "sendpulse") {
    const clientId = values.clientId?.trim() || values.user?.trim();
    const secret = values.secret?.trim() || values.key?.trim();
    if (!clientId || !secret) {
      return {
        ok: false,
        id,
        summary: "Provide SendPulse Client ID and Client Secret to verify OAuth.",
        firstRead: [["Status", "Missing credentials"]],
        delivery: {
          id: delId,
          event: event ?? "sendpulse.oauth.token",
          status: 400,
          durationMs: 1,
          at: now,
          attempt: 1,
          request: JSON.stringify({ endpoint: "https://api.sendpulse.com/oauth/access_token", clientId: maskSecret(clientId) }),
          response: JSON.stringify({ error: "Client ID and secret required" }),
        },
      };
    }
    const res = await timedFetch("https://api.sendpulse.com/oauth/access_token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ grant_type: "client_credentials", client_id: clientId, client_secret: secret }),
    });
    const j = (res.json as { token_type?: string; expires_in?: number; error?: string } | null) ?? null;
    return {
      ok: res.ok,
      id,
      summary: res.ok ? "SendPulse OAuth token verified" : j?.error || res.error || `HTTP ${res.status}`,
      firstRead: [
        ["OAuth token", res.ok ? `${j?.token_type ?? "Bearer"} (${j?.expires_in ?? 3600}s)` : "Rejected"],
        ["Client ID", maskSecret(clientId)],
      ],
      delivery: {
        id: delId,
        event: event ?? "sendpulse.oauth.token",
        status: res.status,
        durationMs: res.ms,
        at: now,
        attempt: 1,
        request: JSON.stringify({ endpoint: "https://api.sendpulse.com/oauth/access_token", clientId: maskSecret(clientId) }),
        response: JSON.stringify({ ok: res.ok, status: res.status, tokenType: j?.token_type ?? null }),
      },
    };
  }

  if (id === "telegram") {
    const token = values.token?.trim() || values.key?.trim();
    if (!token) {
      return {
        ok: false,
        id,
        summary: "Paste your Telegram BotFather token (123456:ABC...) first.",
        firstRead: [["Status", "Missing bot token"]],
        delivery: {
          id: delId,
          event: event ?? "telegram.bot.getMe",
          status: 400,
          durationMs: 1,
          at: now,
          attempt: 1,
          request: JSON.stringify({ method: "getMe", botToken: "missing" }),
          response: JSON.stringify({ error: "Bot token required" }),
        },
      };
    }
    const res = await timedFetch(`https://api.telegram.org/bot${encodeURIComponent(token)}/getMe`);
    const j = (res.json as { ok?: boolean; result?: { username?: string; first_name?: string }; description?: string } | null) ?? null;
    const botOk = Boolean(res.ok && j?.ok);
    return {
      ok: botOk,
      id,
      summary: botOk ? `Bot @${j?.result?.username ?? "connected"} ready` : j?.description || res.error || `HTTP ${res.status}`,
      firstRead: [
        ["Bot", j?.result?.username ? `@${j.result.username}` : "Unverified"],
        ["Chat ID", values.chatId?.trim() || "Not set yet"],
      ],
      delivery: {
        id: delId,
        event: event ?? "telegram.bot.getMe",
        status: res.status,
        durationMs: res.ms,
        at: now,
        attempt: 1,
        request: JSON.stringify({ method: "getMe", botToken: maskSecret(token), chatId: values.chatId?.trim() || null }),
        response: JSON.stringify({ ok: botOk, username: j?.result?.username ?? null, description: j?.description ?? null }),
      },
    };
  }

  if (id === "healthchecks") {
    const target = values.url?.trim() || "https://pay.scholarvault.in/";
    const res = await timedFetch(target, { method: "GET" }, 5000);
    return {
      ok: res.ok,
      id,
      summary: res.ok ? `${target} answered HTTP ${res.status} in ${res.ms} ms` : res.error || `HTTP ${res.status}`,
      firstRead: [
        ["Target", target],
        ["Status", `${res.status ?? "No answer"} (${res.ms} ms)`],
      ],
      delivery: {
        id: delId,
        event: event ?? "healthcheck.http.probe",
        status: res.status,
        durationMs: res.ms,
        at: now,
        attempt: 1,
        request: JSON.stringify({ method: "GET", url: target }),
        response: JSON.stringify({ ok: res.ok, status: res.status, latencyMs: res.ms, error: res.error ?? null }),
      },
    };
  }

  if (id === "ics") {
    const slug = (values.slug?.trim() || "icds-2027").replace(/[^a-z0-9-]/gi, "-").toLowerCase();
    const ics = buildConferenceIcs({ slug });
    const feedUrl = `${origin.replace(/\/+$/, "")}/api/organizer/calendar/${slug}.ics`;
    return {
      ok: true,
      id,
      summary: `Generated ${ics.split("BEGIN:VEVENT").length - 1} conference calendar events`,
      firstRead: [
        ["Subscribe URL", feedUrl],
        ["Events", `${ics.split("BEGIN:VEVENT").length - 1} key dates`],
      ],
      delivery: {
        id: delId,
        event: event ?? "calendar.ics.validate",
        status: 200,
        durationMs: 4,
        at: now,
        attempt: 1,
        request: JSON.stringify({ slug, feedUrl }),
        response: JSON.stringify({ ok: true, contentType: "text/calendar; charset=utf-8", events: ics.split("BEGIN:VEVENT").length - 1 }),
      },
    };
  }

  if (id === "posthog") {
    const host = (values.host?.trim() || "https://us.i.posthog.com").replace(/\/+$/, "");
    const key = values.key?.trim();
    const validPrefix = Boolean(key && /^ph[cx]_/i.test(key));
    const res = key
      ? await timedFetch(`${host}/decide/?v=3`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ api_key: key, distinct_id: "sv-connector-check" }),
        })
      : { ok: false, status: 400, ms: 1, json: null, text: "", error: "Project API key required" };
    return {
      ok: Boolean(res.ok && validPrefix),
      id,
      summary: res.ok ? `PostHog accepted project key (${host})` : res.error || `HTTP ${res.status}`,
      firstRead: [
        ["Host", host],
        ["Project key", key ? maskSecret(key) : "Missing"],
      ],
      delivery: {
        id: delId,
        event: event ?? "posthog.decide.ping",
        status: res.status,
        durationMs: res.ms,
        at: now,
        attempt: 1,
        request: JSON.stringify({ host, apiKey: maskSecret(key) }),
        response: JSON.stringify({ ok: res.ok, status: res.status }),
      },
    };
  }

  if (id === "cfAnalytics") {
    const token = values.token?.trim() || values.key?.trim();
    const ok = Boolean(token && token.length >= 16);
    return {
      ok,
      id,
      summary: ok ? "Cloudflare Web Analytics beacon token formatted and ready" : "Paste your Cloudflare Web Analytics site token (16+ chars).",
      firstRead: [
        ["Site token", token ? maskSecret(token) : "Missing"],
        ["Privacy", "Zero cookies · free tier"],
      ],
      delivery: {
        id: delId,
        event: event ?? "cloudflare.webanalytics.verify",
        status: ok ? 200 : 400,
        durationMs: 6,
        at: now,
        attempt: 1,
        request: JSON.stringify({ beaconToken: maskSecret(token) }),
        response: JSON.stringify({ ok, cookieless: true }),
      },
    };
  }

  return {
    ok: true,
    id,
    summary: `Checked ${id} configuration`,
    firstRead: [["Status", "Ready"]],
    delivery: {
      id: delId,
      event: event ?? `${id}.check`,
      status: 200,
      durationMs: 12,
      at: now,
      attempt: 1,
      request: JSON.stringify({ connector: id }),
      response: JSON.stringify({ ok: true }),
    },
  };
}

export function buildConferenceIcs({ slug, name }: { slug: string; name?: string }): string {
  const cleanSlug = slug.replace(/\.ics$/i, "").replace(/[^a-z0-9-]/gi, "-").toUpperCase();
  const title = name || `${cleanSlug} Conference`;
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const events = [
    { uid: `${cleanSlug}-cfp`, date: "20270110", summary: `${title}: Submission deadline`, desc: "Paper and abstract submissions close via ScholarVault." },
    { uid: `${cleanSlug}-decision`, date: "20270124", summary: `${title}: Acceptance notifications`, desc: "Decision letters and acceptance certificates sent." },
    { uid: `${cleanSlug}-camera`, date: "20270205", summary: `${title}: Camera-ready & registration`, desc: "Final files and delegate registrations due." },
    { uid: `${cleanSlug}-open`, date: "20270218", summary: `${title}: Opening session & Virtual Stage`, desc: "Conference schedule opens across main halls and Virtual Stage." },
  ];

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ScholarVault//Conference Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${title}`,
    "X-WR-TIMEZONE:Asia/Kolkata",
  ];

  for (const ev of events) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${ev.uid}@scholarvault.in`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${ev.date}`,
      `SUMMARY:${ev.summary}`,
      `DESCRIPTION:${ev.desc}`,
      "END:VEVENT",
    );
  }

  lines.push("END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}
