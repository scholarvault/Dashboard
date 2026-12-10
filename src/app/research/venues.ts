/**
 * The conference records the researcher side shares: conference-check
 * reports and open calls for papers. The Conference check page, My
 * conferences and the home widgets all read these, so a venue reads the same
 * everywhere. Every figure here is sample, and the pages say so. With real
 * data: the check engine's stored reports and conference_editions with an
 * open call.
 */
import type { Verdict } from "@/widgets/kit";

export type CheckState = "pass" | "warn" | "fail" | "skip";
export type Group = "site" | "people" | "indexing" | "money";
export const GROUP: Record<Group, string> = { site: "Site and identity", people: "Organizers and people", indexing: "Indexing and publishing", money: "Money and terms" };
export type Check = { id: string; label: string; group: Group; state: CheckState; heavy?: boolean; found: string; evidence?: string };
export type Report = {
  id: string;
  match: string[];
  name: string;
  domain: string;
  verdict: Verdict;
  score: number;
  summary: string;
  checks: Check[];
  flags: { text: string; quote?: string }[];
  todo: string[];
  call?: { id: string; name: string; closes: string };
};

/** Sample reports. Every figure here is sample, and the page says so. */
export const REPORTS: Report[] = [
  {
    id: "SCH-SAMPLE-0418",
    match: ["icds", "icds 2027", "scholarvault.in/c/icds-2027", "icds-2027"],
    name: "ICDS 2027",
    domain: "scholarvault.in/c/icds-2027",
    verdict: "verified",
    score: 91,
    summary: "Hosted on ScholarVault by a named university department, with a published programme committee and a proceedings partner that checks out.",
    checks: [
      { id: "D1", label: "Domain age", group: "site", state: "pass", heavy: true, found: "Hosted on scholarvault.in, registered 2023. The edition page has been public since Aug 2026." },
      { id: "D4", label: "Content fingerprint", group: "site", state: "pass", found: "No text copied from other conference sites." },
      { id: "D5", label: "Shared hosting", group: "site", state: "pass", found: "Not on a server shared with known predatory sites." },
      { id: "D6", label: "Programme committee", group: "people", state: "pass", found: "14 members listed; 12 found on their university pages naming this role." },
      { id: "D7", label: "Venue recognition", group: "people", state: "pass", found: "Organized by a university department; earlier editions in 2025 and 2026." },
      { id: "D2", label: "Scopus claim", group: "indexing", state: "skip", found: "The site makes no indexing claim, so there's nothing to check." },
      { id: "D9", label: "Publisher profile", group: "indexing", state: "pass", heavy: true, found: "Proceedings with a publisher listed in Crossref with 2,000+ DOIs." },
      { id: "D10", label: "UGC-CARE", group: "indexing", state: "skip", found: "Not a journal; UGC-CARE doesn't apply." },
      { id: "D3", label: "Payment forensics", group: "money", state: "pass", heavy: true, found: "Fees taken through ScholarVault's gateway, in the organizer's registered name." },
      { id: "D8", label: "Acceptance timeline", group: "money", state: "pass", found: "Two weeks between submission and decision: room for real review." },
      { id: "D11", label: "Refund terms", group: "money", state: "pass", found: "Refunds stated plainly: full until 31 Jan 2027." },
    ],
    flags: [],
    todo: ["Nothing stands out. Submit as you would anywhere."],
  },
  {
    id: "SCH-SAMPLE-0377",
    match: ["global summit", "global summit on engineering", "globalsummit-eng.example"],
    name: "Global Summit on Engineering",
    domain: "globalsummit-eng.example",
    verdict: "caution",
    score: 62,
    summary: "Probably a real event, but young, with an editorial board we could only half confirm and a Scopus claim we couldn't match.",
    checks: [
      { id: "D1", label: "Domain age", group: "site", state: "warn", heavy: true, found: "Registered 7 months ago.", evidence: "WHOIS: created 2026-05-02" },
      { id: "D4", label: "Content fingerprint", group: "site", state: "pass", found: "No copied text found." },
      { id: "D5", label: "Shared hosting", group: "site", state: "pass", found: "Its own server." },
      { id: "D6", label: "Programme committee", group: "people", state: "warn", found: "9 names; 4 found on university pages, 5 not found anywhere.", evidence: "Prof. R. Allen, 'University of Engineering Sciences': no such university found." },
      { id: "D7", label: "Venue recognition", group: "people", state: "pass", found: "A first edition, with a named society behind it." },
      { id: "D2", label: "Scopus claim", group: "indexing", state: "warn", found: "Says 'Scopus indexed proceedings'. The named series isn't in the Scopus source list.", evidence: "\"All accepted papers will be published in Scopus indexed proceedings.\"" },
      { id: "D9", label: "Publisher profile", group: "indexing", state: "pass", heavy: true, found: "Names a known publisher, though no agreement is shown." },
      { id: "D10", label: "UGC-CARE", group: "indexing", state: "skip", found: "Not a journal." },
      { id: "D3", label: "Payment forensics", group: "money", state: "pass", heavy: true, found: "Card payments through a standard gateway." },
      { id: "D8", label: "Acceptance timeline", group: "money", state: "pass", found: "Three weeks to decision." },
      { id: "D11", label: "Refund terms", group: "money", state: "pass", found: "Refund terms stated." },
    ],
    flags: [{ text: "The Scopus claim names a series Scopus doesn't list.", quote: "All accepted papers will be published in Scopus indexed proceedings." }],
    todo: ["Write to the organizers and ask which Scopus source ID the proceedings go to.", "Check the ID at scopus.com/sources before paying.", "Unsure? Ask our team for an expert review."],
  },
  {
    id: "SCH-SAMPLE-0302",
    match: ["world congress", "world congress on everything", "worldcongress-everything.example", "wce"],
    name: "World Congress on Everything 2027",
    domain: "worldcongress-everything.example",
    verdict: "risk",
    score: 18,
    summary: "Accepts every field, promises indexing to every paper, takes payment to a personal account and decides in 48 hours.",
    checks: [
      { id: "D1", label: "Domain age", group: "site", state: "fail", heavy: true, found: "Registered 6 weeks ago, privacy-protected.", evidence: "WHOIS: created 2026-10-24, registrant hidden" },
      { id: "D4", label: "Content fingerprint", group: "site", state: "fail", found: "Its 'About' text matches 37 other conference sites word for word." },
      { id: "D5", label: "Shared hosting", group: "site", state: "fail", found: "Same server as 12 sites on known predatory lists." },
      { id: "D6", label: "Programme committee", group: "people", state: "fail", found: "No committee named." },
      { id: "D7", label: "Venue recognition", group: "people", state: "warn", found: "No society or university behind it." },
      { id: "D2", label: "Scopus claim", group: "indexing", state: "fail", found: "Promises Scopus indexing to every paper. Indexing is never guaranteed in advance.", evidence: "\"Guaranteed Scopus & Web of Science indexing for all accepted papers.\"" },
      { id: "D9", label: "Publisher profile", group: "indexing", state: "fail", heavy: true, found: "Its 'publisher' has no DOIs in Crossref." },
      { id: "D10", label: "UGC-CARE", group: "indexing", state: "skip", found: "Not a journal." },
      { id: "D3", label: "Payment forensics", group: "money", state: "fail", heavy: true, found: "Fees go by bank transfer to a personal savings account.", evidence: "\"Transfer the fee to A/c holder: R. K. Sharma (Savings).\"" },
      { id: "D8", label: "Acceptance timeline", group: "money", state: "fail", found: "Decisions 'within 48 hours'. No real review fits in that." },
      { id: "D11", label: "Refund terms", group: "money", state: "warn", found: "'No refunds under any circumstances.'" },
    ],
    flags: [
      { text: "Guarantees indexing before anyone has read your paper.", quote: "Guaranteed Scopus & Web of Science indexing for all accepted papers." },
      { text: "The fee goes to a person, not an organization.", quote: "Transfer the fee to A/c holder: R. K. Sharma (Savings)." },
      { text: "A decision in 48 hours means no peer review.", quote: "Acceptance within 48 hours of submission." },
    ],
    todo: ["Don't pay or submit.", "If you already paid, ask your bank about a chargeback and keep the emails.", "Tell colleagues: share this report."],
    call: { id: "wce-2027", name: "World Congress on Everything 2027", closes: "2026-12-18" },
  },
];
export const SAMPLE_INPUTS = ["scholarvault.in/c/icds-2027", "globalsummit-eng.example", "worldcongress-everything.example"];

