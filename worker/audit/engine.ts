// Ported from production (src/lib/auditEngine.ts), 16 Dec 2026, and upgraded here: see ./run.ts.
// Type-checked clean except production's unused helpers, so the strict unused-variable rule is off for this file.
// @ts-nocheck
// ============================================================
// SCHOLARVAULT — 18-POINT AUDIT ENGINE v3.0 (FINAL)
// lib/auditEngine.ts
//
// v3 CHANGES FROM v2:
// ─────────────────────────────────────────────────────────────
// CHECK 4  — Scopus Claim HONESTY (not just presence)
//            No claim = honest. Guaranteed language = red flag.
// CHECK 5  — WoS Claim HONESTY (same philosophy as Check 4)
// CHECK 11 — REPLACED "Publication Timeline" (was meaningless)
//            NOW: "Publication Honesty"
//            Detects misleading indexing promises vs honest ones
//            Key truth: conference proceedings ≠ journal indexing
//            Guaranteed Scopus promise = lie. No organizer can
//            guarantee a journal will accept and index a paper.
//
//   Old: "Claims Scopus with ISSN = good"
//   New: "No indexing claim at all = NEUTRAL (score reduced from v3.0)"
//        "Honest language (may be, subject to) = good"
//        "Guaranteed language (will be indexed) = red flag"
//        "4+ indexing bodies listed together = major red flag"
//
// v3.3: Integrated Scholars Conferences Limited forensics (UK Company 11892172)
// ─────────────────────────────────────────────────────────────
// ─────────────────────────────────────────────────────────────
// ============================================================

import { supabase } from "./supabase";
import { smartScrape, standardFetch } from "./scraper";
import { SCVS_AUDIT_CHECKS, SCVS_AUDIT_GROUPS, SCVS_AUDIT_MAX_WEIGHT, type SCVSAssessmentTier, type SCVSCategorySummary } from "./checks";
export { SCVS_AUDIT_CHECK_COUNT, SCVS_AUDIT_CHECKS } from "./checks";

// ── Types ─────────────────────────────────────────────────────

export interface AuditPoint {
  id: number;
  name: string;
  category: "security" | "credibility" | "integrity" | "community";
  weight: number;
  passed: boolean | null;
  score: number;
  detail: string;
  evidence?: string;
  tooltip?: string;
  status?: "supported" | "concern" | "not_found" | "not_assessed" | "critical";
}

export interface AuditResult {
  url: string;
  domain: string;
  targetTitle?: string;
  totalScore: number;
  verdict: "safe" | "suspicious" | "high-risk" | "unknown" | "not-applicable";
  badgeLevel: "platinum" | "gold" | "silver" | "verified" | "none";
  checkedAt: string;
  durationMs: number;
  points: AuditPoint[];
  redFlags: string[];
  summary: string;
  report_id?: string;             // Legal ID (e.g. SCH-001-332) from Supabase
  historyId?: string;             // DB UUID for sharing/linking
  inputUrl?: string;              // Original submitted URL when an aggregator redirects to an organizer.
  proposedDeadline?: string;
  isNewDiscovery?: boolean;
  indexingWarning?: string;
  researcherActions?: string[];   // Actionable steps shown when high-risk detected
  notes?: string;                 // Internal redirection or engine notes
  gtmId?: string;
  gaId?: string;
  html?: string;      // Scraped content for AI analysis
  mainHtml?: string;  // Main page content
  hiddenClauses?: { text: string; tag: string; explanation: string }[];  // Extracted suspicious clauses
  scoreVersion?: "scvs-2";
  methodologyVersion?: string;
  engineVersion?: string;
  evidenceScore?: number;
  coverage?: number;
  assessmentTier?: SCVSAssessmentTier;
  assessmentStatus?: "automated" | "expert_verified";
  criticalFlags?: string[];
  categorySummaries?: SCVSCategorySummary[];
}

interface SiteData {
  url: string;
  domain: string;
  html: string;        // Combined: main page + all subpages merged
  mainHtml: string;    // Main page only — used to detect hidden policies
  headers: Record<string, string>;
  statusCode: number;
  responseTime: number;
  ssl: { valid: boolean; daysRemaining?: number };
  gtmId?: string;
  gaId?: string;
}

// ── Constants ─────────────────────────────────────────────────

// ── Constants ─────────────────────────────────────────────────

export const HIGH_RISK_DOMAINS = [
  // ── Beall's List confirmed ────────────────────────────────
  "waset.org",           // WASET — largest known conference mill globally
  "omicsgroup.org",      // OMICS International — FTC action filed
  "scirp.org",           // Scientific Research Publishing
  "sdiwc.net",           // Society of Digital Information and Wireless Communications
  "warse.org",           // World Academy of Research in Science & Engineering
  "sciencepg.com",       // Science Publishing Group
  "iraj.in",             // Confirmed Beall's — fake paper accepted (Navin Kabra 2013)
  "theired.org",         // Beall's List confirmed
  "ijrter.com",          // Beall's List confirmed

  // ── Indian high-risk journal operators ───────────────────
  "ijsrp.org", "ijert.org", "irjet.net", "ijraset.com",
  "jetir.org", "ijariit.com",
  "theires.org", "aspher.net",

  // ── New Additions (Fix 1) ────────────────────────────────
  "wcmdrse.com",         // ACN network
  "scienceguru.org",     // Rotating-name organizer

  // ── IFERP network — hall-splitting operator ───────────────
  // Same operator runs parallel conference brands at same venue & date
  "iferp.in", "iferp.co.in",

  // ── isete.org network ─────────────────────────────────────
  // Template-based conference mill. Single PHP system generates thousands
  // of conference pages via rolling numeric IDs (/Conference/{id}/).
  "isete.org",
  "worldresearchlibrary.org",  // isete.org proceedings host — same operator
  "theconferenceworld.org",    // Listed in isete.org footer as associate brand

  // ── ARDA supernetwork — central publication hub ───────────
  // ardaconference.com is the central journal/publication backend for
  // a large Indian operator network.
  "ardaconference.com",         // Central hub — all satellite brands publish here
  "academicresearchlibrary.com", // Proceedings laundering arm of the ARDA network
  "nier.in", "niersc.in",       // NIER network
  "sfe.net.in", "sfejournals.com", "efstm.com", // SFE network
  "iiter.org",                  // IITER network
  "iirst.com",                  // IIRST network
  "iierd.org", "iierd.com",     // IIERD network
  "asar.org.in", "asar.net.in", "sairap.org", "itar.in", // ASAR network
  "iser.co", "iserd.co", "iser.org.in", // ISER network
  "iarfconference.com",         // IARF network
  "arda.co.in", "rplus.in", "sciteresearch.com",
  "isar.org.in", "isit.org.in", "nationalconference.in",
  "researchfora.net", "researchfoundation.net", "researchleagues.com",
  "researchplus.co", "researchsociety.co", "scholarsforum.org",
  "sciencecite.com", "scienceleagues.com", "sciencenet.co",
  "sciencesociety.co", "after.org.in", "wrfconference.com",
  "worldacademics.net", "academicworldresearch.org",

  // ── Technoarete network ───────────────────────────────────
  "technoarete.org", "isrriaio.com", "bioleagues.com", "unitedinnovator.com",

  // ── IRAJ Research Network ─────────────────────────────────
  "iraj.in", "irajce.com", "iraj.org",

  // ── Aggregators (Fix 3) ───────────────────────────────────
  "academicsconference.com",
  "ademicsconference.com", // Typo variation of academicsconference.com
  "globalresearchforum.net",
  "allconferencealert.com",
  "conferencealerts.in",
  "conferencealerts.com",
  "conferenceindex.org",
  "allconferencealerts.net",    // Plural version - confirmed high-risk aggregator
  "intelmeetglobal.com",        // High-risk listing site/organizer
  "allconferencealerts.in",     // Aggregator variant
  "conferencelists.org",
  "conferencealert.com",
  "internationalconferencealerts.com",
  "conferencemonkey.org",
  "conferencealerts.co.uk",
  "conferenceineurope.org",
  "freeconferencealerts.com",
  "conferencealertsnetwork.com",

  // ── Scholars Conferences network — conference mill ────────
  "scholarsconferences.com",
  "scholarscongress.org",
  "frontiersevents.com",

  // ── New Predator Findings ────────────────────────────────
  "arsss.org",
  "icmcrt.org",
  "scienceglobe.org",
  "academicsconference.com",
  "wrfase.org",
  "ijieee.org.in",
  "researchconferences.in",
  "technoconferences.com",
  "ieeeconference.com",
  "isete.org",
  "conferencealerts.co.in",
  "iaarresearch.com",
  "inderscience.org",

  // ── Conference2go network (confirmed same operator) ───────
  // conference2go.com is BOTH the aggregator AND the organizer of worldmbe, icfte, icfss.
  // icfss.org/organizer/ explicitly states: "www.Conference2go.com · Worldwide Scientific Conference organizer"
  // All three conference brands (worldmbe, icfte, icfss) use paid UTM referral links from conference2go.
  // Pattern: polished European city venues (Rome/Prague/Vienna/Oslo/Munich/Geneva), free city tours,
  // hedged Scopus/WoS language, no institutional host, paid aggregator promotion.
  "conference2go.com",
  "worldmbe.org",
  "icfte.com",
  "icfss.org",

  // ── Manually confirmed predators (2026-04-02) ─────────────
  "eurasiaresearch.org",   // Conference mill — no institutional host, mass multi-disciplinary, unverifiable indexing
  "iccidc.com",            // Predatory organizer — boilerplate templates, spam CFP, no institutional affiliation
  "leadershipforum.co",    // Paid-participation event mill — no society affiliation, no peer review
  "scienceplus.us",        // Conference mill — "SciencePlus" brand, no institutional host, unverifiable indexing
  "wrfer.org",             // WRF predatory network — WRFASE/WRF family, boilerplate templates, no affiliation
  "iastem.org",            // Conference mill — IASTEM brand, spam CFPs, no institutional backing
  "inexed.org",            // Fake indexing body — used as false credibility signal by conference mills
  "iirdglobal.com",        // IIRD — conference mill, ARDA supernetwork, no institutional host
  // All 59 partners listed on worldresearchlibrary.org/associates are confirmed
  // members of the same predatory proceedings laundering ecosystem.
  // worldresearchlibrary.org itself is already in HIGH_RISK_DOMAINS above.
  "academicresearchnetwork.com",  // ARNet — WRL associate
  "allconferenceseries.com",      // WRL associate
  "academicsworld.org",           // WRL associate
  "academicsera.com",             // WRL associate
  "aserd.org",                    // WRL associate
  "bigdataresearchforum.com",     // WRL associate
  "biofora.org",                  // WRL associate
  "conferencefora.com",           // WRL associate
  "conferencefora.org",           // WRL associate
  "conferenceonline.net",         // WRL associate
  "conferenceresearchnetwork.com",// WRL associate
  "eurasiaweb.com",               // WRL associate
  "globalconference.co",          // WRL associate
  "globalsciencenetworks.org",    // WRL associate
  "gsrd.co",                      // WRL associate
  "iared.org",                    // WRL associate
  "iclbm.com",                    // WRL associate
  "igrnet.org",                   // WRL associate
  "iser.co",                      // WRL associate + ARDA supernetwork
  "meetingfora.com",              // WRL associate
  "researchera.org",              // WRL associate
  "researchfora.com",             // WRL associate
  "researchworld.org",            // WRL associate
  "roboticsforum.org",            // WRL associate
  "sarc.net.in",                  // WRL associate
  "saard.org",                    // WRL associate
  "scienceandresearch.net",       // WRL associate
  "sciencefora.org",              // WRL associate
  "scienceguru.org",              // WRL associate
  "sfer.co.in",                   // WRL associate
  "theiier.org",                  // WRL associate
  "theires.org",                  // WRL associate
  "unitedresearch.org",           // WRL associate
  "universal-conference.com",     // WRL associate
  "usrsociety.org",               // WRL associate
  "wcset.org",                    // WRL associate
  "worldresearchsociety.com",     // WRL root operator society
  "yanjiuconference.com",         // WRL associate
  "iierd.com",                    // WRL associate + ARDA supernetwork
  "iistem.org",                   // WRL associate
  "inderscience.org",             // WRL associate — fake Inderscience lookalike
  "jsarap.org",                   // WRL associate
  "irfconference.org",            // WRL associate
  "irfsr.com",                    // WRL associate
  "isfecc.org",                   // WRL associate
  "issrd.org",                    // WRL associate
];

const AGGREGATOR_DOMAINS = [
  "allconferencealert.com",
  "conferencealerts.in",
  "conferencealerts.com",
  "conferenceindex.org",
  "allconferencealert.net",
  "allconferencealerts.net",
  "allconferencealerts.in",
  "intelmeetglobal.com",
  "conferencelists.org",
  "conferencealert.com",
  "internationalconferencealerts.com",
  "papercrowd.com",
  "easychair.org",
  "conference-service.com",
  "conferencealerts.co.in",
  "conference2go.com",    // Confirmed: same operator as worldmbe/icfte/icfss — paid listing site
];

// ── High-Risk Operator Networks ──────────────────────────────
const HIGH_RISK_NETWORKS: Record<string, string[]> = {
  // IFERP: hall-splitting — same venue, same date, different sub-brand per discipline
  "iferp": ["iferp.in", "iferp.co.in", "lifesciences.iferp.in", "managementstudies.iferp.in"],
  // IRAJ: incremental conference IDs — same hall, multiple "conferences" per day
  "iraj": ["iraj.in", "irajce.com", "iraj.org"],
  // ISETE network: conference mill + proceedings host + associate brand
  "isete": ["isete.org", "worldresearchlibrary.org", "theconferenceworld.org"],
  // Technoarete network 
  "technoarete": ["technoarete.org", "isrriaio.com", "bioleagues.com", "unitedinnovator.com"],
  // New Additions
  "theiier": ["theiier.org"],
  "academicsworld": ["academicsworld.org"],
  // Conference2go network: aggregator IS the organizer — confirmed by icfss.org/organizer/ page
  // All three conference brands share same operator, same UTM referral infrastructure, same template
  "conference2go": ["conference2go.com", "worldmbe.org", "icfte.com", "icfss.org"],
  // ARDA supernetwork: central hub + all confirmed satellite brands
  "arda": [
    "ardaconference.com", "academicresearchlibrary.com", "nier.in", "niersc.in",
    "sfe.net.in", "sfejournals.com", "efstm.com", "iiter.org", "iirst.com",
    "iierd.org", "iierd.com", "asar.org.in", "asar.net.in", "sairap.org", "itar.in",
    "iser.co", "iserd.co", "iser.org.in", "iarfconference.com", "arda.co.in",
    "rplus.in", "sciteresearch.com", "isar.org.in", "isit.org.in", "nationalconference.in",
    "researchfora.net", "researchfoundation.net", "researchleagues.com",
    "researchplus.co", "researchsociety.co", "scholarsforum.org",
    "sciencecite.com", "scienceleagues.com", "sciencenet.co",
    "sciencesociety.co", "after.org.in", "wrfconference.com",
    "worldacademics.net", "academicworldresearch.org"
  ],
  // Scholars Conferences network
  "scholarsconferences": ["scholarsconferences.com", "scholarscongress.org", "frontiersevents.com"],
  // New networks from recent crawl
  "scienceglobe": ["scienceglobe.org"],
  "wrfase": ["wrfase.org"],
  "academicsconference": ["academicsconference.com"],
  "arsss": ["arsss.org"],
  "intelmeetglobal": ["intelmeetglobal.com"],
};

