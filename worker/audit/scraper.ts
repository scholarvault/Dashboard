/**
 * Page fetching for the audit engine, on the Worker (16 Dec 2026). Production's scraper used Node's http module,
 * ScraperAPI and the Firecrawl SDK; here: the Worker's fetch first (free), then Firecrawl's REST API when a site
 * blocks plain requests or renders with script. ScraperAPI is left out: there is no key for it.
 */
export interface ScrapeResult {
  html: string;
  statusCode: number;
  headers: Record<string, string>;
  responseTime: number;
  source: "standard" | "firecrawl";
}

let FIRECRAWL_KEY: string | undefined;
/** Set once per request by the Worker route. */
export function setScraperKeys(keys: { firecrawl?: string }) {
  FIRECRAWL_KEY = keys.firecrawl;
}

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

/** Plain fetch with a timeout. Never throws: a failure is status 0 and no html. */
export async function standardFetch(url: string, timeout = 10000): Promise<ScrapeResult> {
  const t0 = Date.now();
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(url, { redirect: "follow", signal: ctl.signal, headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8", "Accept-Language": "en-IN,en;q=0.9" } });
    const type = r.headers.get("content-type") ?? "";
    const html = /html|xml|text/i.test(type) ? (await r.text()).slice(0, 1_500_000) : "";
    const headers: Record<string, string> = {};
    r.headers.forEach((v, k) => (headers[k] = v));
    return { html, statusCode: r.status, headers, responseTime: Date.now() - t0, source: "standard" };
  } catch {
    return { html: "", statusCode: 0, headers: {}, responseTime: Date.now() - t0, source: "standard" };
  } finally {
    clearTimeout(timer);
  }
}

/** Firecrawl's scrape endpoint: renders the page, returns its HTML. */
export async function firecrawlFetch(url: string): Promise<ScrapeResult> {
  const t0 = Date.now();
  if (!FIRECRAWL_KEY) return { html: "", statusCode: 0, headers: {}, responseTime: 0, source: "firecrawl" };
  const r = await fetch("https://api.firecrawl.dev/v1/scrape", {
    method: "POST",
    headers: { Authorization: `Bearer ${FIRECRAWL_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ url, formats: ["rawHtml"], onlyMainContent: false, timeout: 30000 }),
  }).catch(() => null);
  if (!r?.ok) return { html: "", statusCode: r?.status ?? 0, headers: {}, responseTime: Date.now() - t0, source: "firecrawl" };
  const j = (await r.json().catch(() => ({}))) as { data?: { rawHtml?: string; html?: string; metadata?: { statusCode?: number } } };
  return { html: (j.data?.rawHtml ?? j.data?.html ?? "").slice(0, 1_500_000), statusCode: j.data?.metadata?.statusCode ?? 200, headers: {}, responseTime: Date.now() - t0, source: "firecrawl" };
}

/** Plain fetch, then Firecrawl when blocked, empty or a script-only shell. */
export async function smartScrape(url: string): Promise<ScrapeResult> {
  const first = await standardFetch(url);
  const text = first.html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  const blocked = first.statusCode === 0 || first.statusCode === 401 || first.statusCode === 403 || first.statusCode === 429 || first.statusCode >= 500;
  const thin = first.html.length < 500 || text.length < 200 || /just a moment|checking your browser|enable javascript/i.test(text.slice(0, 400));
  if (!blocked && !thin) return first;
  const fc = await firecrawlFetch(url).catch(() => null);
  return fc && fc.html.length > first.html.length ? fc : first;
}
