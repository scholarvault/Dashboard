/**
 * Connectors for each workspace. Organizer connectors match the live
 * Connections hub (12 providers, keys encrypted on the server, a Test
 * button, and a summary that feeds board widgets). Researcher and reviewer
 * connectors are a proposal, not yet chosen by the user: free public
 * APIs first, sign-in connectors one at a time. Honest about limits:
 * Google Scholar has no public API, Scopus and Web of Science need an
 * institution's key.
 */
import { Plug } from "lucide-react";
import { Row, SampleNote, Tag, Widget } from "./kit";
import { SOURCES, SourceTile, type SourceId } from "./sources";
export { ConnectorsDirectory } from "./connectors-hub";
import type { Role } from "./catalog";

export type ConnStatus = "connected" | "worker" | "syncing" | "failed" | "rekey" | "off" | "soon";
export type Auth = "Free, no sign-in" | "Sign in" | "API key" | "Profile link" | "Institution key" | "Export file" | "Calendar link" | "Built in";

export type Connector = { id: SourceId; category: string; gives: string; auth: Auth; status: ConnStatus; feeds?: string[]; isNew?: boolean; also?: Auth[]; scopes?: string[] };

export const STATUS: Record<ConnStatus, { label: string; tone: string }> = {
  connected: { label: "Connected", tone: "bg-ok-wash text-ok" },
  worker: { label: "From Worker secrets", tone: "bg-ok-wash text-ok" },
  syncing: { label: "Syncing", tone: "bg-info-wash text-info" },
  failed: { label: "Check failed", tone: "bg-warn-wash text-warn" },
  rekey: { label: "Re-enter key", tone: "bg-warn-wash text-warn" },
  off: { label: "Not connected", tone: "bg-sunken text-ink-3" },
  soon: { label: "Coming soon", tone: "bg-sunken text-ink-3" },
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
    { id: "ga4", category: "Analytics", gives: "Visitors, sessions, top pages, countries and traffic sources for your conference site.", auth: "API key", also: ["Sign in"], status: "failed", feeds: ["Audience"], scopes: ["Read Analytics reports (analytics.readonly)"] },
    { id: "gsc", category: "Search", gives: "Clicks, impressions, average position and top searches.", auth: "API key", also: ["Sign in"], status: "off", feeds: ["Audience"], scopes: ["Read Search Console data (webmasters.readonly)"] },
    { id: "bing", category: "Search", gives: "Clicks and impressions from Bing and the sites that share its index.", auth: "API key", status: "off" },
    { id: "clarity", category: "Behaviour", gives: "Sessions, scroll depth, rage and dead clicks: where people get stuck.", auth: "API key", status: "off", feeds: ["Checkout drop-offs"] },
    { id: "sentry", category: "Errors", gives: "Unresolved errors and how many people they hit.", auth: "API key", status: "off", feeds: ["Trust score"] },
    { id: "resend", category: "Email", gives: "Conference email from your own domain; check your domains are verified.", auth: "API key", status: "worker", feeds: ["Email outbox", "Messages"] },
    { id: "brevo", category: "Email", gives: "Send through Brevo and see delivery, opens and bounces.", auth: "API key", status: "off", feeds: ["Email outbox"] },
    { id: "hostinger", category: "Hosting", gives: "Your domains, when they expire, and whether servers are running.", auth: "API key", status: "rekey", feeds: ["Trust score"] },
    { id: "dodo", category: "Payments", gives: "Card and international payments; used once routing is switched on for your edition.", auth: "API key", status: "off", feeds: ["Registrations"] },
    { id: "omniware", category: "Payments", gives: "UPI, net banking and Indian cards through Federal Bank's Omniware gateway.", auth: "API key", status: "off", feeds: ["Registrations"] },
    { id: "bank", category: "Payments", gives: "Account details shown to delegates who pay by NEFT, RTGS or UPI; matched later by UTR.", auth: "API key", status: "off", feeds: ["Payments to approve"] },
    { id: "ai", category: "AI", gives: "Your own model key for the organizer assistant: drafting emails, summarising abstracts, suggesting reviewers.", auth: "API key", status: "off", feeds: ["Ask AI"] },
    { id: "crossrefDeposit", category: "Publishing", gives: "Deposit DOIs for accepted papers when the proceedings are published.", auth: "API key", status: "soon", isNew: true },
    { id: "orcid", category: "Publishing", gives: "Confirm authors and speakers by ORCID iD; flags look-alike names.", auth: "Free, no sign-in", status: "connected", isNew: true, feeds: ["Possible duplicates"] },
    { id: "realtime", category: "Stage", gives: "The Virtual Stage. Built in; nothing to connect.", auth: "Built in", status: "connected", isNew: true, feeds: ["Virtual Stage"] },
  ],
};

/** A small board widget: connector health, for every workspace. */
export function ConnectorsWidgetFor(role: Role) {
  return function ConnectorsWidget() {
    const list = CONNECTORS[role].filter((c) => c.status !== "soon" && c.status !== "off").slice(0, 5);
    const bad = list.filter((c) => c.status === "failed" || c.status === "rekey").length;
    return (
      <Widget
        title={role === "organizer" ? "Connections" : "Connectors"}
        icon={<Plug />}
        meta={bad ? `${bad} need attention` : "all working"}
        footer={<SampleNote />}
        empty={{ icon: <Plug />, title: "Nothing connected yet", body: role === "organizer" ? "Connect email first: decisions and certificates go out through it." : "Sign in with ORCID and your record fills itself.", action: role === "organizer" ? "Connect email" : "Sign in with ORCID" }}
      >
        <ul className="flex flex-col">
          {list.map((c) => (
            <Row key={c.id + c.category} lead={<SourceTile id={c.id} />} title={SOURCES[c.id].name} sub={c.feeds?.slice(0, 2).join(", ")} trail={<Tag className={STATUS[c.status].tone}>{STATUS[c.status].label}</Tag>} />
          ))}
        </ul>
      </Widget>
    );
  };
}