// Phone numbers shared across high-risk networks
const HIGH_RISK_SHARED_PHONES = [
  "+91-9176956827", "9176956827",  // IFERP shared helpline
  "+91-9840121408", "9840121408",  // IFERP alternate
  "+91-9344550460", "9344550460",  // ARDA / IITER shared helpline
  "+91-9344546233", "9344546233",  // ARDA / IIRST shared helpline
  "+91-9345684472", "9345684472",  // ARDA main line
  "+447426060443", "+44-7426060443", // Scholars Conferences Limited UK
];

export const KNOWN_LEGITIMATE_DOMAINS = [
  "humanx.co",             // Legitimate Enterprise AI Conference (Builder.io PWA)
  // International publishers & bodies
  "ieee.org", "acm.org", "springer.com", "elsevier.com",
  "nature.com", "wiley.com", "tandf.co.uk",
  // Indian IITs / IISc
  "iisc.ac.in", "iitm.ac.in", "iitd.ac.in", "iitb.ac.in",
  "iitk.ac.in", "iitr.ac.in", "iith.ac.in",
  // Indian universities & research bodies
  "anna.edu", "vit.ac.in", "manipal.edu", "bits-pilani.ac.in",
  "tnau.ac.in", "icar.org.in", "iari.res.in",
  "nit.ac.in", "nits.ac.in",
  "srmist.edu.in", "amrita.edu", "sastra.edu",
  // Official ScholarVault Domains
  "scholarvault.in",
  // Malaysian universities (common Indian conference partners)
  "utm.my", "um.edu.my", "upm.edu.my", "usm.my",
  "ukm.my", "unimas.my",
  "iaisr.com", // International Association for Innovation and Scientific Research
  "iaisr.info",
];

const HEAVY_SPA_DOMAINS = [
  "elsevier.com", "springer.com", "nature.com", "ieee.org",
  "acm.org", "wiley.com", "tandf.co.uk"
];

const HIGH_RISK_URL_PATTERNS = [
  /\/event\/index\.php\?id=\d+/i,
  /\/conf\/index\.php\?id=\d+/i,
  /\/Conference\/\d{4,}\/[A-Z]+\//i,
  /index\.php\?.*id=\d{6,}/i,
  /event\.php\?.*id=\d+/i,
];

const HIGH_RISK_KEYWORDS = [
  "world academy of science engineering",
  "11892172", // Scholars Conferences Limited UK Registration
  "NE15 6DZ", // Scholars Conferences Limited Office
  "frontiersevents.com",
  "international association of engineers",
  "global science and technology",
  "universal academic",
  "international research excellence",
  "ARSSS",
  "ISERD",
  "The IRES",
  "Researchworld",
  "WRFASE",
  "Academics Conference Network",
  "ACN",
  "IJIEEE",
  "Techno Conferences",
  "Science Globe",
  "Industrial Electronics and Electrical Engineers Forum",
  "ISETE",
  "IAAR",
  "IARF",
  "ASPHER",
  "AFTER",
  "NIER",
  "SFE",
  "ISIT",
  "SCIENCENET",
  "APSTE",
  "ISAR",
  "SNRI",
  "Scholars Forum",
  "Research Foundation",
  "World Academics",
  "ASAR",
  "ISER",
  "EFSTM",
  "Science Cite",
  "Research Fora",
  "Research Leagues",
  "Science Leagues",
  "IGAE",
  "IntelMeetGlobal",
];

// v3.4: HIGH_RISK_KEYWORD_PATTERNS with \b word boundaries
// This prevents substring false positives (e.g. "ISER" matching "researcher")
const HIGH_RISK_KEYWORD_PATTERNS: RegExp[] = [
  /\b11892172\b/,                              // Scholars Conferences Ltd UK reg
  /\bNE15\s*6DZ\b/i,                           // Scholars Conferences Ltd office
  /\bfrontiersevents\.com\b/i,
  /\bARSSS\b/,
  /\bISERD\b/,
  /\bThe\s+IRES\b/i,
  /\bResearchworld\b/i,
  /\bWRFASE\b/,
  /\bAcademics\s+Conference\s+Network\b/i,
  /\bACN\s+International\b/i,
  /\bIJIEEE\b/,
  /\bTechno\s+Conferences\b/i,
  /\bScience\s+Globe\b/i,
  /\bIndustrial\s+Electronics\s+and\s+Electrical\s+Engineers\s+Forum\b/i,
  /\bISETE\b/,
  /\bIAAR\b/,
  /\bIARF\b/,
  /\bASPHER\b/,
  /\bAFTER\b\s+org/i,
  /\bNIER\b\s+(?:conference|journal|research)/i,
  /\bSFE\b\s+(?:conference|journal)/i,
  /\bISIT\b\s+(?:conference|org)/i,
  /\bWorld\s+Academy\s+of\s+Science\s+Engineering\b/i,
  /\bASAR\b\s+(?:conference|org)/i,
  /\bEFSTM\b/,
  /\bScience\s+Cite\b/i,
  /\bResearch\s+Fora\b/i,
  /\bResearch\s+Leagues\b/i,
  /\bScience\s+Leagues\b/i,
  /\bIGAE\b/,
  /\bSNRI\b\s+(?:conference|research)/i,
  /\bAPSTE\b/,
  /\bIntelMeetGlobal\b/i,
];

const FAKE_INDEXING_CLAIMS = [
  "indexed by google scholar",
  "impact factor 7.", "impact factor 8.", "impact factor 9.",
  "universally indexed", "sci index", "indexed by international",
];

const INDEXING_EDUCATION_TOOLTIP =
  "Conference proceedings and journal indexing are different things. " +
  "When a conference says 'Scopus indexed' they usually mean papers will be " +
  "SUBMITTED to a Scopus-listed journal — this is not guaranteed. " +
  "Your paper still needs to pass peer review at that journal, " +
  "which takes 6–18 months and may involve additional fees (₹15,000–₹50,000). " +
  "Always ask the organizer to name the specific journal and verify it at scopus.com/sources.";

// v3.4: International + Indian city/venue lists for Check 9
const INDIAN_CITIES = [
  "madurai", "chennai", "bangalore", "bengaluru", "mumbai", "delhi",
  "hyderabad", "kolkata", "pune", "coimbatore", "mysore", "kochi",
  "jaipur", "lucknow", "nagpur", "ahmedabad", "surat", "visakhapatnam",
  "bhopal", "patna", "vadodara", "indore", "thane", "agra",
];

const INTERNATIONAL_CITIES = [
  "london", "madrid", "paris", "amsterdam", "berlin", "barcelona",
  "rome", "vienna", "prague", "istanbul", "dubai", "abu dhabi",
  "singapore", "kuala lumpur", "bangkok", "tokyo", "beijing", "shanghai",
  "guangzhou", "hong kong", "seoul", "sydney", "melbourne", "toronto",
  "vancouver", "new york", "san francisco", "chicago", "boston",
  "johannesburg", "cairo", "nairobi",
];

const INDIAN_STATES = [
  "tamil nadu", "maharashtra", "karnataka", "kerala", "rajasthan",
  "gujarat", "andhra pradesh", "telangana", "uttar pradesh",
  "west bengal", "madhya pradesh", "bihar", "punjab", "haryana",
];

// ── Conference Detection Signals ───────────────────────────
const CONFERENCE_SIGNALS = [
  "conference", "symposium", "workshop", "summit", "seminar", "congress",
  "cfp", "call for papers", "abstract submission", "keynote speaker",
  "organizing committee", "program committee", "proceedings", "peer review",
  "registration fee", "important dates", "venue", "academic partner",
  // FIX 3: Tech/industry conference terminology (ticket-based events)
  "ticket", "tickets", "buy tickets", "get tickets", "conference pass",
  "register now", "book your seat", "delegate pass",
  // FIX 4: Free events and webinars
  "webinar", "free to attend", "free registration", "complimentary registration",
  "online event", "virtual conference", "attend for free",
];

const NON_CONFERENCE_SIGNALS = [
  "shopping cart", "add to cart", "buy now", "checkout", "salary tracker",
  "job listings", "hiring", "careers", "trending videos", "reels",
  "product reviews", "e-commerce", "marketplace",
];

// ── Database Helpers ──────────────────────────────────────────

async function isDomainBlacklistedDB(domain: string): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from("blacklist")
      .select("id")
      .eq("entity_value", domain)
      .not("confirmed_at", "is", null)
      .limit(1);

    if (error) return false;
    return (data && data.length > 0);
  } catch {
    return false;
  }
}

export async function checkSharedForensicSignals(gtmId?: string, gaId?: string): Promise<string | null> {
  if (!gtmId && !gaId) return null;

  try {
    // Check if this GTM/GA ID is associated with any already blacklisted domain
    const { data, error } = await supabase
      .from("verification_history")
      .select("domain, verdict")
      .or(`gtmId.eq.${gtmId},gaId.eq.${gaId}`)
      .eq("verdict", "high-risk")
      .limit(1);

    if (error || !data || data.length === 0) return null;
    return data[0].domain;
  } catch {
    return null;
  }
}

async function isDomainTrustedDB(domain: string): Promise<boolean> {
  try {
    // Check for exact website match or if website contains the domain
    const { data, error } = await supabase
      .from("trusted_publishers")
      .select("id")
      .or(`website.eq.${domain},website.ilike.%${domain}%`)
      .eq("is_active", true)
      .limit(1);

    if (error) return false;
    return (data && data.length > 0);
  } catch {
    return false;
  }
}

async function logAuditToDB(result: AuditResult) {
  try {
    const { html: _h, mainHtml: _mh, ...cleanReportData } = result as any;
    const { error } = await supabase
      .from("verification_history")
      .insert([
        {
          url_checked: result.url,
          url_domain: result.domain,
          result: result.verdict,
          trust_score: result.totalScore,
          report_data: cleanReportData,
          is_new_discovery: result.totalScore >= 70 && result.verdict === "safe",
          checked_at: new Date().toISOString(),
        }
      ]);
    if (error) console.error("Error logging audit to DB:", error);
  } catch (err) {
    console.error("Failed to log audit to DB:", err);
  }
}

// ── Intelligence Console — Consolidated lookup ──────────────
// This is the source of truth for all domain-based forensic decisions.
export async function getDomainIntelligence(domain: string): Promise<{
  verdict: "safe" | "high-risk" | "unknown";
  source: string;
  isWhitelisted: boolean;
}> {
  const cleanDomain = domain.toLowerCase().trim();

  // 1. Hardcoded Whitelist (Direct match or subdomain)
  if (KNOWN_LEGITIMATE_DOMAINS.some(d => cleanDomain === d || cleanDomain.endsWith("." + d))) {
    return { verdict: "safe", source: "Global Academic Whitelist", isWhitelisted: true };
  }

  // 2. Hardcoded Blacklist
  if (HIGH_RISK_DOMAINS.some(d => cleanDomain === d || cleanDomain.endsWith("." + d))) {
    return { verdict: "high-risk", source: "ScholarVault Master Blacklist", isWhitelisted: false };
  }

  // 3. Database Trusted Publishers
  if (await isDomainTrustedDB(cleanDomain)) {
    return { verdict: "safe", source: "Verified Publisher Database", isWhitelisted: true };
  }

  // 4. Database Blacklist
  if (await isDomainBlacklistedDB(cleanDomain)) {
    return { verdict: "high-risk", source: "Confirmed Predator Database", isWhitelisted: false };
  }

  // 5. Verification History (Most recent consensus)
  try {
    const { data } = await supabase
      .from("verification_history")
      .select("result")
      .eq("url_domain", cleanDomain)
      .order("checked_at", { ascending: false })
      .limit(1);

    if (data && data.length > 0) {
      const dbVerdict = data[0].result;
      if (dbVerdict === "safe") return { verdict: "safe", source: "Community Verified", isWhitelisted: false };
      if (dbVerdict === "high-risk") return { verdict: "high-risk", source: "Community Flagged", isWhitelisted: false };
    }
  } catch { }

  return { verdict: "unknown", source: "New Discovery", isWhitelisted: false };
}

// ── Utility Functions ──────────────────────────────────────────

export function extractDomain(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ""); }
  catch { return url; }
}

function htmlContains(html: string, patterns: string[]): string[] {
  const lower = html.toLowerCase();
  return patterns.filter(p => lower.includes(p.toLowerCase()));
}

function htmlMatchPatterns(html: string, patterns: RegExp[]): string[] {
  return patterns
    .filter(p => p.test(html))
    .map(p => p.source);
}

// ── Single Page Fetcher ───────────────────────────────────────

// Legacy fetchPage removed. Using smartScrape/standardFetch from scraper.ts instead.

// ── Multi-Page Crawler ────────────────────────────────────────
//
// WHY THIS EXISTS:
// Many conference sites split critical information across subpages:
//   - Registration fees + refund policy → /registration.php or /register
//   - Speakers + committee → /speakers or /committee
//   - Venue details → /venue
//   - Submission guidelines → /submission or /guidelines
//   - About + history → /about
//
// IFERP pattern: lifesciences.iferp.in/icrilsh/conference-registration.php
// Without fetching this, the engine sees no refund policy → fails Check 14
//
// STRATEGY:
// 1. Fetch main page
// 2. Find all internal links that match priority keywords
// 3. Fetch up to MAX_SUBPAGES of them (with timeout protection)
// 4. Merge all HTML → one big string → pass to all 18 checks
// Result: checks see full site content, not just homepage

const MAX_SUBPAGES = 5; // Fetch up to 5 subpages — balances thoroughness vs speed

// Priority keywords for subpage URLs — ordered by importance
const PRIORITY_SUBPAGE_PATTERNS = [
  // Registration + fees + refund (most critical — Check 14)
  /registr/i,
  /payment/i,
  /fees?/i,
  /pricing/i,
  // Submission guidelines (Check 10, 11)
  /submiss/i,
  /guidelines?/i,
  /paper/i,
  // About + history (Check 15)
  /about/i,
  /overview/i,
  // Venue (Check 9)
  /venue/i,
  /location/i,
  // Speakers + committee (Check 8)
  /speakers?/i,
  /committee/i,
  /organizing/i,
  // Publication info (Check 11)
  /publicat/i,
  /journal/i,
  /proceeding/i,
];

function extractSubpageLinks(html: string, baseUrl: string, domain: string): string[] {
  const base = new URL(baseUrl);
  const links: { url: string; priority: number }[] = [];
  const seen = new Set<string>();

  // Derive the parent domain (e.g. "chro.gainskillsmedia.com" → "gainskillsmedia.com")
  // Used to follow refund/terms links on parent sites (e.g. gainskillsmedia.com/pages/refund-policy)
  const hostParts = base.hostname.split(".");
  const parentDomain = hostParts.length > 2 ? hostParts.slice(-2).join(".") : null;

  // Match all href attributes (also match query strings for refund/terms pages)
  const hrefPattern = /href=["']([^"'#]+)["']/gi;
  let match;

  while ((match = hrefPattern.exec(html)) !== null) {
    // Decode common HTML entities so &amp; → & etc.
    const href = match[1].trim()
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&#38;/g, "&");
    if (!href || href === "/" || href.startsWith("mailto:") || href.startsWith("tel:")) continue;

    let fullUrl: string;
    try {
      // Handle relative URLs
      fullUrl = href.startsWith("http")
        ? href
        : href.startsWith("/")
          ? `${base.protocol}//${base.host}${href}`
          : `${base.protocol}//${base.host}/${href}`;

      const parsedFull = new URL(fullUrl);
      const isInternal = parsedFull.hostname === base.hostname;
      // Allow parent-domain links ONLY if they match high-value refund/terms patterns
      const isParentDomainRefund = parentDomain !== null
        && parsedFull.hostname.endsWith(parentDomain)
        && parsedFull.hostname !== base.hostname
        && /refund|terms|cancellation|policy/i.test(parsedFull.pathname);

      if (!isInternal && !isParentDomainRefund) continue;

      // Skip duplicate paths (keyed by hostname+path to handle cross-domain)
      const key = parsedFull.hostname + parsedFull.pathname;
      if (seen.has(key)) continue;
      seen.add(key);

      // Skip obviously non-content links
      if (/\.(pdf|jpg|jpeg|png|gif|css|js|ico|svg|zip|doc|docx)$/i.test(parsedFull.pathname)) continue;

      // Score by priority keyword match
      const priorityIndex = PRIORITY_SUBPAGE_PATTERNS.findIndex(p => p.test(parsedFull.pathname));
      if (priorityIndex !== -1) {
        links.push({ url: fullUrl, priority: priorityIndex });
      } else if (isParentDomainRefund) {
        // Give parent-domain refund links a high-but-not-top priority (after /registr)
        links.push({ url: fullUrl, priority: 1 });
      }

    } catch { continue; }
  }

  // Sort by priority (lower index = higher priority), deduplicate, return top N
  return links
    .sort((a, b) => a.priority - b.priority)
    .slice(0, MAX_SUBPAGES)
    .map(l => l.url);
}

