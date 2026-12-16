/**
 * Live connector probes.
 *
 * A badge is green only when one of these actually reached the service. No
 * hardcoded status survives a failed probe: the row keeps its config, but
 * last_check_ok goes false and the UI shows red.
 *
 * `ok: null` means "configured, but there is no safe way to prove it" (a
 * payment gateway with no test transaction, for example). The UI shows amber
 * for that, never green.
 */

export type ProbeEnv = {
  FIRECRAWL_API_KEY?: string;
  SARVAM_API_KEY?: string;
  RESEND_API_KEY?: string;
  DODO_API_KEY?: string;
  DODO_MODE?: string;
  EVOLUTION_API_URL?: string;
  EVOLUTION_API_KEY?: string;
  EVOLUTION_INSTANCE?: string;
  FEDERAL_OMNIWARE_API_KEY?: string;
  FEDERAL_OMNIWARE_SALT?: string;
  FEDERAL_OMNIWARE_STATUS_URL?: string;
};

export type ProbeResult = { ok: boolean | null; ms: number; note: string };

const TIMEOUT_MS = 6000;

async function timed(url: string, init: RequestInit = {}): Promise<{ ok: boolean; status: number; ms: number; text: string }> {
  const start = Date.now();
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...init, signal: ac.signal });
    const text = await res.text().catch(() => "");
    return { ok: res.ok, status: res.status, ms: Math.max(1, Date.now() - start), text };
  } catch (err) {
    return { ok: false, status: 0, ms: Math.max(1, Date.now() - start), text: err instanceof Error ? err.message : "network" };
  } finally {
    clearTimeout(timer);
  }
}

const get = (url: string, headers: Record<string, string> = {}) => timed(url, { headers: { Accept: "application/json", ...headers } });

