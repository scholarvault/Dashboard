/**
 * Connectors for each workspace. Organizer connectors match the live
 * Connections hub (12 providers, keys encrypted on the server, a Test
 * button, and a summary that feeds board widgets). Researcher and reviewer
 * connectors are a proposal, not yet chosen by the user: free public
 * APIs first, sign-in connectors one at a time. Honest about limits:
 * Google Scholar has no public API, Scopus and Web of Science need an
 * institution's key.
 */
import { useMemo } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Plug } from "lucide-react";
import { useDemo } from "@/app/demo";
import { Row, SampleNote, Source, Tag, Widget } from "./kit";
import { liveStatus, useConnectorOverrides, useLiveConnections, type LiveConnection } from "./connector-state";
import { SOURCES, SourceTile, type SourceId } from "./sources";
export { ConnectorsDirectory } from "./connectors-hub";
import type { Role } from "./catalog";

export type ConnStatus = "connected" | "open" | "worker" | "syncing" | "failed" | "rekey" | "off" | "soon" | "unverified";
export type Auth = "Free, no sign-in" | "Sign in" | "API key" | "Profile link" | "Institution key" | "Export file" | "Calendar link" | "Built in";

export type Connector = { id: SourceId; category: string; gives: string; auth: Auth; status: ConnStatus; feeds?: string[]; isNew?: boolean; also?: Auth[]; scopes?: string[] };

export const STATUS: Record<ConnStatus, { label: string; tone: string }> = {
  connected: { label: "Connected", tone: "bg-ok-wash text-ok" },
  open: { label: "On for everyone", tone: "bg-ok-wash text-ok" },
  worker: { label: "From Worker secrets", tone: "bg-ok-wash text-ok" },
  syncing: { label: "Syncing", tone: "bg-info-wash text-info" },
  failed: { label: "Check failed", tone: "bg-warn-wash text-warn" },
  rekey: { label: "Re-enter key", tone: "bg-warn-wash text-warn" },
  off: { label: "Not connected", tone: "bg-sunken text-ink-3" },
  soon: { label: "Coming soon", tone: "bg-sunken text-ink-3" },
  unverified: { label: "Configured, not checked", tone: "bg-warn-wash text-warn" },
};