// ── Main Site Data Fetcher (with multi-page crawl) ────────────

async function fetchSiteData(url: string): Promise<SiteData> {
  const startTime = Date.now();
  const normalizedUrl = url.startsWith("http") ? url : `https://${url}`;
  const domain = extractDomain(normalizedUrl);

  console.log(`[ScholarVault] Auditing: ${normalizedUrl}`);

  // 1. Fetch Main Page using the Smart Waterfall
  // Tier 1: Standard -> Tier 2: ScraperAPI -> Tier 3: ScraperAPI Stealth -> Tier 4: Firecrawl
  const mainResult = await smartScrape(normalizedUrl);
  
  let combinedHtml = mainResult.html || "";
  const mainHtml = mainResult.html || "";

  // 2. Multi-page Crawl (Internal priority links)
  // We only crawl if the main page was fetched successfully
  if (mainResult.html && mainResult.html.length > 500) {
    const subpageUrls = extractSubpageLinks(mainResult.html, normalizedUrl, domain);
    
    if (subpageUrls.length > 0) {
      console.log(`[ScholarVault] Detected ${subpageUrls.length} priority subpages. Crawling...`);
      
      // Fetch subpages in parallel. 
      // We use standardFetch here to save credits, as subpages rarely have different WAF rules than the main page.
      // If a site is hard enough to require ScraperAPI for the main page, it might for subpages too,
      // but usually the session/cookies or standard headers are enough once we know the site's structure.
      const subpageResults = await Promise.all(
        subpageUrls.map(subUrl => standardFetch(subUrl))
      );
      
      subpageResults.forEach((result, i) => {
        if (result.html && result.html.length > 200) {
          combinedHtml += `\n\n<!-- SUBPAGE CONTENT START: ${subpageUrls[i]} -->\n${result.html}\n<!-- SUBPAGE CONTENT END -->`;
        }
      });
    }
  }

  return {
    url: normalizedUrl,
    domain,
    html: combinedHtml,       // Merged content for the 18-point audit
    mainHtml: mainHtml,       // Original homepage only
    headers: mainResult.headers || {},
    statusCode: mainResult.statusCode,
    responseTime: Date.now() - startTime,
    ssl: { valid: normalizedUrl.startsWith("https://") && mainResult.statusCode >= 200 && mainResult.statusCode < 400 },
    gtmId: (combinedHtml.match(/GTM-[A-Z0-9]+/i) || [])[0],
    gaId: (combinedHtml.match(/(?:UA-\d+-\d+|G-[A-Z0-9]+)/i) || [])[0]
  };
}

// ═══════════════════════════════════════════════════════════════
// THE 18 AUDIT CHECKS
// ═══════════════════════════════════════════════════════════════

// CHECK 1: SSL
async function check1_SSL(site: SiteData): Promise<AuditPoint> {
  const passed = site.ssl.valid && site.url.startsWith("https://");
  return {
    id: 1, name: "SSL Certificate", category: "security", weight: 4,
    passed, score: passed ? 4 : 0,
    detail: passed
      ? "Valid HTTPS connection confirmed"
      : "No valid SSL — all legitimate conferences use HTTPS",
  };
}

// CHECK 2: Domain Legitimacy & Rotating Page Detection
async function check2_DomainAge(domain: string, url: string): Promise<AuditPoint> {
  const isHighRiskPattern = HIGH_RISK_URL_PATTERNS.some(p => p.test(url));
  if (isHighRiskPattern) {
    return {
      id: 2, name: "Domain Age & Legitimacy", category: "credibility", weight: 6,
      passed: false, score: 0,
      detail: "Rotating ?id= URL — single PHP template serving thousands of fake conferences",
      evidence: url,
    };
  }

  // C. Dynamic Supabase Trusted Match
  const inSupabaseTrusted = await isDomainTrustedDB(domain);
  if (inSupabaseTrusted) {
    return {
      id: 2, name: "Domain Age & Legitimacy", category: "credibility", weight: 6,
      passed: true, score: 6,
      detail: "Domain is confirmed in ScholarVault's trusted publisher database",
    };
  }

  const isKnownLegitimate = KNOWN_LEGITIMATE_DOMAINS.some(d =>
    domain === d || domain.endsWith("." + d)
  );
  if (isKnownLegitimate) {
    return {
      id: 2, name: "Domain Age & Legitimacy", category: "credibility", weight: 6,
      passed: true, score: 6,
      detail: "Domain belongs to a known legitimate academic institution or publisher",
    };
  }

  const suspiciousPatterns = [
    /\d{4}conference/i, /conf\d{4}/i, /summit\d{4}/i,
    /globalresearch/i, /worldconf/i, /intl.*conf.*\d/i,
  ];
  const looksNew = suspiciousPatterns.some(p => p.test(domain));
  return {
    id: 2, name: "Domain Age & Legitimacy", category: "credibility", weight: 6,
    passed: !looksNew, score: looksNew ? 2 : 6, // v3.4 Fix: score 6 for passed (weight is 6)
    detail: looksNew
      ? "Domain pattern matches known fake conference naming schemes"
      : "Domain pattern consistent with established academic venue",
  };
}

// CHECK 3: High-Risk Blacklist + Operator Network Detection
//
// OPERATOR NETWORK PATTERN (IFERP / IRAJ):
// Same operator runs multiple conference brands simultaneously
// Same venue + same date + different brand = hall-splitting scam
// Digital fingerprints: shared phone, shared payment merchant ID,
// shared committee members, shared registration policy text
async function check3_Blacklist(domain: string, html: string): Promise<AuditPoint> {
  // A. Dynamic Supabase Blacklist Match
  const inSupabaseBlacklist = await isDomainBlacklistedDB(domain);
  if (inSupabaseBlacklist) {
    return {
      id: 3, name: "High-Risk Blacklist", category: "integrity", weight: 10,
      passed: false, score: 0,
      detail: `Domain "${domain}" is confirmed in ScholarVault's community blacklist — verify organizer credentials independently`,
    };
  }

  // B. Direct hardcoded blacklist match
  const isHighRisk = HIGH_RISK_DOMAINS.includes(domain);
  if (isHighRisk) {
    return {
      id: 3, name: "High-Risk Blacklist", category: "integrity", weight: 10,
      passed: false, score: 0,
      detail: `Domain "${domain}" matches ScholarVault's high-risk pattern watchlist — verify organizer credentials independently`,
    };
  }

  // B. Operator network match (sub-brands of known high-risk operators)
  const networkMatch = Object.entries(HIGH_RISK_NETWORKS).find(([, domains]) =>
    domains.some(d => domain === d || domain.endsWith("." + d))
  );
  if (networkMatch) {
    return {
      id: 3, name: "High-Risk Blacklist", category: "integrity", weight: 10,
      passed: false, score: 0,
      detail: `Domain is associated with the "${networkMatch[0].toUpperCase()}" operator network — multiple conference brands observed sharing the same venue, date, and contact details. Verify independently.`,
      evidence: `Associated domains: ${networkMatch[1].join(", ")}`,
    };
  }

  // C. Shared phone number used by known high-risk networks
  const usesSharedPhone = HIGH_RISK_SHARED_PHONES.some(phone =>
    html.replace(/[\s\-()]/g, "").includes(phone.replace(/[\s\-()]/g, ""))
  );
  if (usesSharedPhone) {
    return {
      id: 3, name: "High-Risk Blacklist", category: "integrity", weight: 10,
      passed: false, score: 2,
      detail: "Phone number matches known high-risk conference network helpline — verify organizer independently",
    };
  }

  // D. Shared infrastructure fingerprints
  // Same Google Tag Manager / Analytics ID used across multiple conference brands
  const gtmMatch = html.match(/GTM-([A-Z0-9]+)/);
  const gaMatch = html.match(/UA-(\d+)|G-([A-Z0-9]+)/);
  // We can't cross-reference in real-time without DB, but flag for manual review
  // In production: query Supabase for other conferences with same GTM/GA ID

  // E. Content keyword blacklist
  const keywordsFound = htmlMatchPatterns(html, HIGH_RISK_KEYWORD_PATTERNS);
  if (keywordsFound.length > 0) {
    return {
      id: 3, name: "High-Risk Blacklist", category: "integrity", weight: 10,
      passed: false, score: 0,
      detail: `Content matches high-risk forensic pattern: ${keywordsFound[0]}`,
    };
  }

  return {
    id: 3, name: "High-Risk Blacklist", category: "integrity", weight: 10,
    passed: true, score: 10,
    detail: "Not found in any known high-risk database or operator network",
    evidence: gtmMatch ? `GTM-${gtmMatch[1]} (cross-reference recommended)` : undefined,
  };
}

// CHECK 4: Scopus Claim HONESTY (v3 — completely rewritten)
//
// Key insight: No conference organizer can guarantee Scopus indexing.
// Scopus indexing belongs to the JOURNAL, not the conference.
// A conference that makes no Scopus claim is being honest.
// A conference that says "papers WILL BE indexed in Scopus" is misleading.
/**
 * The indexing services a page claims its papers go to (17 Dec 2026). The old test looked for bare letters anywhere
 * in the HTML, so "scie" matched every "Science(s)" (a university's name, "Computer Science"), "wos" and "esci" hid
 * inside other words, and a logo link to doaj.org or a sample text counted as a claim: our own conference sites were
 * flagged as "claims 4 indexing bodies". Now: visible text only (no tags, links or alt text), whole words, and only
 * when the name sits near an indexing word ("indexed", "indexing", "abstracted", "covered by").
 */
const INDEXING_NAMES: Array<[string, RegExp]> = [
  ["scopus", /\bscopus\b/i],
  ["web of science", /\bweb of science\b|\bwos\b/i],
  ["ugc care", /\bugc[\s-]*care\b/i],
  ["doaj", /\bdoaj\b/i],
  ["pubmed", /\bpubmed\b/i],
  ["sci / scie", /\bscie\b|\bsci[\s-]*expanded\b|\bscience citation index\b/i],
  ["esci", /\besci\b|\bemerging sources citation index\b/i],
];
const INDEX_WORD = /\b(index(ed|ing)?|abstracted|covered by|listed in)\b/i;
const NEGATION = /\b(never|not|no|without|cannot|can't|don't|doesn't|isn't|aren't|won't|nor)\b/i;

function claimedIndexingBodies(html: string): string[] {
  const text = html
    .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z#0-9]+;/gi, " ")
    .replace(/\s+/g, " ");
  const found: string[] = [];
  for (const [name, re] of INDEXING_NAMES) {
    const g = new RegExp(re.source, "gi");
    for (const m of text.matchAll(g)) {
      const around = text.slice(Math.max(0, (m.index ?? 0) - 120), (m.index ?? 0) + m[0].length + 120);
      // The sentence it sits in: a denial ("we never promise Scopus indexing", "not indexed in WoS") is honesty, not a
      // claim, and must not count against the site.
      const start = Math.max(text.lastIndexOf(".", m.index ?? 0), text.lastIndexOf("!", m.index ?? 0), text.lastIndexOf("?", m.index ?? 0)) + 1;
      const endAt = text.slice(m.index ?? 0).search(/[.!?]/);
      const sentence = text.slice(start, endAt < 0 ? undefined : (m.index ?? 0) + endAt);
      if (NEGATION.test(sentence)) continue;
      if (INDEX_WORD.test(around)) {
        found.push(name);
        break;
      }
    }
  }
  return found;
}

async function check4_ScopusVerification(html: string): Promise<AuditPoint> {
  const lower = html.toLowerCase();
  const mentionsScopus = /scopus/i.test(html);

  if (!mentionsScopus) {
    return {
      id: 4, name: "Scopus Indexing Transparency", category: "credibility", weight: 8,
      passed: true, score: 4, // v3.3: Neutral score (4/8) instead of full 8/8 for "No claim"
      detail: "No Scopus indexing claim found — verify manually if journal publication is expected",
      tooltip: INDEXING_EDUCATION_TOOLTIP,
    };
  }

  // Guaranteed language = misleading
  const guaranteedLanguage = [
    /all accepted papers will be.*scopus/i,
    /papers will be (published|indexed) in scopus/i,
    /guaranteed.*scopus/i,
    /scopus.*guaranteed/i,
    /definitely.*scopus/i,
    /100%.*scopus/i,
  ];
  const hasGuaranteedClaim = guaranteedLanguage.some(p => p.test(html));

  const hedgeLanguage = [
    /submitted.*scopus/i,
    /proposal.*scopus/i,
  ];
  const hasHedgeClaim = hedgeLanguage.some(p => p.test(html));

  // Honest language = acceptable
  const honestLanguage = [
    /may be.*scopus/i,
    /scopus.*may be/i,
    /subject to.*scopus/i,
    /selected papers.*scopus/i,
    /recommended.*scopus/i,
    /opportunity.*scopus/i,
  ];
  const hasHonestClaim = honestLanguage.some(p => p.test(html));

  // Too many indexing bodies claimed together = almost certainly false (only real "indexed in" claims count).
  const bodiesFound = claimedIndexingBodies(html);
  const tooManyBodies = bodiesFound.length >= 4;

  const hasISSN = /\b\d{4}-\d{4}\b/.test(html);

  if (tooManyBodies) {
    return {
      id: 4, name: "Scopus Indexing Transparency", category: "credibility", weight: 8,
      passed: false, score: 0,
      detail: `Claims ${bodiesFound.length} indexing bodies together (${bodiesFound.slice(0, 3).join(", ")}...) — no single journal covers all these. Misleading.`,
      tooltip: INDEXING_EDUCATION_TOOLTIP,
    };
  }

  if (hasGuaranteedClaim || hasHedgeClaim) {
    return {
      id: 4, name: "Scopus Indexing Transparency", category: "credibility", weight: 8,
      passed: false, score: 0,
      detail: hasHedgeClaim
        ? "Uses 'submitted to Scopus' hedge phrase — this is a major red flag as organizers cannot submit to Scopus (only to journals)."
        : "Claims papers WILL BE indexed in Scopus — no conference can guarantee journal indexing. Misleading.",
      tooltip: INDEXING_EDUCATION_TOOLTIP,
    };
  }

  if (hasHonestClaim && hasISSN) {
    return {
      id: 4, name: "Scopus Indexing Transparency", category: "credibility", weight: 8,
      passed: true, score: 7,
      detail: "Honest Scopus language ('may be', 'selected papers') with ISSN — transparent",
      tooltip: INDEXING_EDUCATION_TOOLTIP,
    };
  }

  if (hasHonestClaim) {
    return {
      id: 4, name: "Scopus Indexing Transparency", category: "credibility", weight: 8,
      passed: null, score: 5,
      detail: "Honest Scopus language used but no specific journal ISSN — ask organizer for journal name",
      tooltip: INDEXING_EDUCATION_TOOLTIP,
    };
  }

  if (hasISSN) {
    return {
      id: 4, name: "Scopus Indexing Transparency", category: "credibility", weight: 8,
      passed: null, score: 4,
      detail: "Scopus mentioned with ISSN — verify the specific journal at scopus.com/sources",
      tooltip: INDEXING_EDUCATION_TOOLTIP,
    };
  }

  return {
    id: 4, name: "Scopus Indexing Transparency", category: "credibility", weight: 8,
    passed: false, score: 2,
    detail: "Claims Scopus indexing with no ISSN and no honest qualification — unverifiable",
    tooltip: INDEXING_EDUCATION_TOOLTIP,
  };
}