export function findReport(q: string): Report | undefined {
  const t = q.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "");
  return REPORTS.find((r) => r.match.some((m) => t === m || t.includes(m)));
}

export type Call = { id: string; name: string; series: string; closes: string; dates: string; mode: string; verdict: Verdict; fit: string };

/**
 * Calls for papers, each already through the conference check. Sample; with
 * real data these are conference_editions with an open call, ranked by your
 * keywords, with their latest check result.
 */
export const CALLS: Call[] = [
  { id: "ncra-2027", name: "NCRA 2027", series: "National Conference on Research Analytics", closes: "2026-12-09", dates: "6–7 Aug 2027", mode: "In person, Pune", verdict: "verified", fit: "Matches 3 of your keywords" },
  { id: "svacs-2027", name: "SVACS 2027", series: "Symposium on Applied AI and Cyber Security", closes: "2027-01-10", dates: "6–7 Feb 2027", mode: "Virtual", verdict: "verified", fit: "Fits your edge caching paper" },
  { id: "wce-2027", name: "World Congress on Everything 2027", series: "Promises Scopus indexing to every paper", closes: "2026-12-18", dates: "3–4 Mar 2027", mode: "In person, Dubai", verdict: "risk", fit: "The check found 4 warning signs" },
];

/** The report for a call, if that venue has been checked. */
export const reportFor = (name: string) => REPORTS.find((r) => r.name === name || r.call?.name === name);
