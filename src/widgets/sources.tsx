/**
 * Outside services, drawn with their real marks. Shared by Research in
 * numbers, Showcase, the reviewer record, the Connectors page and sign-in.
 *
 * Marks come from two open icon packs, trimmed to what we use by
 * scripts/gen-brand-icons.mjs: full-colour logos (@iconify-json/logos) and
 * one-colour marks in the brand's own colour (simple-icons). Services with
 * no openly licensed mark (OpenAlex, Crossref, Unpaywall, DOAJ, Outlook,
 * Clarity) keep a lettered tile until we take their official SVG from each
 * press kit. Dodo Payments and Federal Bank use their official marks, given
 * to us by the user, in public/brands.
 */
import { CalendarClock, Landmark, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { BRAND_ICONS } from "./brand-icons.generated";

export type SourceId =
  | "scholarvault"
  | "orcid"
  | "scholar"
  | "scopus"
  | "openalex"
  | "wos"
  | "semantic"
  | "crossref"
  | "arxiv"
  | "pubmed"
  | "unpaywall"
  | "doaj"
  | "drive"
  | "zotero"
  | "mendeley"
  | "overleaf"
  | "notion"
  | "linkedin"
  | "gcal"
  | "outlook"
  | "ga4"
  | "gsc"
  | "bing"
  | "clarity"
  | "sentry"
  | "resend"
  | "brevo"
  | "sendpulse"
  | "hostinger"
  | "dodo"
  | "omniware"
  | "bank"
  | "ai"
  | "realtime"
  | "crossrefDeposit"
  | "whatsapp"
  | "telegram"
  | "cfAnalytics"
  | "posthog"
  | "gsheets"
  | "ics"
  | "ror"
  | "conference_series"
  | "healthchecks"
  | "google"
  | "gmeet"
  | "zoom"
  | "github"
  | "zenodo"
  | "figshare"
  | "researchgate"
  | "anthropic"
  | "openai";

export const SOURCES: Record<SourceId, { name: string; mark: string; color: string }> = {
  scholarvault: { name: "ScholarVault", mark: "SV", color: "#1f1b16" },
  orcid: { name: "ORCID", mark: "iD", color: "#7a9a2a" },
  scholar: { name: "Google Scholar", mark: "GS", color: "#3b6fd6" },
  scopus: { name: "Scopus", mark: "Sc", color: "#c2621a" },
  openalex: { name: "OpenAlex", mark: "OA", color: "#7c4dcc" },
  wos: { name: "Web of Science", mark: "WS", color: "#5a3a9e" },
  semantic: { name: "Semantic Scholar", mark: "S2", color: "#1f6f8b" },
  crossref: { name: "Crossref", mark: "Cr", color: "#b23a3a" },
  arxiv: { name: "arXiv", mark: "aX", color: "#9e2a2a" },
  pubmed: { name: "PubMed / Europe PMC", mark: "PM", color: "#2b5d9e" },
  unpaywall: { name: "Unpaywall", mark: "UP", color: "#2f7d4f" },
  doaj: { name: "DOAJ", mark: "DJ", color: "#c48a12" },
  drive: { name: "Google Drive", mark: "Dr", color: "#1f8a5b" },
  zotero: { name: "Zotero", mark: "Z", color: "#b8322a" },
  mendeley: { name: "Mendeley", mark: "Me", color: "#a52834" },
  overleaf: { name: "Overleaf", mark: "Ov", color: "#3f8f3f" },
  notion: { name: "Notion", mark: "N", color: "#2b2b2b" },
  linkedin: { name: "LinkedIn", mark: "in", color: "#2a66a8" },
  gcal: { name: "Google Calendar", mark: "Ca", color: "#2f6fd1" },
  outlook: { name: "Outlook Calendar", mark: "Ol", color: "#1d5fae" },
  ga4: { name: "Google Analytics 4", mark: "GA", color: "#d8781b" },
  gsc: { name: "Google Search Console", mark: "SC", color: "#3d6fc4" },
  bing: { name: "Bing Webmaster Tools", mark: "b", color: "#16806f" },
  clarity: { name: "Microsoft Clarity", mark: "Cl", color: "#2a62c9" },
  sentry: { name: "Sentry", mark: "Se", color: "#4a3b6b" },
  resend: { name: "Resend", mark: "R", color: "#222222" },
  brevo: { name: "Brevo", mark: "B", color: "#0b6e4f" },
  sendpulse: { name: "SendPulse", mark: "SP", color: "#009fc1" },
  hostinger: { name: "Hostinger", mark: "H", color: "#5b3fc4" },
  dodo: { name: "Dodo Payments", mark: "Do", color: "#6f9a1a" },
  omniware: { name: "Federal Bank · Omniware", mark: "FB", color: "#1d4f91" },
  bank: { name: "Bank transfer", mark: "₹", color: "#4b5563" },
  ai: { name: "AI assistant key", mark: "AI", color: "#a8741a" },
  realtime: { name: "Cloudflare RealtimeKit", mark: "RT", color: "#d1691d" },
  crossrefDeposit: { name: "Crossref DOI deposit", mark: "DOI", color: "#b23a3a" },
  whatsapp: { name: "WhatsApp · Evolution API", mark: "WA", color: "#1f8a4c" },
  telegram: { name: "Telegram Bot", mark: "TG", color: "#229ed9" },
  cfAnalytics: { name: "Cloudflare Web Analytics", mark: "CF", color: "#f38020" },
  posthog: { name: "PostHog", mark: "PH", color: "#1d4aff" },
  gsheets: { name: "Google Sheets", mark: "GS", color: "#0f9d58" },
  ics: { name: "Conference Calendar (ICS)", mark: "ICS", color: "#7a4a0c" },
  ror: { name: "ROR Registry", mark: "ROR", color: "#53baa1" },
  conference_series: { name: "ScholarVault Conference Series", mark: "SV", color: "#8a5a1e" },
  healthchecks: { name: "Better Stack · Health Checks", mark: "BS", color: "#1f2937" },
  google: { name: "Google", mark: "G", color: "#4285f4" },
  gmeet: { name: "Google Meet", mark: "Me", color: "#00897b" },
  zoom: { name: "Zoom", mark: "Z", color: "#0b5cff" },
  github: { name: "GitHub", mark: "GH", color: "#181717" },
  zenodo: { name: "Zenodo", mark: "Ze", color: "#1682d4" },
  figshare: { name: "Figshare", mark: "Fi", color: "#556472" },
  researchgate: { name: "ResearchGate", mark: "RG", color: "#00ccbb" },
  anthropic: { name: "Anthropic", mark: "A", color: "#191919" },
  openai: { name: "OpenAI", mark: "O", color: "#191919" },
};

/** Which mark each service uses; crossrefDeposit shares Crossref's tile. */
const MARK_OF: Partial<Record<SourceId, string>> = { crossrefDeposit: "crossref" };
/** Official marks kept as images. */
const LOGO_FILE: Partial<Record<SourceId, string>> = { dodo: "/brands/dodo.png", omniware: "/brands/federal-bank.png" };

/**
 * Marks drawn here from the services' own logos (17 Dec 2026), used before the generated set: OpenAlex's three joined
 * lobes, Crossref's stacked stripes.
 */
const OWN_MARKS: Record<string, { viewBox: string; body: string }> = {
  openalex: {
    viewBox: "90 95 260 245",
    body: '<g fill="#111"><circle cx="220" cy="160" r="52"/><circle cx="150" cy="280" r="50"/><circle cx="290" cy="280" r="50"/><path d="M180 180 L260 180 L320 250 L250 262 L190 262 L120 250 Z"/></g><circle cx="220" cy="246" r="17" fill="#fff"/><rect x="203" y="246" width="34" height="90" fill="#fff"/>',
  },
  crossref: {
    viewBox: "70 30 260 350",
    body: '<path fill="#FFC72C" d="M90 118 310 42 310 118 232 166Z"/><path fill="#EF3340" d="M90 118 232 166 90 215Z"/><path fill="#D8D2C4" d="M90 215 232 166 310 193 168 243Z"/><path fill="#4F5858" d="M310 193 310 290 168 243Z"/><path fill="#3EB1C8" d="M90 265 168 243 310 290 90 365Z"/>',
  },
};

export function SourceTile({ id, size = "md", className }: { id: SourceId; size?: "sm" | "md" | "lg" | "xl"; className?: string }) {
  const s = SOURCES[id];
  const icon = OWN_MARKS[MARK_OF[id] ?? id] ?? BRAND_ICONS[MARK_OF[id] ?? id];
  const box = cn(
    "grid shrink-0 place-items-center",
    size === "sm" && "size-5 rounded-[5px]",
    size === "md" && "size-7 rounded-md",
    size === "lg" && "size-9 rounded-lg",
    size === "xl" && "size-11 rounded-xl",
  );
  const glyph = cn(size === "sm" && "size-3", size === "md" && "size-4", size === "lg" && "size-5", size === "xl" && "size-6");
  if (icon)
    return (
      <span aria-hidden className={cn(box, "border border-line bg-white", className)}>
        <svg viewBox={icon.viewBox} className={glyph} dangerouslySetInnerHTML={{ __html: icon.body }} />
      </span>
    );
  if (id === "bank" || id === "ai" || id === "ics") {
    const Icon = id === "bank" ? Landmark : id === "ics" ? CalendarClock : Sparkles;
    return (
      <span aria-hidden className={cn(box, "border border-line bg-white text-ink-2", className)}>
        <Icon className={glyph} />
      </span>
    );
  }
  const file = LOGO_FILE[id];
  if (file)
    return <img aria-hidden src={file} alt="" draggable={false} className={cn(box, "border border-line bg-white object-contain", id === "omniware" && "p-[2px]", className)} />;
  if (id === "scholarvault")
    return (
      <img aria-hidden src="/icons/favicon-180.png" alt="" draggable={false} className={cn(box, "object-cover", className)} />
    );
  return (
    <span
      aria-hidden
      title="Lettered until we use the official mark"
      className={cn(box, "font-bold tracking-tight text-white", size === "sm" && "text-[8px]", size === "md" && "text-[10px]", size === "lg" && "text-[12px]", size === "xl" && "text-[13px]", className)}
      style={{ background: s.color }}
    >
      {s.mark}
    </span>
  );
}

/** A row of overlapping tiles: which sources feed a number. */
export function SourceStack({ ids, className }: { ids: SourceId[]; className?: string }) {
  return (
    <span className={cn("inline-flex", className)}>
      {ids.map((id, i) => (
        <SourceTile key={id} id={id} size="sm" className={cn("ring-2 ring-surface", i > 0 && "-ml-1.5")} />
      ))}
    </span>
  );
}