export const CONNECTORS: Record<Role, Connector[]> = {
  researcher: [
    { id: "orcid", category: "Identity and metrics", gives: "Your works, employments and a verified iD. Sign-in already exists.", auth: "Sign in", status: "connected", feeds: ["Research in numbers", "Showcase", "Academic CV"], scopes: ["Read your works, employments and education", "Read your name and iD"] },
    { id: "openalex", category: "Identity and metrics", gives: "250M papers and citation counts; matched to you by ORCID iD.", auth: "Free, no sign-in", status: "connected", feeds: ["Research in numbers", "Who cites you", "Citation map"] },
    { id: "scholar", category: "Identity and metrics", gives: "No public API. Paste your profile link; we show it, and any number you type is marked self-reported.", auth: "Profile link", status: "connected", feeds: ["Research in numbers"] },
    { id: "scopus", category: "Identity and metrics", gives: "Author ID, h-index and indexed citations, with your institution's Elsevier key.", auth: "Institution key", status: "syncing", feeds: ["Research in numbers", "UGC CAS portfolio"] },
    { id: "wos", category: "Identity and metrics", gives: "ResearcherID and indexed citations, through your institution.", auth: "Institution key", status: "soon" },
    { id: "semantic", category: "Literature", gives: "Paper search, one-line summaries, citing and cited papers.", auth: "Free, no sign-in", status: "connected", feeds: ["Ask AI", "Read next"] },
    { id: "crossref", category: "Literature", gives: "DOI metadata, references, retraction and correction notices.", auth: "Free, no sign-in", status: "connected", feeds: ["Citation audit", "Citation health"] },
    { id: "arxiv", category: "Literature", gives: "Preprints and full-text PDFs.", auth: "Free, no sign-in", status: "connected" },
    { id: "pubmed", category: "Literature", gives: "Biomedical literature and open-access full text.", auth: "Free, no sign-in", status: "off" },
    { id: "unpaywall", category: "Literature", gives: "A legal open-access PDF for any DOI.", auth: "Free, no sign-in", status: "connected" },
    { id: "doaj", category: "Literature", gives: "Is this journal really open access; feeds the conference and journal checks.", auth: "Free, no sign-in", status: "connected", feeds: ["Conference check", "Journal matches"] },
    { id: "drive", category: "Files and references", gives: "Import Docs, Sheets and Slides into the Vault.", auth: "Sign in", status: "connected", feeds: ["Research Vault"], scopes: ["See only the files you pick, not your whole Drive"] },
    { id: "zotero", category: "Files and references", gives: "Your library and collections, for citation audits.", auth: "Sign in", also: ["API key"], status: "off", scopes: ["Read your library and collections"] },
    { id: "mendeley", category: "Files and references", gives: "Your library, read-only.", auth: "Sign in", status: "soon" },
    { id: "overleaf", category: "Files and references", gives: "Send a checked manuscript to a new Overleaf project.", auth: "Export file", status: "off" },
    { id: "notion", category: "Files and references", gives: "Import notes into the Vault.", auth: "Sign in", status: "soon", scopes: ["Read the pages you share with ScholarVault"] },
    { id: "linkedin", category: "Share", gives: "Add a certificate or award to your profile with LinkedIn's own add-to-profile link.", auth: "Free, no sign-in", status: "off", feeds: ["Showcase", "Certificates"] },
  ],
  reviewer: [
    { id: "orcid", category: "Recognition", gives: "With your permission, adds each finished review to the peer-review section of your ORCID record.", auth: "Sign in", status: "connected", feeds: ["Recognition"], scopes: ["Read your name and iD", "Add peer-review items, only when you switch it on"] },
    { id: "wos", category: "Recognition", gives: "No public API for reviewers. Export a CSV of verified reviews in its import format.", auth: "Export file", status: "off", feeds: ["Recognition"] },
    { id: "openalex", category: "Conflicts", gives: "Checks co-authors and shared institutions with the paper's authors before you open it.", auth: "Free, no sign-in", status: "connected", feeds: ["Conflict of interest"] },
    { id: "gcal", category: "Time", gives: "Review due dates in your calendar through a private subscribe link.", auth: "Calendar link", status: "off", feeds: ["This month"] },
    { id: "outlook", category: "Time", gives: "The same subscribe link works in Outlook.", auth: "Calendar link", status: "off" },
    { id: "zotero", category: "While reviewing", gives: "Save papers you look up during a review.", auth: "Sign in", status: "off" },
    { id: "crossref", category: "While reviewing", gives: "Checks the paper's references resolve and none are retracted.", auth: "Free, no sign-in", status: "connected", feeds: ["Before you read"] },
  ],
  organizer: [
    { id: "whatsapp", category: "Messaging", gives: "Two-way delegate chat, quick reminders, and QuickPay cards via Evolution API (swappable to OpenWA or Meta Cloud API).", auth: "API key", status: "off", isNew: true, feeds: ["Messages", "Registrations"] },
    { id: "telegram", category: "Messaging", gives: "Instant private committee alerts for pending bank UTRs, bounced decisions, and new speaker requests.", auth: "API key", status: "off", isNew: true, feeds: ["Inbox"] },
    { id: "resend", category: "Email", gives: "Conference email from your own domain; check your domains are verified.", auth: "API key", status: "worker", feeds: ["Email outbox", "Messages"] },
    { id: "brevo", category: "Email", gives: "Send through Brevo and see delivery, opens and bounces.", auth: "API key", status: "off", feeds: ["Email outbox", "Messages"] },
    { id: "sendpulse", category: "Email", gives: "Transactional & bulk conference email, list verification, and SMTP fallback.", auth: "API key", status: "off", isNew: true, feeds: ["Email outbox", "Messages"] },
    { id: "ga4", category: "Analytics", gives: "Visitors, sessions, top pages, countries and traffic sources for your conference site.", auth: "API key", also: ["Sign in"], status: "failed", feeds: ["Audience"], scopes: ["Read Analytics reports (analytics.readonly)"] },
    { id: "cfAnalytics", category: "Analytics", gives: "Free forever, cookieless traffic and country stats for conference sites with zero cookie banners.", auth: "API key", status: "off", isNew: true, feeds: ["Audience"] },
    { id: "gsc", category: "Search", gives: "Clicks, impressions, average position and top searches.", auth: "API key", also: ["Sign in"], status: "off", feeds: ["Audience"], scopes: ["Read Search Console data (webmasters.readonly)"] },
    { id: "bing", category: "Search", gives: "Clicks and impressions from Bing and the sites that share its index.", auth: "API key", status: "off" },
    { id: "clarity", category: "Behaviour", gives: "Sessions, scroll depth, rage and dead clicks: where people get stuck.", auth: "API key", status: "off", feeds: ["Checkout drop-offs"] },
    { id: "posthog", category: "Behaviour", gives: "Funnel drop-offs from Submit step 1 to step 4 and Register to Pay (1M free events/mo).", auth: "API key", status: "off", isNew: true, feeds: ["Checkout drop-offs", "Audience"] },
    { id: "sentry", category: "Errors", gives: "Unresolved errors and how many people they hit.", auth: "API key", status: "off", feeds: ["Trust score"] },
    { id: "healthchecks", category: "Errors", gives: "Monitors conference site and QuickPay SSL/uptime, feeding your Trust score.", auth: "API key", status: "off", isNew: true, feeds: ["Trust score"] },
    { id: "hostinger", category: "Hosting", gives: "Your domains, when they expire, and whether servers are running.", auth: "API key", status: "rekey", feeds: ["Trust score"] },
    { id: "dodo", category: "Payments", gives: "Card and international payments; used once routing is switched on for your edition.", auth: "API key", status: "off", feeds: ["Registrations"] },
    { id: "omniware", category: "Payments", gives: "UPI, net banking and Indian cards through Federal Bank's Omniware gateway.", auth: "API key", status: "off", feeds: ["Registrations"] },
    { id: "bank", category: "Payments", gives: "Account details shown to delegates who pay by NEFT, RTGS or UPI; matched later by UTR.", auth: "API key", status: "off", feeds: ["Payments to approve"] },
    { id: "gsheets", category: "Data & sync", gives: "Two-way live spreadsheet sync for registration rosters and accepted papers.", auth: "Sign in", also: ["API key"], status: "off", isNew: true, feeds: ["Registrations", "Abstracts"], scopes: ["Read and update only the conference sheet you pick"] },
    { id: "ai", category: "AI", gives: "Your own model key for the organizer assistant: drafting emails, summarising abstracts, suggesting reviewers.", auth: "API key", status: "off", feeds: ["Ask AI"] },
    { id: "ics", category: "Publishing", gives: "Live .ics subscribe link so delegates and speakers get deadlines and sessions in their calendar.", auth: "Calendar link", status: "connected", isNew: true, feeds: ["Programme", "My conferences"] },
    { id: "ror", category: "Publishing", gives: "Auto-verifies university name, country, and waiver eligibility during Stage 1 Screening.", auth: "Free, no sign-in", status: "connected", isNew: true, feeds: ["Screening queue", "Fee waivers"] },
    { id: "zenodo", category: "Publishing", gives: "Mint free open-access DOIs for abstract books and proceedings.", auth: "API key", also: ["Sign in"], status: "off", isNew: true, feeds: ["Proceedings"], scopes: ["Create and publish open-access deposits for your conference"] },
    { id: "linkedin", category: "Publishing", gives: "One-click verified certificate sharing onto delegate and speaker LinkedIn profiles.", auth: "Free, no sign-in", status: "connected", isNew: true, feeds: ["Certificates"] },
    { id: "crossrefDeposit", category: "Publishing", gives: "Deposit DOIs for accepted papers when the proceedings are published.", auth: "API key", status: "soon", isNew: true },
    { id: "orcid", category: "Publishing", gives: "Confirm authors and speakers by ORCID iD; flags look-alike names.", auth: "Free, no sign-in", status: "connected", isNew: true, feeds: ["Possible duplicates"] },
    { id: "realtime", category: "Stage", gives: "The Virtual Stage. Built in; nothing to connect.", auth: "Built in", status: "connected", isNew: true, feeds: ["Virtual Stage"] },
    { id: "conference_series", category: "Publishing", gives: "Your conference series: editions, submissions, certificates and the public page. Built in, and removable.", auth: "Built in", status: "connected", isNew: true, feeds: ["My conferences", "Organizer"] },
  ],
};