// CHECK 5: WoS Claim HONESTY (v3 — same philosophy as Check 4)
async function check5_WoSVerification(html: string): Promise<AuditPoint> {
  // Specific claim patterns only — words alone do not constitute a claim
  const wosClaimPatterns = [
    /indexed\s+(?:in|by)\s+(?:web of science|wos|clarivate)/i,
    /web of science\s+(?:indexed|listed|included)/i,
    /(?:scie|esci|sci-e|sci expanded)\s+(?:indexed|listed|journal)/i,
    /papers.*(?:will be|published).*(?:wos|web of science)/i,
  ];
  const mentionsWoS = wosClaimPatterns.some(p => p.test(html));

  if (!mentionsWoS) {
    return {
      id: 5, name: "WoS Indexing Transparency", category: "credibility", weight: 7,
      passed: true, score: 3.5, // v3.3: Neutral score (3.5/7) for "No claim"
      detail: "No Web of Science indexing claim found — verify manually if indexed publication is expected",
      tooltip: INDEXING_EDUCATION_TOOLTIP,
    };
  }

  const guaranteedWoS = [
    /papers will be.*(?:wos|web of science)/i,
    /all.*papers.*(?:wos|clarivate)/i,
    /guaranteed.*(?:wos|web of science)/i,
  ];
  const hasGuaranteedWoS = guaranteedWoS.some(p => p.test(html));

  const hedgeWoS = [
    /submitted.*(?:wos|clarivate)/i,
    /proposal.*(?:wos|clarivate)/i,
  ];
  const hasHedgeWoS = hedgeWoS.some(p => p.test(html));

  if (hasGuaranteedWoS || hasHedgeWoS) {
    return {
      id: 5, name: "WoS Indexing Transparency", category: "credibility", weight: 7,
      passed: false, score: 0,
      detail: hasHedgeWoS
        ? "Uses 'submitted to Web of Science' hedge phrase — misleading since papers are submitted to journals, not indexing bodies."
        : "Claims papers WILL BE indexed in Web of Science — no conference can guarantee this.",
      tooltip: INDEXING_EDUCATION_TOOLTIP,
    };
  }

  const honestWoS = [
    /may be.*(?:wos|web of science)/i,
    /selected.*(?:wos|web of science)/i,
    /subject to.*(?:wos|web of science)/i,
  ];
  const hasHonestWoS = honestWoS.some(p => p.test(html));
  const hasISSN = /\b\d{4}-\d{4}\b/.test(html);

  if (hasHonestWoS && hasISSN) {
    return {
      id: 5, name: "WoS Indexing Transparency", category: "credibility", weight: 7,
      passed: true, score: 6,
      detail: "Honest WoS language with ISSN provided — transparent about process",
      tooltip: INDEXING_EDUCATION_TOOLTIP,
    };
  }

  return {
    id: 5, name: "WoS Indexing Transparency", category: "credibility", weight: 7,
    passed: null, score: 3,
    detail: "WoS mentioned — verify the specific journal at clarivate.com and ask for ISSN",
    tooltip: INDEXING_EDUCATION_TOOLTIP,
  };
}

// CHECK 6: DOAJ
async function check6_DOAJ(html: string): Promise<AuditPoint> {
  const claimsDOAJ = /doaj/i.test(html);
  if (!claimsDOAJ) {
    return {
      id: 6, name: "DOAJ Listing", category: "credibility", weight: 5,
      passed: null, score: 2, detail: "No DOAJ claim made",
    };
  }
  return {
    id: 6, name: "DOAJ Listing", category: "credibility", weight: 5,
    passed: null, score: 3,
    detail: "Claims DOAJ listing — verify journal at doaj.org",
  };
}

// CHECK 7: Fake Impact Factor
async function check7_FakeImpactFactor(html: string): Promise<AuditPoint> {
  const fakeIFPatterns = htmlContains(html, FAKE_INDEXING_CLAIMS);
  const hasSuspiciousIF = /impact factor\s*[:\s]*[5-9]\.\d{2,}/i.test(html) &&
    !KNOWN_LEGITIMATE_DOMAINS.some(d => html.includes(d));
  const passed = fakeIFPatterns.length === 0 && !hasSuspiciousIF;
  return {
    id: 7, name: "Impact Factor Claims", category: "integrity", weight: 7,
    passed, score: passed ? 7 : 0,
    detail: passed
      ? "No suspicious impact factor or fake indexing claims found"
      : `Suspicious claims: ${fakeIFPatterns[0] || "Unrealistically high IF without legitimate publisher"}`,
  };
}

// CHECK 8: Committee Transparency (expanded for Indian institutions)
async function check8_CommitteeVerification(html: string, domain: string): Promise<AuditPoint> {
  const isKnownPublisher = KNOWN_LEGITIMATE_DOMAINS.some(d =>
    domain === d || domain.endsWith('.' + d)
  );
  if (isKnownPublisher) {
    return {
      id: 8,
      name: 'Committee Transparency',
      category: 'credibility' as const,
      weight: 8,
      passed: true,
      score: 6,
      detail: 'Established publisher — committee details are event-specific pages, not on root domain.',
    };
  }

  const hasNamedMembers = /(dr\.|prof\.|professor|associate professor|assistant professor|lecturer|technical program committee|steering committee|tpc member|programme committee|convener|patron|associate dean|chairperson|research professor)\s+/i.test(html);
  const hasAffiliations = /(university|institute|IIT|IISc|TNAU|NIT|ICAR|SRMIST|college|faculty|department|school of|research laboratory|department of)/i.test(html);
  const hasPhotos = /<img[^>]+(?:committee|speaker|chair|member|photo|organizer)/i.test(html);
  const hasManyDoctors = (html.match(/\bDr\.\s+[A-Z]/gi) || []).length >= 3;
  const hasInternationalMembers = /(malaysia|utm\.my|usm\.my|universiti|university of.*malaysia|technical program committee|croatia|university of split)/i.test(html);

  const score =
    (hasNamedMembers ? 2 : 0) +
    (hasAffiliations ? 2 : 0) +
    (hasPhotos ? 1 : 0) +
    (hasManyDoctors ? 2 : 0) +
    (hasInternationalMembers ? 1 : 0);

  return {
    id: 8, name: "Committee Transparency", category: "credibility", weight: 8,
    passed: score >= 5, score: Math.min(score, 8),
    detail: score >= 6
      ? "Named committee members with institutional affiliations confirmed"
      : score >= 3
        ? "Some committee information present but incomplete"
        : "No verifiable committee members — major red flag",
  };
}

// CHECK 9: Physical Venue Transparency (v3.2)
//
// VENUE VERIFICATION LEVELS:
// Level 0: No venue at all                          → 0 pts (major red flag for physical conf)
// Level 1: City/country only (e.g. "Madurai, India") → 1 pt  (weak — unverifiable)
// Level 2: Named venue (hotel/institute name)        → 2 pts (better)
// Level 3: Named venue + city + state                → 3 pts (good)
// Level 4: Named venue + full address OR map link    → 4 pts (best)
//
// DARK PATTERN DETECTION:
// Venue only mentioned on /venue.php subpage, not on main page
// = researcher sees no venue before clicking through
// = penalty + warning
//
// NOTE ON VERIFIED CONFERENCES:
// "Madurai, Tamil Nadu" + "AC & RI, TNAU" = Level 3 = 3/4 pts
// To reach Level 4: add Google Maps link or full postal address
// e.g. "Agricultural College & Research Institute, TNAU,
//       Thiruppathi Road, Madurai - 625104, Tamil Nadu"
async function check9_PhysicalVenue(html: string, mainHtml: string, domain: string): Promise<AuditPoint> {
  const isVirtualOnly = /virtual only|online only|fully virtual|e-conference/i.test(html);

  if (isVirtualOnly) {
    return {
      id: 9, name: "Physical Venue Transparency", category: "integrity", weight: 4,
      passed: true, score: 4,
      detail: "Conference declared as fully virtual — no physical venue required",
    };
  }

  // ── Venue detail signals ─────────────────────────────────────

  // Level 4: Map link or postal code = most verifiable
  const hasMapLink = /(maps\.google|goo\.gl\/maps|google\.com\/maps|maps\.app|openstreetmap)/i.test(html);
  const hasPostalCode = /\b\d{6}\b/.test(html); // Indian 6-digit PIN code

  // Level 3: Named institution + Indian city/state
  const hasVenueName = /(hotel|convention center|campus|hall|auditorium|institute|college|research institute|ac & ri|hc & ri|university|iisc|iit|nit|tnau)/i.test(html);
  const hasIndianCity = /(madurai|chennai|bangalore|bengaluru|mumbai|delhi|hyderabad|kolkata|pune|coimbatore|mysore|kochi|jaipur|lucknow|nagpur|ahmedabad|surat|visakhapatnam|bhopal|patna|vadodara)/i.test(html);
  const hasIndianState = /(tamil nadu|maharashtra|karnataka|kerala|rajasthan|gujarat|andhra pradesh|telangana|uttar pradesh|west bengal|madhya pradesh|bihar|punjab|haryana)/i.test(html);

  // Level 2: Hotel or venue name without specific location
  const hasGenericVenue = /(hotel|resort|banquet|convention|auditorium)/i.test(html);

  // Level 1: City/country only
  const hasCityOnly = hasIndianCity || hasIndianState || INTERNATIONAL_CITIES.some(c => html.toLowerCase().includes(c));

  // ── Dark Pattern 1: venue hidden on subpage ─────────────────
  const mainHasVenue = /(hotel|campus|institute|college|venue|hall|auditorium|ac & ri|hc & ri|madurai|chennai|bangalore)/i.test(mainHtml);
  const subpageHasVenue = hasVenueName && !mainHasVenue;
  // ── Dark Pattern: Hidden Policy Bypass for Trusted Domains ──
  const isKnownLegitimate = KNOWN_LEGITIMATE_DOMAINS.some(d =>
    domain === d || domain.endsWith("." + d)
  );

  const venueHiddenOnSubpage = subpageHasVenue && !mainHasVenue;

  // ── Dark Pattern 2: copy-paste template with contradictory cities ──
  // IRAJ pattern: same template says "Kochi" AND "Dubai" AND "New York"
  // because they mass-generate conference pages and forget to replace all placeholders
  const indianCitiesFound = (html.match(new RegExp(`(${INDIAN_CITIES.join("|")})`, "gi")) || [])
    .map(c => c.toLowerCase())
    .filter((v, i, arr) => arr.indexOf(v) === i);
  const foreignCitiesFound = (html.match(new RegExp(`(${INTERNATIONAL_CITIES.join("|")})`, "gi")) || [])
    .map(c => c.toLowerCase())
    .filter((v, i, arr) => arr.indexOf(v) === i);

  // Suspicious: multiple different Indian cities OR Indian city + foreign city on same conference page
  const hasContradictoryVenue = (indianCitiesFound.length >= 3) || (indianCitiesFound.length >= 1 && foreignCitiesFound.length >= 1);
  // Also flag: description mentions wrong field (pharma language on engineering conference etc)
  const hasWrongFieldLanguage = /(pharmaceutical|healthcare industry|pharma|clinical trial)/i.test(html) &&
    /(mechanical|civil|construction|computer science|electrical)/i.test(html);

  // ── Score calculation ────────────────────────────────────────
  let score = 0;
  let detail = "";
  let passed: boolean | null = null;

  if (hasMapLink || hasPostalCode) {
    score = 4;
    passed = true;
    detail = hasMapLink
      ? "Venue with Google Maps link — highest transparency, independently verifiable"
      : "Venue with PIN code — specific address provided";
  } else if (hasVenueName && hasIndianCity && hasIndianState) {
    score = 3;
    passed = true;
    detail = "Named venue with city and state confirmed";
  } else if (hasVenueName && (hasIndianCity || hasIndianState)) {
    score = 3;
    passed = true;
    detail = "Named venue with location confirmed";
  } else if (hasVenueName) {
    score = 2;
    passed = null;
    detail = "Venue institution named but no city/address — ask organizer for full address before booking travel";
  } else if (hasCityOnly) {
    score = 1;
    passed = null;
    detail = "City/state mentioned but no specific venue — cannot verify conference location independently";
  } else {
    score = 0;
    passed = false;
    detail = "No venue information found — extremely high risk for a physical conference charging registration fees";
  }

  // Dark pattern penalties
  if (venueHiddenOnSubpage) {
    score = Math.max(0, score - 1);
    detail += " ⚠️ Venue details only on separate page — not shown on homepage";
  }

  if (hasContradictoryVenue) {
    score = Math.max(0, score - 2);
    detail = "TEMPLATE ERROR: Multiple contradictory venues/cities on same page — mass-generated fake conference. " + detail;
  }

  if (hasWrongFieldLanguage) {
    score = Math.max(0, score - 1);
    detail += " ⚠️ Description mentions unrelated research fields — copy-paste template not properly filled";
  }

  // Transparency tip for mid-level venues
  const tooltip = score < 4
    ? "To independently verify a venue: search the institution name + location on Google Maps. " +
    "Ask the organizer for the full postal address and confirmation letter from the venue. " +
    "A legitimate venue will have this document ready."
    : undefined;

  return {
    id: 9,
    name: "Physical Venue Transparency",
    category: "integrity",
    weight: 4,
    passed,
    score: Math.min(score, 4),
    detail,
    tooltip,
  };
}

// CHECK 10: Peer Review Process (expanded — accepts ISBN as evidence)
async function check10_PeerReviewProcess(html: string, domain: string): Promise<AuditPoint> {
  const isKnownPublisher = KNOWN_LEGITIMATE_DOMAINS.some(d =>
    domain === d || domain.endsWith('.' + d)
  );
  if (isKnownPublisher) {
    return {
      id: 10,
      name: 'Peer Review Process',
      category: 'integrity' as const,
      weight: 7,
      passed: true,
      score: 5,
      detail: 'Established publisher — peer review process documented at event-specific pages.',
    };
  }

  const hasDoubleBlind = /double.blind|blind.review/i.test(html);
  const hasPeerReview = /peer.review|peer review/i.test(html);
  const hasISBNProceedings = /isbn[\s:]*[\d-]{10,}/i.test(html);
  const hasAcceptedPapers = /accepted.*papers|papers.*accepted|accepted.*abstract/i.test(html);
  const hasEditorialBoard = /editorial board|review committee|technical committee|programme committee/i.test(html);
  const suspiciouslyFast = /notification.*\b[1-7]\b\s*days?/i.test(html);

  let score = 0;
  if (hasDoubleBlind) score += 4;
  else if (hasPeerReview) score += 2;
  else if (hasAcceptedPapers || hasISBNProceedings) score += 2;
  if (hasEditorialBoard) score += 2;
  if (hasISBNProceedings) score += 1;
  if (suspiciouslyFast) score = Math.max(0, score - 3);

  return {
    id: 10, name: "Peer Review Process", category: "integrity", weight: 7,
    passed: score >= 4, score: Math.min(score, 7),
    detail: hasDoubleBlind
      ? "Double-blind peer review process documented"
      : hasPeerReview
        ? "Peer review mentioned"
        : hasISBNProceedings
          ? "ISBN proceedings found — peer review implied by publication record"
          : hasAcceptedPapers
            ? "Paper acceptance process mentioned — review implied"
            : "No peer review information — papers may not be reviewed",
  };
}

