/**
 * Sample records behind the public pages: papers (the "paper passport") and
 * certificates. Shapes follow production's tables (conference_submissions and
 * their events, conference_registrations, conference_credentials) so the
 * pages can switch to Supabase reads later. Every person here is fictional,
 * except the local sample viewer, who is listed on the papers so the author
 * view can be seen. With demo data off, nothing is found.
 */
import { flowFor, issuedHere, replacedBy } from "@/app/flow/store";

export type Screening = "pending" | "passed" | "revision_required" | "failed";
export type Decision = "pending" | "accepted" | "minor_revision" | "major_revision" | "rejected";
export type Delivery = "queued" | "sent" | "delivered" | "bounced";
export type Payment = "pending" | "verifying" | "paid" | "failed";

export type PaperAuthor = { name: string; institution: string; country: string; email: string; corresponding?: boolean; presenting?: boolean };
export type PaperEvent = {
  id: string;
  at: string;
  kind: "submitted" | "email_verified" | "screening" | "decision" | "revision" | "registration" | "payment" | "letter";
  title: string;
  body?: string;
  /** The email this step sent, with its delivery status from Resend's events. */
  email?: { template: string; to: string; status: Delivery };
};
export type Paper = {
  linkedReference?: string;
  paidEditionSeat?: boolean;
  reference: string;
  edition: { slug: string; name: string; mark: string; dates: string; mode: string };
  title: string;
  track: string;
  type: "Abstract" | "Proposal" | "Poster";
  abstract: string;
  keywords: string[];
  authors: PaperAuthor[];
  submittedAt: string;
  origin: "guest" | "account";
  screening: Screening;
  decision: Decision;
  /** A student grant: a full or half fee waiver, redeemed or not. */
  grant?: { kind: "full" | "half"; code: string; redeemed: boolean };
  registration?: { number: string; category: string; amount: number; currency: "INR" | "USD"; payment: Payment; method: string };
  revisionDue?: string;
  feedback?: string;
  events: PaperEvent[];
};

const ICDS = { slug: "icds-2027", name: "ICDS 2027", mark: "ICDS", dates: "20–21 Feb 2027", mode: "Virtual" };
const YOU = { name: "Shyam R", institution: "Sample Institute of Technology", country: "India", email: "shyam@example.edu" };

