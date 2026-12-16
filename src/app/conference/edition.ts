/**
 * One hosted conference edition, as its public page needs it. Everything here
 * is a fictional sample (marked "Sample" on the page) until the page reads the
 * edition from Supabase. ICDS 2027 is the demo edition used across the app.
 */
export type Track = { id: string; name: string; line: string };
/** `ids`: the real category per currency (Demo data off), for the registration route. */
export type Fee = { id: string; label: string; who: string; inr: number; usd: number; ids?: { INR?: string; USD?: string } };
export type KeyDate = { id: string; label: string; date: string; state: "done" | "next" | "later" };

export type Edition = {
  slug: string;
  series: string;
  mark: string;
  name: string;
  edition: number;
  tagline: string;
  starts: string;
  ends: string;
  mode: "Virtual" | "In person" | "Hybrid";
  venue: string;
  host: string;
  organizers: { role: string; name: string }[];
  about: string[];
  tracks: Track[];
  dates: KeyDate[];
  fees: Fee[];
  gstRate: number;
  abstractWords: { min: number; max: number };
  keywordsMax: number;
  keywordsMin: number;
  types: { id: string; label: string; line: string }[];
  health: { score: number; checks: { label: string; ok: boolean }[] };
  open: { abstracts: boolean; registration: boolean };
};

export const SAMPLE_EDITION: Edition = {
  slug: "icds-2027",
  series: "International Conference on Data Systems",
  mark: "ICDS",
  name: "ICDS 2027",
  edition: 3,
  tagline: "Systems that keep research data honest, fast and findable.",
  starts: "2027-02-20",
  ends: "2027-02-21",
  mode: "Virtual",
  venue: "Main stage and two breakout rooms",
  host: "Hosted on ScholarVault",
  organizers: [
    { role: "Organizing committee", name: "ICDS organizers" },
    { role: "Platform", name: "ScholarVault" },
  ],
  about: [
    "ICDS brings together people who build and study data systems for research: storage, provenance, search, integrity and the tools that sit on top.",
    "Every accepted paper is presented live, gets a verifiable certificate, and stays on the record of each author.",
  ],
  tracks: [
    { id: "infra", name: "Research data infrastructure", line: "Storage, caching, pipelines and the cost of keeping data." },
    { id: "integrity", name: "Integrity and provenance", line: "Retractions, citation checks, reproducibility." },
    { id: "ai", name: "Responsible AI for research", line: "Assistants, evaluation and where they go wrong." },
    { id: "search", name: "Discovery and search", line: "Finding papers, people and datasets." },
  ],
  dates: [
    { id: "cfp", label: "Call for abstracts opens", date: "2026-10-01", state: "done" },
    { id: "abs", label: "Abstracts close", date: "2026-12-09", state: "next" },
    { id: "dec", label: "Decisions sent", date: "2026-12-30", state: "later" },
    { id: "reg", label: "Registration closes", date: "2027-01-31", state: "later" },
    { id: "conf", label: "Conference days", date: "2027-02-20", state: "later" },
  ],
  // Same categories and prices as the production Dodo catalog (src/lib/dodoProductCatalog.ts).
  fees: [
    { id: "student_scholar", label: "Student or scholar", who: "UG, PG and PhD with a valid ID", inr: 2500, usd: 129 },
    { id: "faculty_researcher", label: "Faculty or researcher", who: "Teaching and research staff", inr: 4999, usd: 199 },
    { id: "co_author", label: "Co-author", who: "A second author of an accepted paper", inr: 2200, usd: 79 },
    { id: "industry_professional", label: "Industry", who: "Company and lab researchers", inr: 9999, usd: 397 },
    { id: "listener", label: "Listener", who: "Attend without presenting", inr: 1999, usd: 99 },
  ],
  gstRate: 0.18,
  abstractWords: { min: 150, max: 300 },
  keywordsMax: 8,
  keywordsMin: 3,
  types: [
    { id: "abstract", label: "Abstract", line: "Present finished or near-finished work" },
    { id: "proposal", label: "Proposal", line: "Work in progress, for feedback" },
    { id: "poster", label: "Poster", line: "A short visual session" },
  ],
  health: {
    score: 84,
    checks: [
      { label: "Organizers verified", ok: true },
      { label: "Dates and fees published", ok: true },
      { label: "Review process stated", ok: true },
      { label: "Kit on the conference website", ok: false },
    ],
  },
  open: { abstracts: true, registration: true },
};

export const inr = (n: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);
export const usd = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
export const day = (iso: string, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }) => new Date(iso + "T00:00:00").toLocaleDateString("en-IN", opts);

/** Indian states and union territories, for the GST place of supply. */
export const IN_STATES = [
  "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chhattisgarh", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jharkhand",
  "Karnataka", "Kerala", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Punjab",
  "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal",
  "Andaman and Nicobar Islands", "Chandigarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Jammu and Kashmir", "Ladakh", "Lakshadweep", "Puducherry",
];

/** GSTIN: 2-digit state code, 10-character PAN, entity number, Z, check character. */
export const GSTIN = /^[0-3][0-9][A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
/** Indian mobile: 10 digits starting 6 to 9, optional +91 or 0. */
export const IN_MOBILE = /^(?:\+?91[\s-]?|0)?[6-9]\d{9}$/;
export const PIN = /^[1-9]\d{5}$/;