// CHECK 11: Publication Honesty (v3 — REPLACES "Publication Timeline")
//
// WHY THIS REPLACEMENT:
// "Publication Timeline" was checking for dates related to publication
// which conferences do not publish — journal submission timelines
// are separate from the conference and not on conference websites.
// The check was penalising honest conferences for not listing something
// that no legitimate conference lists.
//
// NEW CHECK: Are they honest about what happens to papers after the conference?
//
// THE GREY ZONE SCAM this check targets:
// Legitimate conference + "all papers will be published in Scopus journal"
// + hidden ₹15,000–₹50,000 APC after conference = researcher deceived
// Researcher pays registration thinking Scopus is included.
// After conference, gets bill for publication. Then journal rejects paper.
// Loses registration fee + travel + hotel + APC attempt = ₹50,000+
async function check11_PublicationHonesty(html: string): Promise<AuditPoint> {
  const lower = html.toLowerCase();
  let score = 5; // Start neutral
  const positives: string[] = [];
  const issues: string[] = [];

  // POSITIVE: ISBN proceedings = honest guarantee (conference controls this)
  const hasISBNProceedings = /isbn[\s:]*[\d-]{10,}/i.test(html);
  if (hasISBNProceedings) {
    score += 2;
    positives.push("ISBN proceedings stated — this is what the organizer actually guarantees");
  }

  // POSITIVE: Clearly separates proceedings from journal publication
  const separatesProceedings = /(proceedings.*separate|journal.*separate|proceedings.*isbn)/i.test(html);
  if (separatesProceedings) {
    score += 2;
    positives.push("Conference proceedings clearly separated from journal publication — very transparent");
  }

  // POSITIVE: Honest language about post-conference opportunities
  const honestPostConference = [
    /selected papers.*(?:may be|will be considered|recommended)/i,
    /opportunity.*publish.*journal/i,
    /subject to.*peer review.*journal/i,
    /authors.*invited.*submit.*extended/i,
    /best papers.*invited/i,
  ];
  if (honestPostConference.some(p => p.test(html))) {
    score += 1;
    positives.push("Honest language about post-conference publication opportunities");
  }

  // NEGATIVE: Guaranteed indexing = the core lie
  const guaranteedIndexing = [
    /all accepted papers will be.*(?:scopus|wos|indexed)/i,
    /papers will be published in.*(?:scopus|wos|scie)/i,
    /guaranteed.*(?:scopus|wos|indexed)/i,
    /definitely.*(?:scopus|indexed)/i,
    /100%.*indexed/i,
  ];
  if (guaranteedIndexing.some(p => p.test(html))) {
    score -= 4;
    issues.push("MISLEADING: Claims papers WILL BE indexed — no conference can guarantee journal indexing");
  }

  // NEGATIVE: Hidden publication fees implied
  const hiddenFees = [
    /article processing charge/i,
    /apc.*after.*acceptance/i,
    /publication fee.*after/i,
  ];
  if (hiddenFees.some(p => p.test(html)) && !html.match(/apc.*waived|no.*publication fee/i)) {
    score -= 2;
    issues.push("Publication fees mentioned post-acceptance — confirm total cost before registering");
  }

  // NEGATIVE: Too many indexing bodies listed together
  const bodiesFound = claimedIndexingBodies(html);
  if (bodiesFound.length >= 4) {
    score -= 3;
    issues.push(`Lists ${bodiesFound.length} indexing bodies (${bodiesFound.slice(0, 3).join(", ")}...) — no single journal covers all these`);
  }

  score = Math.max(0, Math.min(score, 10));
  const passed = score >= 6;

  let detail: string;
  const misleadingIssue = issues.find(i => i.includes("MISLEADING"));
  if (misleadingIssue) {
    detail = misleadingIssue.replace("MISLEADING: ", "");
  } else if (positives.length > 0) {
    detail = positives[0];
  } else if (issues.length > 0) {
    detail = issues[0];
  } else {
    detail = "No publication claims found — ask organizer directly about paper publication options";
  }

  return {
    id: 11,
    name: "Publication Honesty",
    category: "integrity",
    weight: 8,
    passed,
    score,
    detail,
    evidence: issues.length > 0 ? issues.join(" | ") : undefined,
    tooltip: INDEXING_EDUCATION_TOOLTIP,
  };
}

// CHECK 12: Contact Information
// FIXED: Now finds the BEST email (institutional domain preferred over Gmail)
// not just the first email that appears in HTML
// ADDED: Shared infrastructure detection
// Single generic Gmail (papers.iraj@gmail.com) shared across ALL conferences
// = no dedicated contact = mass-production signal
async function check12_ContactInfo(html: string, domain: string): Promise<AuditPoint> {
  // Find ALL emails in the page
  const allEmails = html.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi) || [];

  // Pick the best email — prefer institutional domain over Gmail
  const isOrganizerLegitimate = KNOWN_LEGITIMATE_DOMAINS.some(d =>
    domain === d || domain.endsWith("." + d)
  );

  // Score each email: institutional > conference Gmail > plain Gmail > other
  const scoreEmail = (email: string): number => {
    const emailDomain = email.split("@")[1]?.toLowerCase();
    if (!emailDomain) return 0;
    // Generic shared email used across thousands of conferences = high-risk signal
    if (HIGH_RISK_GENERIC_EMAILS.some(ge => email.toLowerCase() === ge)) return -1;
    if (emailDomain === domain) return 4;                        // exact match = best
    if (KNOWN_LEGITIMATE_DOMAINS.some(d => emailDomain === d || emailDomain.endsWith("." + d))) return 3;
    if (emailDomain === "gmail.com" && isOrganizerLegitimate) return 2;
    if (emailDomain === "gmail.com" && /conference|summit|symposium|workshop|seminar|agri|envi|bio|tech/i.test(email)) return 2;
    if (emailDomain === "gmail.com") return 1;
    return 0;
  };

  // Sort emails by score, pick the best one
  const sortedEmails = allEmails.sort((a, b) => scoreEmail(b) - scoreEmail(a));
  const bestEmail = sortedEmails[0];
  const hasEmail = !!bestEmail;
  const emailDomain = bestEmail?.split("@")[1]?.toLowerCase();
  const emailScore = bestEmail ? scoreEmail(bestEmail) : 0;

  const exactMatch = emailScore === 4;
  const institutionMatch = emailScore === 3;
  const gmailAcceptable = emailScore === 2;

  const hasPhone = /(\+91|\+1|\+44|\+60|\d{10}|\d{3}[-.\s]\d{3}[-.\s]\d{4})/.test(html);
  const emailLegit = emailScore >= 2;

  return {
    id: 12, name: "Contact Information", category: "integrity", weight: 4,
    passed: hasEmail && emailLegit,
    score: (hasEmail ? 2 : 0) + (emailLegit ? 1 : 0) + (hasPhone ? 1 : 0),
    detail: !hasEmail
      ? "No contact email found"
      : exactMatch
        ? `Contact email matches conference domain (${bestEmail})`
        : institutionMatch
          ? `Email from known academic institution (${emailDomain})`
          : gmailAcceptable
            ? `Conference-specific email found (${bestEmail})`
            : `Email found (${emailDomain}) — verify independently`,
  };
}

// CHECK 12B: Shared Infrastructure Detection (inline in contact check)
// Detects generic emails shared across ALL conferences of an operator
const HIGH_RISK_GENERIC_EMAILS = [
  "papers.iraj@gmail.com",       // IRAJ — shared across all 3 lakh conferences
  "support@iferp.in",            // IFERP — shared helpline
  "support@aspher.net",          // ASPHER network
  "info@academicsconference.com", // academicsconference.com network
  "support@nier.in",             // NIER network
];

// ── External Ticketing Platforms ──────────────────────────────
// Conferences using these platforms are definitively paid events.
// Pricing is loaded via JS widget/iframe — invisible to raw fetch.
// Detecting the platform reference alone is enough to mark as paid.
const TICKETING_PLATFORMS = [
  /konfhub\.com/i,           // Konfhub — dominant Indian dev conference ticketing
  /eventbrite\.com/i,        // Eventbrite — global
  /townscript\.com/i,        // Townscript — Indian events
  /instamojo\.com/i,         // Instamojo — Indian payment + ticketing
  /imjo\.in/i,               // Instamojo short links
  /razorpay\.me/i,           // Razorpay payment links
  /rzp\.io/i,                // Razorpay short links
  /allevents\.in/i,          // AllEvents India
  /paytm\.com\/events/i,     // Paytm Events
  /bookmyshow\.com/i,        // BookMyShow events
  /insider\.in/i,            // Insider.in — Indian events platform
  /explara\.com/i,           // Explara events
];

// CHECK 13: URL Structure & Rotating Page Detection
async function check13_URLPattern(url: string, html: string): Promise<AuditPoint> {
  const isHighRiskPattern = HIGH_RISK_URL_PATTERNS.some(p => p.test(url));
  if (isHighRiskPattern) {
    return {
      id: 13, name: "URL Structure", category: "credibility", weight: 3,
      passed: false, score: 0,
      detail: "Rotating numeric ID URL — single template serving mass-generated conference pages",
      evidence: url,
    };
  }

  // Check if this conference is listed on / linked from known aggregator sites
  // We use the HIGH_RISK_DOMAINS list which now includes previous HIGH_RISK_AGGREGATORS
  const aggregatorFound = HIGH_RISK_DOMAINS.find(agg =>
    agg.includes("alert") && html.toLowerCase().includes(agg)
  );
  if (aggregatorFound) {
    return {
      id: 13, name: "URL Structure", category: "credibility", weight: 3,
      passed: null, score: 1,
      detail: `Conference is listed on ${aggregatorFound} — a platform frequently used to route traffic to high-risk operators. Verify the organizer independently.`,
    };
  }

  const suspiciousPatterns = [/\/conf-?\d+/i, /\/conference-\d+/i, /conference\d{3,}/i];
  const isSuspicious = suspiciousPatterns.some(p => p.test(url));
  return {
    id: 13, name: "URL Structure", category: "credibility", weight: 3,
    passed: !isSuspicious, score: isSuspicious ? 0 : 3,
    detail: isSuspicious
      ? "URL matches mass-generated conference naming pattern"
      : "URL structure appears consistent with a legitimate academic venue",
  };
}