const PAPERS: Paper[] = [
  {
    reference: "SV-ICDS-261128-4C2",
    edition: ICDS,
    title: "Edge caching for research data portals",
    track: "Research data infrastructure",
    type: "Abstract",
    abstract:
      "Research data portals serve large files to readers spread across slow and fast networks. We place a small cache at the network edge in front of three university portals and measure what readers wait for, what it costs to keep, and what goes stale. Cached reads were faster for most downloads, storage cost stayed flat, and a simple freshness rule kept stale results rare. We describe the rule, the failure cases, and how a portal team can adopt it in a week.",
    keywords: ["caching", "research data", "edge networks", "provenance"],
    authors: [
      { name: "Asha Verma", institution: "Northfield University", country: "India", email: "asha@example.org", corresponding: true, presenting: true },
      { ...YOU, presenting: false },
    ],
    submittedAt: "2026-11-28T10:12:00+05:30",
    origin: "guest",
    screening: "passed",
    decision: "accepted",
    registration: { number: "REG-ICDS-27-0412", category: "Faculty or researcher", amount: 4999, currency: "INR", payment: "paid", method: "UPI" },
    events: [
      { id: "e1", at: "2026-11-28T10:12:00+05:30", kind: "submitted", title: "Abstract received", body: "Submitted from the ICDS website, without an account.", email: { template: "Confirm your email", to: "asha@example.org", status: "delivered" } },
      { id: "e2", at: "2026-11-28T10:16:00+05:30", kind: "email_verified", title: "Email confirmed" },
      { id: "e3", at: "2026-11-30T15:40:00+05:30", kind: "screening", title: "Passed screening", body: "In scope, complete, and within the word limit.", email: { template: "Screening update", to: "asha@example.org", status: "delivered" } },
      { id: "e4", at: "2026-12-03T11:05:00+05:30", kind: "decision", title: "Accepted for presentation", body: "Two reviewers recommended acceptance.", email: { template: "Acceptance", to: "asha@example.org", status: "delivered" } },
      { id: "e5", at: "2026-12-04T09:30:00+05:30", kind: "registration", title: "Registered", body: "Faculty or researcher, presenting online." },
      { id: "e6", at: "2026-12-04T09:31:00+05:30", kind: "payment", title: "Payment confirmed", body: "₹4,999 by UPI.", email: { template: "Payment receipt", to: "asha@example.org", status: "delivered" } },
    ],
  },
  {
    reference: "SV-ICDS-261205-7A1",
    edition: ICDS,
    title: "Retraction signals in citation graphs of early-career researchers",
    track: "Integrity and provenance",
    type: "Abstract",
    abstract:
      "We trace how retracted papers keep being cited by early-career researchers and test three ways of warning them at the moment of citing. A browser prompt cut citations of retracted work the most, while a reference-manager flag was ignored more often. We report the size of each effect and the cases where warnings were wrong.",
    keywords: ["retractions", "citation analysis", "research integrity"],
    authors: [{ ...YOU, corresponding: true, presenting: true }],
    submittedAt: "2026-12-05T18:42:00+05:30",
    origin: "guest",
    screening: "pending",
    decision: "pending",
    events: [
      { id: "e1", at: "2026-12-05T18:42:00+05:30", kind: "submitted", title: "Abstract received", body: "Submitted from scholarvault.in, without an account.", email: { template: "Confirm your email", to: YOU.email, status: "delivered" } },
      { id: "e2", at: "2026-12-05T18:44:00+05:30", kind: "email_verified", title: "Email confirmed", body: "Confirmed with a 6-digit code." },
    ],
  },
  {
    reference: "SV-ICDS-261130-2F9",
    edition: ICDS,
    title: "A rubric for disclosing AI assistance in conference abstracts",
    track: "Responsible AI for research",
    type: "Proposal",
    abstract:
      "Authors disclose AI assistance in very different ways, which leaves reviewers unsure what was done. We propose a five-line rubric, test it with forty volunteer authors, and compare how reviewers judged disclosed and undisclosed use. The rubric made disclosures shorter and easier to judge.",
    keywords: ["AI disclosure", "peer review", "policy"],
    authors: [
      { ...YOU, corresponding: true, presenting: true },
      { name: "Kiran Das", institution: "Eastgate College", country: "India", email: "kiran@example.net" },
    ],
    submittedAt: "2026-11-30T12:00:00+05:30",
    origin: "account",
    screening: "passed",
    decision: "minor_revision",
    revisionDue: "2026-12-14",
    feedback: "Say how the forty volunteers were chosen, and add one example of a disclosure before and after the rubric.",
    events: [
      { id: "e1", at: "2026-11-30T12:00:00+05:30", kind: "submitted", title: "Proposal received", body: "Submitted from your ScholarVault account." },
      { id: "e2", at: "2026-12-01T10:20:00+05:30", kind: "screening", title: "Passed screening", email: { template: "Screening update", to: YOU.email, status: "delivered" } },
      { id: "e3", at: "2026-12-05T16:10:00+05:30", kind: "decision", title: "Small changes requested", body: "Revise by 14 Dec. The reviewers' notes come with it.", email: { template: "Revision requested", to: YOU.email, status: "delivered" } },
    ],
  },
  {
    reference: "SV-ICDS-261127-9B3",
    edition: ICDS,
    title: "Low-cost search over regional-language theses",
    track: "Discovery and search",
    type: "Poster",
    abstract:
      "Theses written in regional languages are hard to find. We build a search index over a sample of digitised theses using a small multilingual model and test it with library staff. Staff found the right thesis more often and faster than with the catalogue alone.",
    keywords: ["search", "multilingual", "theses", "libraries"],
    authors: [
      { name: "Meera Pillai", institution: "Riverside University", country: "India", email: "meera@example.org", corresponding: true, presenting: true },
      { ...YOU },
    ],
    submittedAt: "2026-11-27T09:00:00+05:30",
    origin: "guest",
    screening: "passed",
    decision: "accepted",
    grant: { kind: "full", code: "WAIVE100-ICDS-9B3", redeemed: false },
    events: [
      { id: "e1", at: "2026-11-27T09:00:00+05:30", kind: "submitted", title: "Poster received", body: "Submitted from the ICDS website, without an account.", email: { template: "Confirm your email", to: "meera@example.org", status: "delivered" } },
      { id: "e2", at: "2026-11-27T09:05:00+05:30", kind: "email_verified", title: "Email confirmed" },
      { id: "e3", at: "2026-11-29T14:00:00+05:30", kind: "screening", title: "Passed screening", email: { template: "Screening update", to: "meera@example.org", status: "delivered" } },
      { id: "e4", at: "2026-12-02T17:45:00+05:30", kind: "decision", title: "Accepted, with a full student grant", body: "The registration fee is waived.", email: { template: "Acceptance", to: "meera@example.org", status: "bounced" } },
    ],
  },
];