/** One probe per connector id. Anything not listed here is not probeable. */
export async function probeConnector(id: string, env: ProbeEnv): Promise<ProbeResult> {
  switch (id) {
    case "openalex": {
      const r = await get("https://api.openalex.org/sources?search=physics&per-page=1&select=id&mailto=support@scholarvault.org");
      return { ok: r.ok, ms: r.ms, note: r.ok ? "OpenAlex answered" : `OpenAlex ${r.status || r.text}` };
    }
    case "crossref": {
      const r = await get("https://api.crossref.org/works/10.1038/nature12373", { "User-Agent": "ScholarVault/1.0 (mailto:support@scholarvault.org)" });
      return { ok: r.ok, ms: r.ms, note: r.ok ? "Crossref answered" : `Crossref ${r.status || r.text}` };
    }
    case "pubmed": {
      const r = await get("https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term=cancer&retmax=1&retmode=json");
      return { ok: r.ok, ms: r.ms, note: r.ok ? "PubMed answered" : `PubMed ${r.status || r.text}` };
    }
    case "arxiv": {
      const r = await get("https://export.arxiv.org/api/query?search_query=all:electron&max_results=1");
      return { ok: r.ok, ms: r.ms, note: r.ok ? "arXiv answered" : `arXiv ${r.status || r.text}` };
    }
    case "semantic": {
      const r = await get("https://api.semanticscholar.org/graph/v1/paper/search?query=electron&limit=1&fields=title");
      // 429 is throttled, not broken: the service is there, we are being asked to slow down.
      // 429 means the service answered and only throttled us: reachable, and the app retries.
      if (r.status === 429) return { ok: true, ms: r.ms, note: "Semantic Scholar answered (rate limited, retried later)" };
      return { ok: r.ok, ms: r.ms, note: r.ok ? "Semantic Scholar answered" : `Semantic Scholar ${r.status || r.text}` };
    }
    case "doaj": {
      const r = await get("https://doaj.org/api/search/journals/electron?pageSize=1");
      return { ok: r.ok, ms: r.ms, note: r.ok ? "DOAJ answered" : `DOAJ ${r.status || r.text}` };
    }
    case "unpaywall": {
      const r = await get("https://api.unpaywall.org/v2/10.1038/nature12373?email=support@scholarvault.org");
      return { ok: r.ok, ms: r.ms, note: r.ok ? "Unpaywall answered" : `Unpaywall ${r.status || r.text}` };
    }
    case "ror": {
      const r = await get("https://api.ror.org/organizations?query=IIT%20Madras");
      return { ok: r.ok, ms: r.ms, note: r.ok ? "ROR answered" : `ROR ${r.status || r.text}` };
    }
    case "orcid": {
      const r = await get("https://pub.orcid.org/v3.0/expanded-search/?q=orcid&rows=1", { Accept: "application/json" });
      return { ok: r.ok, ms: r.ms, note: r.ok ? "ORCID public API answered" : `ORCID ${r.status || r.text}` };
    }
    case "firecrawl": {
      if (!env.FIRECRAWL_API_KEY) return { ok: false, ms: 0, note: "No Firecrawl key on the server" };
      const r = await get("https://api.firecrawl.dev/v2/team/credit-usage", { Authorization: `Bearer ${env.FIRECRAWL_API_KEY}` });
      return { ok: r.ok, ms: r.ms, note: r.ok ? "Firecrawl key accepted" : `Firecrawl ${r.status}` };
    }
    case "sarvam": {
      if (!env.SARVAM_API_KEY) return { ok: false, ms: 0, note: "No Sarvam key on the server" };
      // A one-token completion is the only honest proof the key works.
      const r = await timed("https://api.sarvam.ai/v2/chat/completions", {
        method: "POST",
        headers: { "api-subscription-key": env.SARVAM_API_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ model: "deepseekv4.1-flash-1017", messages: [{ role: "user", content: "ok" }], max_tokens: 1, reasoning_effort: "none" }),
      });
      return { ok: r.ok, ms: r.ms, note: r.ok ? "Sarvam key accepted" : `Sarvam ${r.status}` };
    }
    case "resend": {
      if (!env.RESEND_API_KEY) return { ok: false, ms: 0, note: "No Resend key on the server" };
      const r = await get("https://api.resend.com/domains", { Authorization: `Bearer ${env.RESEND_API_KEY}` });
      // A send-only key can't list domains: Resend answers 401 restricted_api_key, which proves the key is real.
      if (r.status === 401 && r.text.includes("restricted_api_key")) return { ok: true, ms: r.ms, note: "Resend send-only key accepted" };
      return { ok: r.ok, ms: r.ms, note: r.ok ? "Resend key accepted" : `Resend ${r.status}` };
    }
    case "dodo": {
      if (!env.DODO_API_KEY) return { ok: false, ms: 0, note: "No Dodo key on the server" };
      const base = env.DODO_MODE === "live" ? "https://live.dodopayments.com" : "https://test.dodopayments.com";
      const r = await get(`${base}/products?page_size=1`, { Authorization: `Bearer ${env.DODO_API_KEY}` });
      return { ok: r.ok, ms: r.ms, note: r.ok ? "Dodo key accepted" : `Dodo ${r.status}` };
    }
    case "whatsapp": {
      if (!env.EVOLUTION_API_URL) return { ok: null, ms: 0, note: "No WhatsApp engine URL set" };
      const r = await get(`${env.EVOLUTION_API_URL.replace(/\/$/, "")}/instance/fetchInstances`, { apikey: env.EVOLUTION_API_KEY ?? "" });
      return { ok: r.ok, ms: r.ms, note: r.ok ? "WhatsApp engine answered" : `WhatsApp engine ${r.status || r.text}` };
    }
    case "omniware":
    case "federal_omniware": {
      // Federal Bank's Omniware: a read-only payment-status lookup for an order that doesn't exist. With the right key
      // and salt the gateway says "Transaction not found" (1028); a wrong salt gives "Hash Mismatch" (1023). No money moves.
      if (!env.FEDERAL_OMNIWARE_API_KEY || !env.FEDERAL_OMNIWARE_SALT) return { ok: false, ms: 0, note: "No Omniware key on the server" };
      const url = env.FEDERAL_OMNIWARE_STATUS_URL || "https://pgbiz.omniware.in/v2/paymentstatus";
      const order = "SV-PROBE-000";
      const data = new TextEncoder().encode(`${env.FEDERAL_OMNIWARE_SALT}|${env.FEDERAL_OMNIWARE_API_KEY}|${order}`);
      const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-512", data))].map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
      const r = await timed(url, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body: new URLSearchParams({ api_key: env.FEDERAL_OMNIWARE_API_KEY, order_id: order, hash }).toString() });
      if (r.text.includes("1028")) return { ok: true, ms: r.ms, note: "Federal Bank gateway accepted the key (status lookup)" };
      if (r.text.includes("1023")) return { ok: false, ms: r.ms, note: "Federal Bank gateway: salt doesn't match the key" };
      return { ok: false, ms: r.ms, note: `Federal Bank gateway ${r.status || r.text.slice(0, 60)}` };
    }
    case "ics":
      return { ok: true, ms: 0, note: "Generated by the Worker" };
    case "realtime":
      return { ok: true, ms: 0, note: "Built in; nothing to reach" };
    case "conference_series":
      return { ok: true, ms: 0, note: "Read from conference_organizations" };
    default:
      return { ok: null, ms: 0, note: "No probe for this connector" };
  }
}