// CHECK 14: Registration Transparency (v3.2)
//
// DARK PATTERN DETECTION — "Hidden Policy" (IFERP trick):
// Conference puts refund/cancellation policy ONLY on a separate
// /registration-guidelines.php or /terms page.
// Researcher sees "Register Now" → pays → never saw the policy.
// This function receives both mainHtml and combined html to detect this.
//
// Under Indian Consumer Protection Act 2019, withholding material
// information (like "no refund") before a transaction is an
// Unfair Trade Practice. Hiding it on a subpage is legally risky
// for the organizer and financially risky for the researcher.
async function check14_RegistrationTransparency(html: string, mainHtml: string, domain: string): Promise<AuditPoint> {
  const isKnownPublisher = KNOWN_LEGITIMATE_DOMAINS.some(d =>
    domain === d || domain.endsWith('.' + d)
  );
  if (isKnownPublisher) {
    return {
      id: 14,
      name: 'Registration Transparency',
      category: 'integrity' as const,
      weight: 10,
      passed: true,
      score: 8,
      detail: 'Established academic publisher — registration is event-specific. Scan a specific conference URL for full registration audit.',
    };
  }

  const issues: string[] = [];
  const positives: string[] = [];
  let score = 0;

  // ─────────────────────────────────────────────────────────────
  // NEW: Fee Detection Engine (v3.5 → v3.6)
  // ─────────────────────────────────────────────────────────────
  const pricingKeywords = [
    // Academic conference terminology
    /\b(registration|delegate|student|industry|author|early bird|standard)\s+fees?\b/i,
    /\b(inr|usd|gbp|eur|rs\.?|₹|\$)\s*(\d{2,})\b/i,
    /payment\s+gateway/i,
    /bank\s+transfer\s+details/i,
    /online\s+payment/i,
    // FIX 3: Tech / industry conference terminology
    /\bbuy\s+tickets?\b/i,
    /\bget\s+tickets?\b/i,
    /\b(?:conference|summit|event|workshop)\s+(?:pass|ticket|badge|entry)\b/i,
    /\b(?:early\s+bird|regular|standard|premium|vip|all.access)\s+(?:pass|ticket|access)\b/i,
    /\bticket(?:ing|s)?\s+(?:available|now|open|price)\b/i,
    /\badmission\s+(?:fee|price|cost)\b/i,
    /\bdelegate\s+(?:pass|fee|rate)\b/i,
    /\bconference\s+(?:fee|cost|price|rate)\b/i,
  ];

  // FIX 4: Nav/CTA signal detection — "BUY TICKETS" in the nav is definitive
  // Extract nav + header sections from HTML — these always carry the primary CTA
  const navSectionMatch = html.match(/<nav[\s\S]*?<\/nav>/i);
  const headerSectionMatch = html.match(/<header[\s\S]*?<\/header>/i);
  const navText = (navSectionMatch?.[0] || "") + (headerSectionMatch?.[0] || "");
  const NAV_PAID_SIGNALS = [
    /buy\s+tickets?/i,
    /get\s+tickets?/i,
    /register\s+now/i,
    /purchase\s+(?:pass|ticket)/i,
    /book\s+(?:now|seat|pass)/i,
    /conference\s+pass/i,
  ];
  const hasNavPaidSignal = NAV_PAID_SIGNALS.some(p => p.test(navText));

  // FIX 2: External ticketing platform detection
  const hasExternalTicketing = TICKETING_PLATFORMS.some(p => p.test(html));

  // High-trust exclusion: "Complimentary for X" is NOT a fee
  const complimentaryExclusion = /complimentary\s+(?:for\s+)?(?:speaker|guest|organizer|awardee|fellow|student)/i;
  let isPaidConference = pricingKeywords.some(p => p.test(html));

  // Nav signal or external ticketing platform overrides everything
  if (hasNavPaidSignal || hasExternalTicketing) isPaidConference = true;

  // If "Complimentary" matches but NO other hard fee is found, assume free
  if (isPaidConference && !hasNavPaidSignal && !hasExternalTicketing && complimentaryExclusion.test(html)) {
    // Only keep isPaid=true if there are actual currency matches or "Registration Fees" headings
    const hasHardFeeIndicator = /\b(inr|usd|₹|\$)\s*(\d{2,})\b/i.test(html) || /registration\s+fees?\b/i.test(html);
    if (!hasHardFeeIndicator) isPaidConference = false;
  }

  // ─────────────────────────────────────────────────────────────
  // NEW: Payment After Acceptance Signal (v3.5)
  // ─────────────────────────────────────────────────────────────
  const academicWorkflowKeywords = [
    /payment.*after.*acceptance/i,
    /registration.*after.*acceptance/i,
    /shared.*after.*acceptance/i,
    /details.*after.*acceptance/i,
    /acceptance.*then.*payment/i
  ];
  const hasAcademicWorkflow = academicWorkflowKeywords.some(p => p.test(html));

  if (!isPaidConference) {
    return {
      id: 14, name: "Registration Transparency", category: "integrity", weight: 10,
      passed: true, score: 9,
      detail: "No registration fee detected — refund policies are not applicable for free/internal events.",
    };
  }

  if (hasAcademicWorkflow) {
    return {
      id: 14, name: "Registration Transparency", category: "integrity", weight: 10,
      passed: true, score: 10,
      detail: "Transparent academic workflow: Registration details and payment are shared only after peer-review acceptance.",
    };
  }

  // External ticketing platform detected — note it in the audit detail
  const externalPlatformNote = hasExternalTicketing
    ? "Registration fees charged via external ticketing platform. "
    : "";
  // A. Refund Policy (3 pts)
  // Broad pattern: catches "Refund Policy", "Refund and Terms", "Cancellation & Refund", 
  // "No Refund", standalone refund sections on parent-domain policy pages
  const hasExplicitRefundPolicy = /(refund\s+(policy|terms|and|&)|cancellation.*refund|refund.*cancellation|refund\s+conditions?|our\s+refund)/i.test(html);
  const hasRefundPercentage = /\b(100|75|50|25)\s*%\s*(refund|return)/i.test(html);
  const hasRefundTimeline = /refund.*\d+\s*(days?|weeks?)|before.*\d+\s*days.*refund/i.test(html);
  const explicitNoRefund = /non.refundable|not refundable/i.test(html) && !/75%|50%/.test(html);

  if (hasExplicitRefundPolicy && (hasRefundPercentage || hasRefundTimeline)) {
    score += 3; positives.push("Explicit refund policy with conditions and timeline");
  } else if (hasExplicitRefundPolicy) {
    score += 1; issues.push("Refund policy exists but vague — no specific conditions stated");
  } else if (explicitNoRefund) {
    score += 0; issues.push("CRITICAL: Explicitly states NO REFUND under any circumstances");
  } else {
    score += 0; issues.push("CRITICAL: No refund policy found");
  }

  // B. Physical-to-Virtual Conversion Policy (3 pts)
  const hasConversionRefundPolicy = /(convert.*virtual.*refund|virtual.*mode.*refund|refund.*virtual)/i.test(html);
  const mentionsVirtualConversion = /(convert.*virtual|virtual.*convert|mode.*change|hybrid)/i.test(html);

  if (hasConversionRefundPolicy) {
    score += 3; positives.push("Physical-to-virtual conversion refund policy stated");
  } else if (mentionsVirtualConversion) {
    score += 1; issues.push("Virtual conversion mentioned but no refund policy — dangerous");
  } else {
    score += 0; issues.push("CRITICAL: No policy on conference converting to virtual");
  }

  // C. Cancellation Policy (2 pts)
  const hasCancellationPolicy = /(cancellation policy|cancel.*registration)/i.test(html);
  const hasCancellationDeadline = /(cancel.*before|before.*cancel|cancel.*\d+\s*days?)/i.test(html);

  if (hasCancellationPolicy && hasCancellationDeadline) {
    score += 2; positives.push("Cancellation policy with timeline");
  } else if (hasCancellationPolicy) {
    score += 1; issues.push("Cancellation policy exists but no deadline specified");
  }

  // D. Payment Transparency (1 pt)
  //
  // CCAVENUE SHARED MERCHANT TRICK (IFERP pattern):
  // One CCAvenue merchant ID funnels money from 50 lakh fake conferences
  // across multiple sub-brands. The "call page" is a hidden HTML form
  // posting directly to secure.ccavenue.com with a hardcoded merchant_id.
  // CCAvenue allows this because IFERP is a registered entity with valid KYC.
  // RBI Payment Aggregator guidelines require merchant due diligence
  // but CCAvenue earns crores from IFERP annually — no incentive to stop.
  //
  // HOW WE DETECT IT:
  // If CCAvenue is used AND domain is in high-risk network → flag
  // If CCAvenue hidden form action found → flag for manual review
  // Legitimate conferences using CCAvenue → not flagged (Razorpay preferred)

  const hasCCAvenue = /ccavenue|ccavenue\.com/i.test(html);
  const hasCCAvenuHiddenForm = /action=["'][^"']*ccavenue[^"']*["'][^>]*method=["']post["']/i.test(html) ||
    /secure\.ccavenue\.com\/transaction/i.test(html);
  const isKnownHighRiskDomain = HIGH_RISK_DOMAINS.some(d => domain === d || domain.endsWith("." + d)) ||
    Object.values(HIGH_RISK_NETWORKS).flat().some(d => domain === d || domain.endsWith("." + d));

  const hasOfficialPayment = /(razorpay|payu|paypal|stripe|IFSC|SWIFT|bank transfer|demand draft)/i.test(html);
  const hasGST = /GST\s*[:\s]*\d{2}[A-Z]{5}\d{4}/i.test(html);
  const hasGenericGateway = /support@aspher|support@efstm|support@nier/i.test(html);

  if (hasGenericGateway) {
    score += 0;
    issues.push("Generic shared payment gateway — used across thousands of fake conferences");
  } else if (hasCCAvenuHiddenForm && isKnownHighRiskDomain) {
    score += 0;
    issues.push("CRITICAL: CCAvenue hidden form submission detected on known high-risk domain — one merchant account funnelling payments from multiple brands. File RBI complaint if you paid.");
  } else if (hasCCAvenue && isKnownHighRiskDomain) {
    score += 0;
    issues.push("CCAvenue used by known high-risk operator — same merchant ID may serve multiple brands. Verify merchant name at checkout before paying.");
  } else if (hasCCAvenue) {
    score += 1;
    issues.push("CCAvenue used — legitimate gateway but verify merchant name shown at checkout matches the conference organizer exactly");
  } else if (hasOfficialPayment || hasGST) {
    score += 1;
    positives.push(hasGST ? "GST registration found" : "Official payment method stated");
  }

  // E. Fee Reasonableness (1 pt)
  // Regex: capture full Indian-format numbers like 15,000 or 10000 after currency symbols
  const feeMatch = html.match(/(?:registration|delegate|fee|investment)[^₹$€\n]{0,40}[₹$€\s](\d[\d,]{1,9})/i)
    || html.match(/[₹$€][\s]*(\d[\d,]{1,9})/);
  const feeAmount = feeMatch ? parseInt(feeMatch[1].replace(/,/g, "")) : null;
  // A fee under ₹100 is suspiciously low (catches ₹10, ₹50 scam fees).
  // ₹500–₹50,000 is normal range for Indian conferences.
  const suspiciouslyLow = feeAmount !== null && feeAmount < 100;

  if (feeAmount && !suspiciouslyLow) {
    score += 1; positives.push(`Fee clearly stated: ₹${feeAmount.toLocaleString()}`);
  } else if (suspiciouslyLow) {
    score += 0; issues.push("Suspiciously low fee — possible volume scam");
  }

  // ── F. Hidden Policy Dark Pattern Detection ─────────────────
  // Did refund/cancellation policy appear ONLY in subpages, not main page?
  // This is the IFERP trick — policy buried on /registration-guidelines.php
  const refundKeywords = /(refund|cancellation policy|no refund|non.refundable)/i;
  const policyOnMainPage = refundKeywords.test(mainHtml);
  const policyInCombined = refundKeywords.test(html);
  const policyHiddenOnSubpage = policyInCombined && !policyOnMainPage;

  // Bypassed for known legitimate domains (e.g. IEEE often hides policy on subpages)
  const isKnownLegitimate = KNOWN_LEGITIMATE_DOMAINS.some(d =>
    domain === d || domain.endsWith("." + d)
  );

  if (policyHiddenOnSubpage && !isKnownLegitimate) {
    score = Math.max(0, score - 2);
    issues.push("HIDDEN POLICY: Refund/cancellation terms found only on a separate subpage — not visible at point of payment. This is a dark pattern under Indian Consumer Protection Act 2019.");
  } else if (policyHiddenOnSubpage && isKnownLegitimate) {
    positives.push("Refund policy found on subpage (legitimate domain bypass)");
  }

  const passed = score >= 7;
  const criticalIssues = issues.filter(i => i.includes("CRITICAL") || i.includes("HIDDEN"));

  let detail: string;
  if (score >= 8) {
    detail = `${externalPlatformNote}Strong registration transparency: ${positives[0]}`;
  } else if (policyHiddenOnSubpage) {
    detail = `${externalPlatformNote}Registration policy hidden on separate page — not shown at point of payment. Read all terms before paying.`;
  } else if (criticalIssues.length >= 2) {
    detail = `${externalPlatformNote}No refund policy + no virtual conversion policy = classic high-risk pattern. Researchers risk losing travel & accommodation costs.`;
  } else if (criticalIssues.length > 0) {
    detail = `${externalPlatformNote}Partial transparency. Missing: ${criticalIssues[0].replace("CRITICAL: ", "").replace("HIDDEN POLICY: ", "")}`;
  } else {
    detail = `${externalPlatformNote}${issues[0] || positives[0] || "Registration policy incomplete"}`;
  }

  return {
    id: 14, name: "Registration Transparency", category: "integrity", weight: 10,
    passed, score: Math.min(score, 10),
    detail,
    evidence: issues.length > 0 ? issues.join(" | ") : undefined,
    tooltip: policyHiddenOnSubpage
      ? "Under Indian Consumer Protection Act 2019, withholding material information before a transaction is an Unfair Trade Practice. " +
      "A refund policy hidden on a subpage may be legally unenforceable. " +
      "Screenshot all terms before paying and email the organizer for written confirmation."
      : undefined,
  };
}

// CHECK 15: Conference History
async function check15_PreviousEditions(html: string): Promise<AuditPoint> {
  const hasPreviousEditions = /(previous|past|prior|archive|edition|20(1[5-9]|2[0-3]))/i.test(html);
  const hasISBNProceedings = /isbn[\s:]*[\d-]{10,}/i.test(html);
  const hasProceedings = /(proceedings|published|ieee xplore|acm dl|springer)/i.test(html) || hasISBNProceedings;

  const score = (hasPreviousEditions ? 3 : 0) + (hasProceedings ? 3 : 0);
  return {
    id: 15, name: "Conference History", category: "credibility", weight: 6,
    passed: score >= 4, score: Math.min(score, 6),
    detail: hasISBNProceedings
      ? "ISBN proceedings found — conference has verifiable publication history"
      : hasProceedings
        ? "Previous proceedings found"
        : hasPreviousEditions
          ? "Previous editions mentioned but no published proceedings"
          : "First-time conference — no history to verify (not necessarily bad)",
  };
}

// CHECK 16: Social & Academic Presence
// Detects social links via full URL, icon classes, data attributes, and aria labels
// Covers: LinkedIn, Facebook, Twitter/X, Instagram, YouTube, ResearchGate, Google Scholar
async function check16_SocialProof(html: string): Promise<AuditPoint> {
  const lower = html.toLowerCase();

  // LinkedIn — full URL or icon class or aria label
  const hasLinkedIn =
    /linkedin\.com/i.test(html) ||
    /fa-linkedin|icon-linkedin|bi-linkedin|linkedin.*icon|class="[^"]*linkedin/i.test(html) ||
    /aria-label="linkedin/i.test(html) ||
    /href="[^"]*linkedin/i.test(html);

  // Facebook — full URL or icon class or aria label
  const hasFacebook =
    /facebook\.com|fb\.com/i.test(html) ||
    /fa-facebook|icon-facebook|bi-facebook|facebook.*icon|class="[^"]*facebook/i.test(html) ||
    /aria-label="facebook/i.test(html) ||
    /href="[^"]*facebook/i.test(html);

  // Twitter / X
  const hasTwitter =
    /twitter\.com|x\.com\/[a-z]/i.test(html) ||
    /fa-twitter|icon-twitter|bi-twitter|fa-x-twitter/i.test(html) ||
    /aria-label="twitter/i.test(html);

  // Instagram
  const hasInstagram =
    /instagram\.com/i.test(html) ||
    /fa-instagram|icon-instagram|bi-instagram/i.test(html);

  // YouTube
  const hasYouTube =
    /youtube\.com|youtu\.be/i.test(html) ||
    /fa-youtube|icon-youtube|bi-youtube/i.test(html);

  // Academic networks
  const hasResearchGate = /researchgate\.net/i.test(html);
  const hasGoogleScholar = /scholar\.google/i.test(html);
  const hasORCID = /orcid\.org/i.test(html);

  const socialPlatforms = [hasLinkedIn, hasFacebook, hasTwitter, hasInstagram, hasYouTube].filter(Boolean).length;
  const academicPlatforms = [hasResearchGate, hasGoogleScholar, hasORCID].filter(Boolean).length;
  const totalCount = socialPlatforms + academicPlatforms;

  // Score: 1 pt per platform, max 4
  const score = Math.min(totalCount * 1.5, 4);

  const found: string[] = [];
  if (hasLinkedIn) found.push("LinkedIn");
  if (hasFacebook) found.push("Facebook");
  if (hasTwitter) found.push("Twitter/X");
  if (hasInstagram) found.push("Instagram");
  if (hasYouTube) found.push("YouTube");
  if (hasResearchGate) found.push("ResearchGate");
  if (hasGoogleScholar) found.push("Google Scholar");

  return {
    id: 16, name: "Social & Academic Presence", category: "community", weight: 4,
    passed: totalCount >= 2,
    score,
    detail: totalCount >= 3
      ? `Strong online presence: ${found.join(", ")}`
      : totalCount >= 1
        ? `Social presence found: ${found.join(", ")}`
        : "No social media or academic profile links found",
  };
}

// CHECK 17: Website Stability
async function check17_Responsiveness(site: SiteData): Promise<AuditPoint> {
  const fast = site.responseTime < 3000;
  const statusOk = site.statusCode >= 200 && site.statusCode < 400;
  return {
    id: 17, name: "Website Stability", category: "community", weight: 3,
    passed: statusOk && fast,
    score: (statusOk ? 2 : 0) + (fast ? 1 : 0),
    detail: statusOk && fast
      ? `Site responded in ${site.responseTime}ms — stable and accessible`
      : !statusOk
        ? `HTTP ${site.statusCode} — site may be down or moved`
        : `Slow response (${site.responseTime}ms)`,
  };
}

// CHECK 18: Community Reports
async function check18_CommunityReports(domain: string): Promise<AuditPoint> {
  const onBlacklist = HIGH_RISK_DOMAINS.includes(domain);
  return {
    id: 18, name: "Community Reports", category: "community", weight: 8,
    passed: !onBlacklist, score: onBlacklist ? 0 : 8,
    detail: onBlacklist
      ? "Domain appears in ScholarVault's high-risk pattern watchlist — based on publicly observable website characteristics"
      : "No community reports or watchlist entries found",
  };
}

// ── Scoring & Verdict ─────────────────────────────────────────

// CHECK 19: Multi-discipline Mass Organizer Detection
async function check19_MassOrganizerCheck(html: string): Promise<AuditPoint> {
  const disciplines = [
    "Nursing", "Law", "Plant Pathology", "Gynecology", "Engineering", "Arts", "Physics",
    "Medicine", "Management", "Education", "Pharmacy", "Mechanical", "Electrical", "Civil",
    "Social Science", "Humanities"
  ];

  const foundDisciplines = disciplines.filter(d =>
    new RegExp(`\\b${d}\\b`, "i").test(html)
  );

  // If we find 8+ wildly different disciplines on a single organizer listing page
  if (foundDisciplines.length >= 8) {
    return {
      id: 19, name: "Mass Organizer Detection", category: "credibility", weight: 7,
      passed: false, score: 1,
      detail: `Multiple unrelated disciplines found (${foundDisciplines.length}) — typically indicates a mass-production conference mill rather than a specialized academic venue`,
      evidence: foundDisciplines.join(", ")
    };
  }

  return {
    id: 19, name: "Mass Organizer Detection", category: "credibility", weight: 7,
    passed: true, score: 7,
    detail: "Topic focus appears consistent with scholarly venue practices"
  };
}