/** The account's real papers (Demo data off), in the same shape as the samples. Set by usePapersSync. */
let REAL_PAPERS: Paper[] | null = null;
export function setRealPaperList(p: Paper[] | null) {
  REAL_PAPERS = p;
}

export function findPaper(reference: string, demo: boolean): Paper | null {
  if (!demo) return REAL_PAPERS?.find((x) => x.reference.toLowerCase() === reference.trim().toLowerCase()) ?? null;
  const p = PAPERS.find((x) => x.reference.toLowerCase() === reference.trim().toLowerCase());
  return p ? withFlow(p) : null;
}

/** The paper with the sample round trip's steps applied (see app/flow/store). */
function withFlow(p: Paper): Paper {
  const f = flowFor(p.reference);
  if (!f) return p;
  const events = [...p.events, ...f.events];
  const decided = p.decision !== "pending";
  switch (f.status) {
    case "changes":
      return { ...p, events, screening: decided ? p.screening : "revision_required", revisionDue: f.ask?.due || p.revisionDue, feedback: f.ask?.notes.map((n) => n.text).join(" ") ?? p.feedback };
    case "revised":
      // A revision after review goes back to the reviewers; one before review, back to screening.
      return decided && p.decision !== "accepted" && p.decision !== "rejected" ? { ...p, events, decision: "pending", screening: "passed" } : { ...p, events, screening: decided ? p.screening : "pending" };
    case "passed":
      return { ...p, events, screening: "passed" };
    case "declined":
      return { ...p, events, screening: "failed" };
    default:
      return { ...p, events };
  }
}

/** Papers that list this email: what a sign-up or sign-in would attach to the account. */
export function papersFor(email: string, demo: boolean): Paper[] {
  if (!demo) return REAL_PAPERS ?? [];
  if (!email) return [];
  return PAPERS.filter((p) => p.authors.some((a) => a.email.toLowerCase() === email.toLowerCase())).map(withFlow);
}

export const SAMPLE_REFERENCES = PAPERS.map((p) => p.reference);

/* ── certificates ───────────────────────────────────────── */

/** What a university checks, kept in Supabase per edition (settings.public_record), served by worker/records.ts. */
export type PublicRecord = {
  descriptor: string;
  countries: string[];
  proceedings: { title?: string; isbn?: string; doi?: string; publisher?: string } | null;
  site: string | null;
  afterNote: string | null;
};

/** The public paper record (GET /api/public/paper/:reference): no emails, payments or feedback. */
export type PublicPaper = {
  reference: string;
  title: string;
  type: string;
  track: string | null;
  keywords: string[];
  decision: string;
  screening: string;
  submittedAt: string | null;
  authors: { name: string; institution: string; country: string; presenting: boolean; corresponding: boolean }[];
  certificates: { number: string; kind: string; recipient: string; issuedAt: string | null }[];
  edition: { slug: string; name: string; short: string; startsAt: string | null; endsAt: string | null; over: boolean; place: string; organizer: string; record: PublicRecord };
};