/**
 * What is really on for this account (12 Dec 2026). Free public sources (OpenAlex, Crossref, arXiv, DOAJ, ROR…) and
 * built-in pieces are on for everyone with nothing to do. Anything that needs a sign-in or a key is on only when
 * connector_connections has a row for it; otherwise "Not connected", which the widget turns into a reminder.
 */
export function realStatus(c: Connector, row: LiveConnection | undefined, override?: ConnStatus): ConnStatus {
  if (row) return liveStatus(row);
  if (c.status === "soon") return "soon";
  if (c.auth === "Built in") return "connected";
  if (c.auth === "Free, no sign-in" && c.id !== "linkedin") return "open";
  return override ?? "off";
}

export function useRealConnectors(role: Role): Connector[] {
  const live = useLiveConnections();
  const overrides = useConnectorOverrides();
  return useMemo(() => CONNECTORS[role].map((c) => ({ ...c, status: realStatus(c, live[c.id], overrides[c.id]?.status) })), [role, live, overrides]);
}

/** A small board widget: connector health, for every workspace. */
export function ConnectorsWidgetFor(role: Role) {
  return function ConnectorsWidget() {
    const [demo] = useDemo();
    const real = useRealConnectors(role);
    const go = useNavigate();
    const all = demo ? CONNECTORS[role] : real;
    // Ones you connected first, then the ones open to everyone; then one reminder for a sign-in worth doing.
    const rank = (s: ConnStatus) => (["failed", "rekey", "unverified"].includes(s) ? 0 : s === "connected" || s === "worker" ? 1 : s === "open" ? 2 : 3);
    const list = all.filter((c) => c.status !== "soon" && c.status !== "off").sort((a, b) => rank(a.status) - rank(b.status)).slice(0, 5);
    const bad = list.filter((c) => c.status === "failed" || c.status === "rekey").length;
    const nudge = demo ? undefined : all.find((c) => c.status === "off" && (c.auth === "Sign in" || c.auth === "Calendar link"));
    const space = role === "organizer" ? "organize" : role === "reviewer" ? "review" : "research";
    return (
      <Widget
        title={role === "organizer" ? "Connections" : "Connectors"}
        icon={<Plug />}
        meta={bad ? `${bad} need attention` : `${list.length} on`}
        state={demo ? undefined : list.length ? "active" : "empty"}
        footer={demo ? <SampleNote /> : <Source>connector_connections · open sources are on for everyone</Source>}
        empty={{ icon: <Plug />, title: "Nothing connected yet", body: role === "organizer" ? "Connect email first: decisions and certificates go out through it." : "Sign in with ORCID and your record fills itself.", action: role === "organizer" ? "Connect email" : "Sign in with ORCID" }}
      >
        <ul className="flex flex-col">
          {list.map((c) => (
            <Row key={c.id + c.category} lead={<SourceTile id={c.id} />} title={SOURCES[c.id].name} sub={c.feeds?.slice(0, 2).join(", ")} trail={<Tag className={STATUS[c.status].tone}>{STATUS[c.status].label}</Tag>} />
          ))}
        </ul>
        {nudge && (
          <button type="button" onClick={() => void go({ to: "/$space/$page", params: { space, page: "connectors" } })} className="mt-2 flex w-full items-center gap-2 rounded-lg border border-dashed border-line-strong px-2.5 py-2 text-left text-[12px] text-ink-2 hover:bg-sunken/60">
            <SourceTile id={nudge.id} />
            <span className="min-w-0 flex-1">
              Connect {SOURCES[nudge.id].name}: <span className="text-ink-3">{nudge.gives}</span>
            </span>
          </button>
        )}
      </Widget>
    );
  };
}