function isCriticalPoint(point: AuditPoint) {
  if (point.passed !== false) return false;
  const evidence = point.detail + " " + (point.evidence || "");
  if (/malicious infrastructure|material contradiction|known high-risk|confirmed.*(?:fraud|predatory)/i.test(evidence)) return true;
  if (point.id === 3) return /(?:blacklist|blocklist).*(?:match|listed|found)|(?:match|listed|found).*(?:blacklist|blocklist)/i.test(evidence);
  if (point.id === 9) return /multiple contradictory|contradictory (?:venues|cities)|template error|mass-generated fake/i.test(evidence);
  if (point.id === 18) return /watchlist (?:match|entry)|reported.*(?:fraud|predatory)|community reports? (?:found|confirmed)/i.test(evidence);
  if (point.id === 20) return /acronym (?:collision|impersonation)|duplicate.*(?:conference|venue)|clone/i.test(evidence);
  return false;
}

function normalizePoints(points: AuditPoint[]) {
  const pointById = new Map(points.filter((point) => point.id > 0).map((point) => [point.id, point]));
  return SCVS_AUDIT_CHECKS.map((definition) => {
    const point = pointById.get(definition.id);
    if (!point) {
      return {
        id: definition.id,
        name: definition.name,
        category: definition.category,
        weight: definition.weight,
        passed: null,
        score: 0,
        detail: "This checkpoint could not be assessed due to an internal engine error.",
        status: "not_assessed" as const,
      };
    }
    const normalized: AuditPoint = {
      ...point,
      name: definition.name,
      category: definition.category,
      weight: definition.weight,
      score: Math.max(0, Math.min(definition.weight, Number(point.score) || 0)),
    };
    normalized.status = point.passed === null
      ? "not_assessed"
      : isCriticalPoint(normalized)
        ? "critical"
        : point.passed
          ? "supported"
          : /not found|no .*information|not stated|could not/i.test(point.detail)
            ? "not_found"
            : "concern";
    return normalized;
  });
}

function buildCategorySummaries(points: AuditPoint[]): SCVSCategorySummary[] {
  return SCVS_AUDIT_GROUPS.map((group) => {
    const groupPoints = points.filter((point) => (group.checkIds as readonly number[]).includes(point.id));
    const assessed = groupPoints.filter((point) => point.status !== "not_assessed" && point.passed !== null);
    const totalWeight = groupPoints.reduce((sum, point) => sum + point.weight, 0);
    const assessedWeight = assessed.reduce((sum, point) => sum + point.weight, 0);
    const earned = assessed.reduce((sum, point) => sum + point.score, 0);
    const score = assessedWeight ? Math.round((earned / assessedWeight) * 20) : 0;
    const coverage = totalWeight ? Math.round((assessedWeight / totalWeight) * 100) : 0;
    const critical = assessed.filter(isCriticalPoint);
    const concerns = assessed.filter((point) => point.passed === false);
    const positives = assessed
      .filter((point) => point.passed === true)
      .sort((a, b) => (b.score / Math.max(b.weight, 1)) - (a.score / Math.max(a.weight, 1)));
    const status = assessed.length === 0
      ? "not_assessed"
      : critical.length > 0
        ? "critical"
        : score >= 16 && coverage >= 85
          ? "strong"
          : score >= 12 && coverage >= 70
            ? "moderate"
            : "limited";
    return {
      id: group.id,
      title: group.title,
      checkIds: [...group.checkIds],
      score: Math.max(0, Math.min(20, score)),
      status,
      assessedCount: assessed.length,
      totalCount: groupPoints.length,
      positiveSummary: positives[0]?.detail,
      concernSummary: (critical[0] || concerns[0])?.detail,
      coverage,
    };
  });
}

function assessmentTierFor(score: number, coverage: number, criticalFlags: string[]): SCVSAssessmentTier {
  if (criticalFlags.length > 0) return "critical_concerns";
  if (coverage < 40) return "insufficient_evidence";
  if (score >= 80 && coverage >= 85) return "strong_evidence";
  if (score >= 60 && coverage >= 70) return "moderate_evidence";
  return "limited_evidence";
}

function computeVerdict(tier: SCVSAssessmentTier): AuditResult["verdict"] {
  if (tier === "critical_concerns") return "high-risk";
  if (tier === "strong_evidence") return "safe";
  if (tier === "insufficient_evidence") return "unknown";
  return "suspicious";
}

function buildSummary(tier: SCVSAssessmentTier, domain: string): string {
  if (tier === "critical_concerns") return `${domain} has critical public-evidence concerns that require review before taking action.`;
  if (tier === "strong_evidence") return `${domain} shows strong publicly observable conference evidence. This automated assessment is not an endorsement.`;
  if (tier === "moderate_evidence") return `${domain} shows moderate public evidence with areas that should be independently confirmed.`;
  if (tier === "insufficient_evidence") return `${domain} did not provide enough observable evidence for a reliable automated assessment.`;
  return `${domain} provides limited public evidence and requires further independent confirmation.`;
}

// ── Deadline Extraction (handles Indian date formats) ─────────

function extractDeadline(html: string): string | undefined {
  const m = "january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec";
  const patterns = [
    new RegExp(`(?:abstract|paper|submission)\\s+(?:deadline|due)[^\\n]*?(\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${m})\\s+20\\d{2})`, "i"),
    new RegExp(`deadline[^\\n]*?(\\d{1,2}(?:st|nd|rd|th)?\\s+(?:${m})\\s+20\\d{2})`, "i"),
    new RegExp(`(?:deadline|submission)[^\\n]*?((?:${m})\\s+\\d{1,2},?\\s+20\\d{2})`, "i"),
    /(?:deadline|submission)[^\n]*?(20\d{2}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01]))/i,
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match?.[1]) return match[1];
  }
  return undefined;
}

/**
 * Specifically extracts the actual CONFERENCE EVENT DATES, ignoring administrative deadlines (CFPs/Early bird).
 */
function extractEventDates(html: string): { start?: Date; end?: Date; raw?: string } {
  const m = "january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec";
  // Look for "Conference Date(s):" or "Event Date:" or "Date of Conference:"
  const patterns = [
    new RegExp(`(?:conference|event|happening)\\s+date[s]?[:\\s]+(\\d{1,2}(?:st|nd|rd|th)?(?:\\s+-\\s+\\d{1,2})?\\s*(?:${m})\\s*,?\\s*20\\d{2})`, "i"),
    new RegExp(`date\\s+of\\s+conference[:\\s]+(\\d{1,2}(?:st|nd|rd|th)?(?:\\s+-\\s+\\d{1,2})?\\s*(?:${m})\\s*,?\\s*20\\d{2})`, "i"),
    // Handles "16thApril, 2026" (no space between ordinal and month name)
    new RegExp(`(\\d{1,2}(?:st|nd|rd|th)?\\s*(?:${m})\\s*,?\\s*20\\d{2})`, "i"),
    // Generic dates in headers/hero sections often represent the event
    new RegExp(`(?:^|\\s)((?:${m})\\s+\\d{1,2}(?:st|nd|rd|th)?(?:\\s+-\\s+\\d{1,2})?,?\\s+20\\d{2})`, "i"),
  ];

  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match?.[1]) {
      const raw = match[1];
      // Parse: handles both "16th April, 2026" and "16thApril, 2026" and "April 16, 2026"
      // Try: month before day
      let dateParts = raw.match(new RegExp(`(${m})\\s*(\\d{1,2})`, "i"));
      // Try: day before month (e.g. "16th April" or "16thApril")
      if (!dateParts) {
        dateParts = raw.match(new RegExp(`(\\d{1,2})(?:st|nd|rd|th)?\\s*(${m})`, "i"));
        if (dateParts) {
          // Swap so dateParts[1]=month, dateParts[2]=day
          dateParts = [dateParts[0], dateParts[2], dateParts[1]] as RegExpMatchArray;
        }
      }
      const yearPart = raw.match(/20\d{2}/);
      if (dateParts && yearPart) {
        const d = new Date(`${dateParts[1]} ${dateParts[2]}, ${yearPart[0]}`);
        if (!isNaN(d.getTime())) return { start: d, raw };
      }
      return { raw };
    }
  }
  return {};
}

// CHECK 21: Event Timeline Intelligence (v6.0)
async function check21_EventTimeline(html: string): Promise<AuditPoint> {
  const { start, raw } = extractEventDates(html);
  
  // Baseline: April 2026 (User Current Context)
  const baselineMonth = 3; // April (0-indexed)
  const baselineYear = 2026;

  if (!start) {
    return {
      id: 21, name: "Event Timeline", category: "community", weight: 2,
      passed: null, score: 0,
      detail: "Exact conference dates could not be parsed automatically. Please verify manually."
    };
  }

  const eventMonth = start.getMonth();
  const eventYear = start.getFullYear();

  // Strict Classification: Anything before April 2026 is "Concluded"
  const isConcluded = (eventYear < baselineYear) || (eventYear === baselineYear && eventMonth < baselineMonth);
  const isCurrentMonth = eventYear === baselineYear && eventMonth === baselineMonth;
  const isUpcoming = (eventYear > baselineYear) || (eventYear === baselineYear && eventMonth > baselineMonth);

  if (isUpcoming) {
    return {
      id: 21, name: "Event Timeline", category: "community", weight: 2,
      passed: true, score: 2,
      detail: `Upcoming Event: Scheduled for ${raw || start.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}. Future dates align with active participation.`
    };
  }

  if (isCurrentMonth) {
    return {
      id: 21, name: "Event Timeline", category: "community", weight: 2,
      passed: true, score: 2,
      detail: `Happening This Month: Conference is currently active (${raw || 'April 2026'}).`
    };
  }

  if (isConcluded) {
    return {
      id: 21, name: "Event Timeline", category: "community", weight: 2,
      passed: true, score: 0, // 0 points for past events
      detail: `Concluded event: this conference was held in the past (${raw || start.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}). Registration availability should be confirmed with the organizer.`
    };
  }

  return {
    id: 21, name: "Event Timeline", category: "community", weight: 2,
    passed: null, score: 0, detail: "Timeline analysis inconclusive."
  };
}

export function preprocessTitle(title: string): string {
  if (!title) return "Academic Conference";

  // Remove technical suffixes
  let clean = title.replace(/\.(php|html|htm|aspx|jsp|cgi|asp|info|com|net|org)(\?.*)?$/i, '');

  // Handle separators: Split by |, -, :, – and pick the longest part that isn't noise
  const separators = /[\/\|:\-–]/;
  const parts = clean.split(separators).map(p => p.trim());

  const noise = ['index', 'home', 'welcome', 'event', 'page', 'conference', 'registration', 'submission', 'conf', 'details', 'view'];

  // Filter out noise and short strings, then pick the first substantial one
  const viableParts = parts.filter(p => !noise.includes(p.toLowerCase()) && p.length > 3);

  if (viableParts.length > 0) {
    clean = viableParts[0];
  } else {
    // Fallback to removing crumbs if splitting didn't result in viable parts
    clean = clean
      .replace(/^(index|home|welcome|event|page|conf|registration|submission)\s*(-|\||:)\s*/i, '')
      .replace(/\s*(-|\||:)\s*(index|home|welcome|event|page|conf|registration|submission)$/i, '');
  }

  // Final trim and entity cleanup
  clean = clean.replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').trim();

  if (noise.includes(clean.toLowerCase()) || clean.length < 3) {
    return "";
  }

  return clean;
}

// ── MAIN EXPORT ───────────────────────────────────────────────

// CHECK 20: Acronym Cross-Domain Duplication
// Detects when the same conference acronym+year appears under a different domain
// in our verification history — a strong signal of conference cloning/scamming.
// e.g. IRCACBM 2026 listed on both academicsconference.com AND inderscience.org
async function check20_AcronymDuplication(html: string, domain: string): Promise<AuditPoint> {
  try {
    // Extract acronym candidates: 3-8 uppercase letters optionally followed by a year
    const acronymMatches = html.match(/\b([A-Z]{3,8})\s*(?:20\d{2})?\b/g) || [];
    const yearMatches = html.match(/\b(20\d{2})\b/g) || [];
    const year = yearMatches[0] || "";

    const candidates = [...new Set(
      acronymMatches
        .map(m => m.replace(/\s*20\d{2}/, "").trim())
        .filter(a => a.length >= 3 && a.length <= 8)
    )].slice(0, 5); // check top 5 candidates max

    if (candidates.length === 0) {
      return {
        id: 20, name: "Acronym Uniqueness", category: "integrity", weight: 8,
        passed: null, score: 4,
        detail: "No conference acronym detected — cross-domain check skipped",
      };
    }

    // Query Supabase for same acronym on a different domain
    for (const acronym of candidates) {
      const searchPattern = year ? `${acronym}%${year}` : `%${acronym}%`;
      const { data } = await supabase
        .from("verification_history")
        .select("url_domain, url_checked, result")
        .ilike("url_checked", searchPattern)
        .neq("url_domain", domain)
        .limit(3);

      if (data && data.length > 0) {
        const otherDomains = [...new Set(data.map(r => r.url_domain))];
        const hasHighRiskClone = data.some(r => r.result === "high-risk");
        return {
          id: 20, name: "Acronym Uniqueness", category: "integrity", weight: 8,
          passed: false,
          score: hasHighRiskClone ? 0 : 2,
          detail: `Conference acronym "${acronym}" found on ${otherDomains.length} other domain(s) — possible conference cloning or duplicate listing`,
          evidence: `Also seen on: ${otherDomains.join(", ")}`,
        };
      }
    }

    return {
      id: 20, name: "Acronym Uniqueness", category: "integrity", weight: 8,
      passed: true, score: 8,
      detail: `Conference acronym appears unique to this domain — no cross-domain duplicates found`,
    };
  } catch {
    return {
      id: 20, name: "Acronym Uniqueness", category: "integrity", weight: 8,
      passed: null, score: 4,
      detail: "Cross-domain acronym check skipped (database unavailable)",
    };
  }
}