export type CredentialStatus = "issued" | "revoked" | "superseded";
export type Credential = {
  number: string;
  status: CredentialStatus;
  kind: string;
  recipient: string;
  /** What it is for, one line. */
  for: string;
  edition: {
    name: string;
    series: string;
    dates: string;
    mode: string;
    organizer: string;
    /** From the server (worker/records.ts): the full name, where, whether it's over, and the public record facts. */
    slug?: string;
    fullName?: string;
    place?: string;
    over?: boolean;
    record?: PublicRecord;
  };
  issuedAt: string;
  revokedAt?: string;
  reason?: string;
  supersededBy?: string;
  /** The paper it is for, when there is one. */
  paper?: string;
  /** The account email it belongs to (never shown publicly). */
  holder?: string;
};

const CREDENTIALS: Credential[] = [
  {
    number: "SVC-ICDS26-000184",
    status: "issued",
    kind: "Certificate of presentation",
    recipient: "Asha Verma",
    for: "Presented “Edge caching for research data portals”",
    edition: { name: "ICDS 2026", series: "International Conference on Data Systems", dates: "21–22 Feb 2026", mode: "Virtual", organizer: "ICDS organizers" },
    issuedAt: "2026-03-02",
  },
  {
    number: "SVC-ICDS26-000077",
    status: "revoked",
    kind: "Certificate of participation",
    recipient: "Rohan Mehta",
    for: "Attended both conference days",
    edition: { name: "ICDS 2026", series: "International Conference on Data Systems", dates: "21–22 Feb 2026", mode: "Virtual", organizer: "ICDS organizers" },
    issuedAt: "2026-03-02",
    revokedAt: "2026-03-09",
    reason: "Issued in error: attendance was not recorded on either day.",
  },
  {
    number: "SVC-ICDS26-000052",
    status: "superseded",
    kind: "Certificate of presentation",
    recipient: "Meera Pilai",
    for: "Presented “Search over regional-language theses”",
    edition: { name: "ICDS 2026", series: "International Conference on Data Systems", dates: "21–22 Feb 2026", mode: "Virtual", organizer: "ICDS organizers" },
    issuedAt: "2026-03-02",
    supersededBy: "SVC-ICDS26-000131",
    reason: "Replaced to correct the spelling of the recipient's name.",
  },
  {
    number: "SVC-ICDS26-000131",
    status: "issued",
    kind: "Certificate of presentation",
    recipient: "Meera Pillai",
    for: "Presented “Search over regional-language theses”",
    edition: { name: "ICDS 2026", series: "International Conference on Data Systems", dates: "21–22 Feb 2026", mode: "Virtual", organizer: "ICDS organizers" },
    issuedAt: "2026-03-05",
  },
  {
    number: "SVC-ICDS26-000203",
    status: "issued",
    kind: "Certificate of session chairing",
    recipient: "Shyam R",
    holder: "shyam@example.edu",
    for: "Chaired the session “Data systems for research archives”",
    edition: { name: "ICDS 2026", series: "International Conference on Data Systems", dates: "21–22 Feb 2026", mode: "Virtual", organizer: "ICDS organizers" },
    issuedAt: "2026-03-02",
  },
  // The sample viewer's earlier certificates, so the Certificates page shows a real collection.
  {
    number: "SVC-ICDS25-000418",
    status: "issued",
    kind: "Certificate of presentation",
    recipient: "Shyam R",
    holder: "shyam@example.edu",
    for: "Presented “Caching strategies for institutional repositories”",
    edition: { name: "ICDS 2025", series: "International Conference on Data Systems", dates: "13–14 Feb 2025", mode: "Hybrid, Chennai", organizer: "ICDS organizers" },
    issuedAt: "2025-02-24",
  },
  {
    number: "SVC-ICDS25-000502",
    status: "issued",
    kind: "Best paper award",
    recipient: "Shyam R",
    holder: "shyam@example.edu",
    for: "Best paper in Systems and infrastructure",
    edition: { name: "ICDS 2025", series: "International Conference on Data Systems", dates: "13–14 Feb 2025", mode: "Hybrid, Chennai", organizer: "ICDS organizers" },
    issuedAt: "2025-02-24",
  },
  {
    number: "SVC-NCRA25-000061",
    status: "issued",
    kind: "Certificate of reviewing",
    recipient: "Shyam R",
    holder: "shyam@example.edu",
    for: "Reviewed 4 papers for the programme committee",
    edition: { name: "NCRA 2025", series: "National Conference on Research Analytics", dates: "8–9 Aug 2025", mode: "In person, Pune", organizer: "NCRA organizing committee" },
    issuedAt: "2025-08-20",
  },
  {
    number: "SVC-NCRA25-000112",
    status: "issued",
    kind: "Certificate of presentation",
    recipient: "Shyam R",
    holder: "shyam@example.edu",
    for: "Presented “Measuring reference decay in Indian journals”",
    edition: { name: "NCRA 2025", series: "National Conference on Research Analytics", dates: "8–9 Aug 2025", mode: "In person, Pune", organizer: "NCRA organizing committee" },
    issuedAt: "2025-08-20",
  },
  {
    number: "SVC-WOSI25-000019",
    status: "issued",
    kind: "Certificate of participation",
    recipient: "Shyam R",
    holder: "shyam@example.edu",
    for: "Took part in both workshop days",
    edition: { name: "WOSI 2025", series: "Workshop on Open Science in India", dates: "3–4 Oct 2025", mode: "Virtual", organizer: "WOSI team" },
    issuedAt: "2025-10-10",
  },
  {
    number: "SVC-ICDS26-000233",
    status: "issued",
    kind: "Certificate of reviewing",
    recipient: "Shyam R",
    holder: "shyam@example.edu",
    for: "Reviewed 6 papers for the ICDS 2026 programme committee",
    edition: { name: "ICDS 2026", series: "International Conference on Data Systems", dates: "21–22 Feb 2026", mode: "Virtual", organizer: "ICDS organizers" },
    issuedAt: "2026-03-02",
  },
  {
    number: "SVC-NCRA26-000008",
    status: "issued",
    kind: "Invited talk",
    recipient: "Shyam R",
    holder: "shyam@example.edu",
    for: "Invited talk: “Keeping research records checkable”",
    edition: { name: "NCRA 2026", series: "National Conference on Research Analytics", dates: "7 Aug 2026", mode: "In person, Pune", organizer: "NCRA organizing committee" },
    issuedAt: "2026-08-14",
  },
];