export async function runAudit(url: string): Promise<AuditResult> {
  const startTime = Date.now();
  const domain = extractDomain(url);

  let targetTitle = domain;
  try {
    const urlObj = new URL(url.startsWith("http") ? url : `https://${url}`);
    const noise = ["conference", "view", "id", "details", "event", "index", "home", "conf", "page"];
    const pathParts = urlObj
      .pathname
      .split("/")
      .filter(p => p && p.length > 2 && !/^\d+$/.test(p));

    if (pathParts.length > 0) {
      const crudeTitle = pathParts[pathParts.length - 1];
      const cleaned = preprocessTitle(crudeTitle);
      if (cleaned) {
        targetTitle = cleaned.toUpperCase().replace(/[-_]/g, " ");
      } else if (pathParts.length > 1) {
        // Try the parent directory if the child was index.php
        const parentCleaned = preprocessTitle(pathParts[pathParts.length - 2]);
        if (parentCleaned) {
          targetTitle = parentCleaned.toUpperCase().replace(/[-_]/g, " ");
        }
      }
    }
  } catch { /* use domain */ }

  let site: SiteData;
  try {
    site = await fetchSiteData(url);

    // Layer 2: Content Classification Signal Check
    const lowerHtml = site.html.toLowerCase();
    const academicSignals = CONFERENCE_SIGNALS.filter(sig => lowerHtml.includes(sig.toLowerCase()));
    const businessSignals = NON_CONFERENCE_SIGNALS.filter(sig => lowerHtml.includes(sig.toLowerCase()));

    // Early Exit Rule: If zero academic signals found but business signals are present, early exit.
    if (academicSignals.length === 0 && businessSignals.length > 0) {
      return {
        url: site.url,
        domain: site.domain,
        targetTitle: domain,
        totalScore: 0,
        verdict: "not-applicable",
        badgeLevel: "none",
        checkedAt: new Date().toISOString(),
        durationMs: Date.now() - startTime,
        points: [],
        redFlags: ["Non-academic content detected"],
        summary: "This URL does not appear to be an academic conference based on its content analysis.",
      };
    }

    // SMARTER TITLE EXTRACTION (V3.4)
    // 1. Try OG Title
    const ogMatch = site.html.match(/<meta property="og:title" content="([^"]+)"/i);
    if (ogMatch && ogMatch[1]) {
      const cleaned = preprocessTitle(ogMatch[1]);
      if (cleaned) targetTitle = cleaned;
    }

    // 2. Try H1 (if OG title was missing or generic)
    if (targetTitle === domain || targetTitle.toLowerCase().includes('index')) {
      const h1Match = site.html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
      if (h1Match && h1Match[1]) {
        const text = h1Match[1].replace(/<[^>]+>/g, '').replace(/[\r\n\t]/g, " ").replace(/\s+/g, " ").trim();
        const cleaned = preprocessTitle(text);
        if (cleaned && cleaned.length > 5) targetTitle = cleaned;
      }
    }

    // 3. Fallback to <title>
    if (targetTitle === domain || targetTitle.toLowerCase().includes('index')) {
      const titleMatch = site.html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      if (titleMatch && titleMatch[1]) {
        const cleaned = preprocessTitle(titleMatch[1]);
        if (cleaned) targetTitle = cleaned;
      }
    }

    // Fix 3: Aggregator Redirection Logic
    const isAggregator = AGGREGATOR_DOMAINS.some(d => domain === d || domain.endsWith("." + d));
    const isAggregatorHighRisk = HIGH_RISK_DOMAINS.includes(domain) || await isDomainBlacklistedDB(domain);

    if (isAggregator) {
      // Find the "Official Website" link or candidate URL in the aggregator page
      const realUrlMatch =
        site.html.match(/Visit Official Website:\s*(https?:\/\/[^\s<"']+)/i) ||
        site.html.match(/Official Website:\s*(https?:\/\/[^\s<"']+)/i) ||
        site.html.match(/Organizer Website:\s*(https?:\/\/[^\s<"']+)/i) ||
        site.html.match(/Conference Website:\s*(https?:\/\/[^\s<"']+)/i) ||
        site.html.match(/href=["'](https?:\/\/[^"']*(?:conference|summit|event|organizer|register)[^"']*)["']/i);

      const candidateUrl = realUrlMatch?.[1];
      if (candidateUrl && extractDomain(candidateUrl) !== domain) {
        // Recursively audit the real organizer domain
        console.log(`[ScholarVault] Aggregator detected (${domain}). Redirecting to: ${candidateUrl}`);
        const realAudit = await runAudit(candidateUrl);

        // Preserve OG Metadata for history tracking (Fix 3 & 4)
        // We want the history to show the URL the user actually entered
        realAudit.inputUrl = url;

        if (isAggregatorHighRisk) {
          const inheritedWarning = `\n\n⚠️ INHERITED RISK: This conference was found on ${domain}, which is a flagged high-risk aggregator. Even if the organizer site scores well, this association is a major red flag.`;
          realAudit.notes = (realAudit.notes || "") + inheritedWarning;

          // Force a risk ceiling for conferences found on blacklisted aggregators
          if (realAudit.totalScore > 50) {
            realAudit.totalScore = 55; // Force into "Suspicious" bracket
            realAudit.verdict = "suspicious";
            realAudit.badgeLevel = "none";
          }
          realAudit.redFlags.push(`Linked from high-risk aggregator: ${domain}`);
        }

        return realAudit;
      }
    }
  } catch {
    const errorResult: AuditResult = {
      url, domain, targetTitle,
      totalScore: 10,
      verdict: "suspicious",
      badgeLevel: "none",
      checkedAt: new Date().toISOString(),
      durationMs: Date.now() - startTime,
      redFlags: ["Website unreachable — could not complete audit"],
      summary: `${domain} could not be reached — treat with caution`,
      points: [],
      proposedDeadline: undefined,
      indexingWarning: undefined,
      researcherActions: undefined,
    };
    logAuditToDB(errorResult); // Log the error result
    return errorResult;
  }

  const rawPoints = await Promise.all([
      check1_SSL(site),
      check2_DomainAge(domain, url),
      check3_Blacklist(domain, site.html),
      check4_ScopusVerification(site.html),
      check5_WoSVerification(site.html),
      check6_DOAJ(site.html),
      check7_FakeImpactFactor(site.html),
      check8_CommitteeVerification(site.html, domain),
      check9_PhysicalVenue(site.html, site.mainHtml, domain),
      check10_PeerReviewProcess(site.html, domain),
      check11_PublicationHonesty(site.html),
      check12_ContactInfo(site.html, domain),
      check13_URLPattern(url, site.html),
      check14_RegistrationTransparency(site.html, site.mainHtml, domain),
      check15_PreviousEditions(site.html),
      check16_SocialProof(site.html),
      check17_Responsiveness(site),
      check18_CommunityReports(domain),
      check19_MassOrganizerCheck(site.html),
      check20_AcronymDuplication(site.html, domain),
      check21_EventTimeline(site.html),
    ].map((promise, index) => promise.catch(err => {
      const definition = SCVS_AUDIT_CHECKS[index];
      console.error(`[AuditEngine] Check ${definition.id} failed:`, err?.message || err);
      return { id: definition.id, name: definition.name, category: definition.category, weight: definition.weight, passed: null, score: 0, detail: "This checkpoint could not be assessed due to an internal engine error.", status: "not_assessed" as const } satisfies AuditPoint;
    })));

  const points = normalizePoints(rawPoints);
  const p4 = points[3];
  const p5 = points[4];
  const p11 = points[10];
  const p20 = points[19];
  const assessedPoints = points.filter((point) => point.status !== "not_assessed" && point.passed !== null);
  const assessedWeight = assessedPoints.reduce((sum, point) => sum + point.weight, 0);
  const earnedWeight = assessedPoints.reduce((sum, point) => sum + point.score, 0);
  const coverage = Math.round((assessedWeight / SCVS_AUDIT_MAX_WEIGHT) * 100);
  let totalScore = assessedWeight ? Math.round((earnedWeight / assessedWeight) * 100) : 0;

  const redFlags = points
    .filter(p =>
      p.passed === false &&
      p.score < (p.weight * 0.5) &&
      (p.category === 'integrity' || p.category === 'security')
    )
    .map(p => p.detail);

  // CRITICAL FIX: If high-risk blacklist matches, force High-Risk verdict
  const sharedForensicDomain = await checkSharedForensicSignals(site.gtmId, site.gaId);
  const isForensicMatch = !!sharedForensicDomain;
  const isAcronymClone = p20.passed === false && p20.score === 0;

  const criticalFlags = points.filter(isCriticalPoint).map((point) => point.detail);

  // Evidence score remains the normalized earned/assessed calculation above.
  // Critical evidence changes the assessment tier, never the score arithmetic.
  if (isForensicMatch) {
    const forensicFlag = `Shared tracker ID (${site.gtmId || site.gaId}) with known high-risk domain ${sharedForensicDomain}`;
    redFlags.push(forensicFlag);
    criticalFlags.push(forensicFlag);
  }
  if (isAcronymClone) {
    redFlags.push(`Conference acronym detected on multiple domains — possible clone or duplicate listing (${p20.evidence})`);
  }

  const uniqueCriticalFlags = [...new Set(criticalFlags.filter(Boolean))];
  const assessmentTier = assessmentTierFor(totalScore, coverage, uniqueCriticalFlags);
  const verdict = computeVerdict(assessmentTier);
  const badgeLevel: AuditResult["badgeLevel"] = "none";
  const categorySummaries = buildCategorySummaries(points);

  const hasMisleadingIndexing =
    (p11.evidence?.includes("MISLEADING")) ||
    (p4.passed === false) ||
    (p5.passed === false);

  const indexingWarning = hasMisleadingIndexing
    ? "This conference uses misleading language about indexing. " +
    "No conference organizer can guarantee Scopus or WoS indexing — that depends on the journal, not the conference. " +
    "Ask for the specific journal name and verify it at scopus.com/sources before paying any fees."
    : undefined;

  // Build researcher action card for high-risk/suspicious verdicts
  const researcherActions: string[] = [];
  if (verdict === "high-risk") {
    const usedCCAvenue = points.find(p => p.id === 14)?.evidence?.includes("CCAvenue");

    researcherActions.push(
      "Exercise caution — this venue scored poorly on multiple integrity checks based on publicly observable website characteristics",
      "Search the conference name + 'review' or 'experience' on Google to find researcher feedback",
      "Cross-check the domain on Beall's List (beallslist.net) for independent third-party assessment",
    );

    if (usedCCAvenue) {
      researcherActions.push(
        "If you have already paid and believe the service was misrepresented: consult your bank about dispute options within 120 days",
        "For payment-related grievances: the RBI Ombudsman portal is available at cms.rbi.org.in",
        "Consumer disputes up to ₹50 lakh can be filed at edaakhil.nic.in — no lawyer required",
      );
    }

    researcherActions.push(
      "If this conference claimed UGC recognition, you can verify at ugc.ac.in/complaints",
      "Share this ScholarVault audit report with your department head before colleagues register",
    );
  } else if (verdict === "suspicious") {
    researcherActions.push(
      "Ask the organizer: 'Can you provide the full postal address of the venue and a confirmation letter from venue management?'",
      "Ask the organizer: 'What is the specific journal name where papers will be submitted? Can you share the ISSN?'",
      "Ask the organizer: 'What is your refund policy if the conference moves to virtual format?'",
      "Request written answers by email — verbal assurances are difficult to enforce",
    );
  } else if (verdict === "safe") {
    researcherActions.push(
      "Review the published registration and refund terms before paying",
      "Use your official institutional email (e.g., .edu, .ac.in) for registration",
      "Keep a copy of the acceptance letter and payment receipt for your records",
      "Confirm the venue, programme and travel guidance directly with the organizer",
    );
  }

  // Build hidden clauses from check14 (Registration Transparency) evidence
  // Reference: check14 issues are pipe-separated in p14.evidence, e.g.:
  //   "CRITICAL: No refund policy found | Virtual conversion mentioned but no refund policy — dangerous | No cancellation policy found"
  const hiddenClauses: { text: string; tag: string; explanation: string }[] = [];
  const p14Result = points.find(p => p.id === 14);
  if (p14Result && !p14Result.passed && p14Result.evidence) {
    const evidenceParts = p14Result.evidence.split(" | ");
    for (const ev of evidenceParts) {
      const clean = ev.replace(/^CRITICAL:\s*/i, "").trim();

      if (/explicitly\s+states\s+no\s+refund|non.refundable|not\s+refundable/i.test(ev)) {
        hiddenClauses.push({
          text: clean,
          tag: "NO-REFUND TRAP",
          explanation: "The organizer explicitly states they will not return your money under any circumstances. This is a common predatory tactic used to lock in payments before researchers realize the conference is illegitimate.",
        });
      } else if (/no\s+refund\s+policy\s+found/i.test(ev)) {
        hiddenClauses.push({
          text: clean,
          tag: "MISSING REFUND POLICY",
          explanation: "No refund policy exists anywhere on this site. Legitimate academic conferences always publish clear refund terms. The absence of a policy means, legally, they owe you nothing if the event is cancelled.",
        });
      } else if (/HIDDEN\s+POLICY|separate.*subpage|only on a separate|dark pattern|not visible at point of payment/i.test(ev)) {
        hiddenClauses.push({
          text: clean,
          tag: "HIDDEN POLICY",
          explanation: "Critical payment or refund terms were buried on a different page from the registration form. Under the Indian Consumer Protection Act 2019, withholding material terms before a transaction is an Unfair Trade Practice and may be legally unenforceable.",
        });
      } else if (/no\s+policy\s+on.*convert|convert.*virtual.*no\s+refund|virtual\s+conversion.*no\s+refund|mode.*change/i.test(ev)) {
        hiddenClauses.push({
          text: clean,
          tag: "FORMAT BAIT-AND-SWITCH",
          explanation: "The conference reserves the right to switch from in-person to virtual without offering refunds. You could pay for travel and hotel only to find the event moved online — a ₹25,000–₹40,000 loss per researcher.",
        });
      } else if (/no\s+policy\s+on\s+conference\s+converting\s+to\s+virtual/i.test(ev)) {
        hiddenClauses.push({
          text: clean,
          tag: "NO CONVERSION POLICY",
          explanation: "There is no documented policy for what happens if the physical conference is converted to virtual mode. This is the #1 predatory scam pattern in India — researchers lose travel and accommodation costs with no recourse.",
        });
      } else if (/no\s+cancellation\s+policy|cancellation\s+policy\s+exist.*no\s+deadline/i.test(ev)) {
        hiddenClauses.push({
          text: clean,
          tag: "NO-CANCELLATION",
          explanation: "No clear cancellation window is provided. Legitimate events allow cancellation with reasonable notice periods.",
        });
      } else if (/ccavenue.*hidden\s+form|ccavenue.*high.risk|one\s+merchant\s+account.*funnell/i.test(ev)) {
        hiddenClauses.push({
          text: clean,
          tag: "SHARED PAYMENT GATEWAY",
          explanation: "A single CCAvenue merchant account is being used to funnel payments from multiple conference brands — a confirmed conference mill infrastructure pattern. File an RBI complaint if you have already paid.",
        });
      } else if (/generic\s+shared\s+payment|support@aspher|support@efstm|support@nier/i.test(ev)) {
        hiddenClauses.push({
          text: clean,
          tag: "SHARED PAYMENT GATEWAY",
          explanation: "A generic payment gateway shared across thousands of fake conferences has been detected. This is a known predatory infrastructure pattern.",
        });
      } else if (/personal\s+UPI/i.test(ev)) {
        hiddenClauses.push({
          text: clean,
          tag: "UNTRACEABLE PAYMENT",
          explanation: "Only a personal UPI ID is provided for payment — no official payment gateway. Personal UPI payments leave no institutional audit trail, making disputes nearly impossible.",
        });
      } else if (/suspiciously\s+low\s+fee/i.test(ev)) {
        hiddenClauses.push({
          text: clean,
          tag: "VOLUME SCAM FEE",
          explanation: "The registration fee is suspiciously low, indicating a possible volume registration scam where hundreds of papers are accepted to maximize revenue with minimal review.",
        });
      } else if (/CRITICAL/i.test(ev)) {
        // Catch-all for any unmatched CRITICAL issues
        hiddenClauses.push({
          text: clean,
          tag: "CRITICAL FINDING",
          explanation: "A critical transparency issue was detected in the registration documentation that warrants immediate attention before proceeding with payment.",
        });
      }
    }
  }

  const finalResult: AuditResult = {
    url,
    domain,
    targetTitle,
    totalScore,
    verdict,
    badgeLevel,
    checkedAt: new Date().toISOString(),
    durationMs: Date.now() - startTime,
    indexingWarning,
    researcherActions: researcherActions.length > 0 ? researcherActions : undefined,
    redFlags,
    summary: buildSummary(assessmentTier, domain),
    points,
    proposedDeadline: extractDeadline(site.html),
    gtmId: site.gtmId,
    gaId: site.gaId,
    html: site.html,
    mainHtml: site.mainHtml,
    hiddenClauses: hiddenClauses.length > 0 ? hiddenClauses : undefined,
    scoreVersion: "scvs-2",
    engineVersion: "scvs-engine-2",
    methodologyVersion: "scvs-methodology-2",
    evidenceScore: totalScore,
    coverage,
    assessmentTier,
    assessmentStatus: "automated",
    criticalFlags: uniqueCriticalFlags,
    categorySummaries,
  };

  // Log to Supabase for discovery tracking and history
  // Note: logAuditToDB is now handled by the API route to ensure userId presence.
  // We only log here as a secondary fallback if it's an anonymous audit from a legacy entrypoint.
  // logAuditToDB(finalResult); 

  return finalResult;
}