/** Numbers already in the sample viewer's collection before this visit: the arrival shows only what's new. */
export const SEEN_CREDENTIALS = ["SVC-ICDS25-000418", "SVC-ICDS25-000502", "SVC-NCRA25-000061", "SVC-NCRA25-000112", "SVC-WOSI25-000019", "SVC-ICDS26-000233", "SVC-NCRA26-000008"];

export function findCredential(number: string, demo: boolean): Credential | null {
  if (!demo) return null;
  const c = [...CREDENTIALS, ...issuedHere()].find((x) => x.number.toLowerCase() === number.trim().toLowerCase());
  if (!c) return null;
  const r = replacedBy(c.number);
  return r && c.status === "issued" ? { ...c, status: "superseded", supersededBy: r.by, reason: r.reason } : c;
}

/** The account's real certificates (Demo data off), in the same shape as the samples. Set by usePapersSync. */
let REAL_CREDENTIALS: Credential[] | null = null;
export function setRealCredentialList(c: Credential[] | null) {
  REAL_CREDENTIALS = c;
}

/** Every certificate on this account: what the Certificates page lists. */
export function credentialsFor(email: string, demo: boolean): Credential[] {
  if (!demo) return REAL_CREDENTIALS ?? [];
  if (!email) return [];
  return [...CREDENTIALS, ...issuedHere()].filter((c) => c.holder?.toLowerCase() === email.toLowerCase()).map((c) => findCredential(c.number, demo)!);
}

export const SAMPLE_CREDENTIALS = CREDENTIALS.map((c) => ({ number: c.number, status: c.status, recipient: c.recipient }));

/** Every public link starts here, so emails, QR codes and letters agree. */
export const paperUrl = (reference: string) => `/p/${encodeURIComponent(reference)}`;
export const credentialUrl = (number: string) => `/v/${encodeURIComponent(number)}`;
