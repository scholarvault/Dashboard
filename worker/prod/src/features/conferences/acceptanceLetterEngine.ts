// Ported from the production app (ScholarVault Web App v2) on 12 Dec 2026. Keep in step with it.
// @ts-nocheck
/**
 * Automated Centralized Acceptance Letter Engine
 * Generates an official, print-ready, high-resolution A4 Acceptance Letter template
 * with dynamic fields, chair signatures, official conference seal, and verifiable QR code.
 *
 * Supports:
 * - Mode A (Virtual 1-Page): Sovereign credential with digital room assignment, presentation window,
 *   Crossref DOI, chair signatures, seal, and QR verification. Zero visa clutter.
 * - Mode B (In-Person / Hybrid 2-Page Dossier):
 *   - Page 1: Sovereign Letter of Acceptance & Consular Visa Invitation with full official embassy clauses,
 *     chair signatures, and seal.
 *   - Page 2: Technical Annexure with Presenter Technical Readiness (Zoom / 16:9 AV checks), ScholarVault
 *     Proceedings formatting, milestone compliance table, and COPE governance.
 * - Format selection: "auto" (routes by event format & author presentation modality),
 *   "single_page_compact", and "two_page_dossier".
 */

import { jsPDF } from "jspdf";

export type AcceptanceLetterFormat = "auto" | "single_page_compact" | "two_page_dossier";
// Routes import these types next to values; the bundler needs a value with each name (port fix, 12 Dec 2026).
export const AcceptanceLetterFormat = undefined;
export const AcceptanceLetterSettings = undefined;
export type PresentationModality = "virtual" | "in_person" | "hybrid";
export type TypographyScale = "prominent" | "standard" | "compact";

export type AcceptanceLetterSettings = {
  conference_logo?: string;
  general_chair_name?: string;
  general_chair_title?: string;
  general_chair_affiliation?: string;
  general_chair_signature?: string;
  general_chair_signature_style?: "classic" | "calligraphy" | "executive";
  tpc_chair_name?: string;
  tpc_chair_title?: string;
  tpc_chair_affiliation?: string;
  tpc_chair_signature?: string;
  tpc_chair_signature_style?: "classic" | "calligraphy" | "executive";
  seal_title?: string;
  seal_subtext?: string;
  seal_image?: string;
  seal_style?: "classic_gold" | "academic_crest" | "modern_verified";
  venue_details?: string;
  letterhead_subtitle?: string;
  /** The letter's accent colour, "#RRGGBB" (the organizer's pick in the letter studio). */
  accent_color?: string;
  body_template?: string;
  custom_notes?: string;
  default_format?: AcceptanceLetterFormat;
  session_duration?: string;
  archival_text?: string;
  typography_scale?: TypographyScale;
  // Official Consular & Visa settings
  consular_authority_text?: string;
  non_remuneration_text?: string;
  financial_clause_text?: string;
  // Technical Annexure settings
  annexure_oral_duration?: string;
  annexure_aspect_ratio?: string;
  annexure_proceedings_format?: string;
  annexure_virtual_platform?: string;
  annexure_cope_statement?: string;
};

export type PreloadedAcceptanceLetterAssets = {
  conferenceLogo?: string;
  sealImage?: string;
  generalChairSignature?: string;
  tpcChairSignature?: string;
};

const MAX_ACCEPTANCE_LETTER_IMAGE_BYTES = 5 * 1024 * 1024;
const ACCEPTANCE_LETTER_IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/svg+xml",
]);

function isAllowedServerImageUrl(value: string): boolean {
  if (typeof window !== "undefined") return true;
  const configuredSupabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!configuredSupabaseUrl) return false;

  try {
    const assetUrl = new URL(value);
    const supabaseUrl = new URL(configuredSupabaseUrl);
    return (
      assetUrl.origin === supabaseUrl.origin &&
      assetUrl.pathname.startsWith("/storage/v1/object/public/conf-photos/") &&
      !assetUrl.username &&
      !assetUrl.password
    );
  } catch {
    return false;
  }
}

/**
 * Resolves a remote or local image URL to a base64 Data URI.
 * Operates safely in both Node.js (server-side PDF route) and browser environments.
 */
export async function resolveImageToDataUrl(urlOrData?: string | null): Promise<string | undefined> {
  if (!urlOrData || typeof urlOrData !== "string") return undefined;
  const trimmed = urlOrData.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith("data:image/")) return trimmed;
  if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) return undefined;
  if (!isAllowedServerImageUrl(trimmed)) return undefined;

  // Only fetch organizer-uploaded images from our own public conference asset bucket on the server.
  try {
    // Workers accept only "follow" or "manual" for redirect (not "error"); "manual" plus the status check below keeps
    // the same rule: a redirect is refused, so only our own bucket's file is ever embedded. (Port fix, 12 Dec 2026.)
    const res = await fetch(trimmed, {
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok || (res.status >= 300 && res.status < 400)) {
      console.warn(`[AcceptanceLetter] Image fetch failed with HTTP ${res.status}.`);
    } else {
      const contentType = (res.headers.get("content-type") || "")
        .split(";", 1)[0]
        .trim()
        .toLowerCase();
      const declaredSize = Number(res.headers.get("content-length"));
      if (
        !ACCEPTANCE_LETTER_IMAGE_TYPES.has(contentType) ||
        (Number.isFinite(declaredSize) && declaredSize > MAX_ACCEPTANCE_LETTER_IMAGE_BYTES)
      ) return undefined;

      const blob = await res.blob();
      if (blob.size > MAX_ACCEPTANCE_LETTER_IMAGE_BYTES) return undefined;

      if (typeof window !== "undefined" && typeof FileReader !== "undefined") {
        const dataUri = await new Promise<string | undefined>((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(reader.result as string);
          reader.onerror = () => resolve(undefined);
          reader.readAsDataURL(blob);
        });
        if (dataUri) return dataUri;
      }

      if (typeof Buffer !== "undefined") {
        const base64 = Buffer.from(await blob.arrayBuffer()).toString("base64");
        return `data:${contentType};base64,${base64}`;
      }
    }
  } catch (fetchErr) {
    console.warn("[AcceptanceLetter] Could not load an acceptance-letter image.", fetchErr);
  }

  // 2. Browser Image + Canvas fallback (if fetch encountered CORS or stream restrictions)
  if (typeof window !== "undefined" && typeof document !== "undefined") {
    try {
      const dataUri = await new Promise<string | undefined>((resolve) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => {
          try {
            const canvas = document.createElement("canvas");
            canvas.width = img.naturalWidth || img.width;
            canvas.height = img.naturalHeight || img.height;
            const ctx = canvas.getContext("2d");
            if (!ctx) return resolve(undefined);
            ctx.drawImage(img, 0, 0);
            const format = trimmed.toLowerCase().includes(".jpg") || trimmed.toLowerCase().includes(".jpeg")
              ? "image/jpeg"
              : "image/png";
            resolve(canvas.toDataURL(format));
          } catch {
            resolve(undefined);
          }
        };
        img.onerror = () => resolve(undefined);
        img.src = trimmed;
      });
      if (dataUri) return dataUri;
    } catch {
      // Ignored
    }
  }

  return undefined;
}

/**
 * Preloads all dynamic letterhead assets (logo, seal, signatures) in parallel
 * so they can be embedded directly into the jsPDF document.
 */
export async function preloadAcceptanceLetterAssets(
  settings: Partial<AcceptanceLetterSettings> | null | undefined
): Promise<PreloadedAcceptanceLetterAssets> {
  if (!settings) return {};

  const [conferenceLogo, sealImage, generalChairSignature, tpcChairSignature] = await Promise.all([
    resolveImageToDataUrl(settings.conference_logo),
    resolveImageToDataUrl(settings.seal_image),
    resolveImageToDataUrl(settings.general_chair_signature),
    resolveImageToDataUrl(settings.tpc_chair_signature),
  ]);

  return {
    conferenceLogo,
    sealImage,
    generalChairSignature,
    tpcChairSignature,
  };
}

/* ── accent (16 Dec 2026) ─────────────────────────────────────────────────────────────────────────────────────────────
 * The organizer's accent colour replaces the letter's gold family. Set once per document (generation is synchronous,
 * so one letter never sees another's colour); with none saved every call returns the original colour, unchanged. */
type Rgb = [number, number, number];
let ACCENT: Rgb | null = null;
function hexRgb(hex: unknown): Rgb | null {
  const m = typeof hex === "string" ? hex.trim().match(/^#?([0-9a-f]{6})$/i) : null;
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const mixRgb = (c: Rgb, to: number, t: number): Rgb => [0, 1, 2].map((i) => Math.round(c[i] + (to - c[i]) * t)) as Rgb;
/** The accent, or the original colour when none is set. */
const acc = (r: number, g: number, b: number): Rgb => ACCENT ?? [r, g, b];
/** A darker accent for small text on light boxes. */
const accDark = (r: number, g: number, b: number, t = 0.35): Rgb => (ACCENT ? mixRgb(ACCENT, 0, t) : [r, g, b]);
/** A pale accent tint for box fills. */
const accTint = (r: number, g: number, b: number, t = 0.93): Rgb => (ACCENT ? mixRgb(ACCENT, 255, t) : [r, g, b]);

export const DEFAULT_LETTER_SETTINGS: AcceptanceLetterSettings = {
  // Port fix (16 Dec 2026): no built-in conference. Names, affiliations, signatures and the seal come only from what
  // the organizer saved (conference_editions.settings.acceptance_letter); the name, dates, kind of event and place
  // come from the conference itself (buildAcceptanceLetterData). These are neutral wording fallbacks only.
  general_chair_name: "",
  general_chair_title: "General Chair",
  general_chair_affiliation: "",
  general_chair_signature_style: "classic",
  tpc_chair_name: "",
  tpc_chair_title: "Programme Committee Chair",
  tpc_chair_affiliation: "",
  tpc_chair_signature_style: "classic",
  seal_title: "",
  seal_subtext: "",
  seal_style: "classic_gold",
  venue_details: "",
  letterhead_subtitle: "",
  default_format: "auto",
  session_duration: "Oral presentation; your slot is in the published programme",
  archival_text: "Conference proceedings, as published by the organizers",
  typography_scale: "prominent",
  body_template:
    "Dear {{author_name}},\n\nOn behalf of the Programme Committee of {{conference_name}}, we are pleased to inform you that your paper titled:\n\n\"{{paper_title}}\"\n\nhas been accepted after {{review_process}} for presentation in the {{track}} track at {{conference_name}}, {{event_kind_article}} {{event_kind}} held on {{conference_date}}.\n\nWe invite you and your co-authors to present your work. Details of your session will reach you before the conference day.",
  custom_notes:
    "Please complete your registration and send any final revisions before the announced deadline, so your presentation slot and your place in the proceedings are confirmed.",
  consular_authority_text:
    "This letter confirms acceptance for presentation and may be shown to consular authorities. It is not a guarantee of a visa, which is decided by the issuing authority.",
  non_remuneration_text:
    "The participant will receive no salary, honorarium, allowance or payment of any kind from sources in the host country. The sole purpose of the visit is to attend the conference and present peer-reviewed research.",
  financial_clause_text:
    "The organizers do not cover travel, accommodation, living costs or medical insurance. These remain the responsibility of the participant or their institution, unless a separate travel grant letter says otherwise.",
  annexure_oral_duration: "As set in the published programme.",
  annexure_aspect_ratio: "16:9 widescreen slides (PowerPoint or PDF).",
  annexure_proceedings_format: "The organizers' proceedings template.",
  annexure_virtual_platform: "Your session link and an audio and video check are sent before the conference day.",
  annexure_cope_statement: "Adherence to the COPE Code of Conduct, with any AI assistance declared.",
};

export type AcceptanceLetterData = {
  conferenceLogo?: string;
  conferenceName: string;
  conferenceShortName: string;
  conferenceSlug: string;
  conferenceDates: string;
  /** The organizer's accent as RGB, or null for the original gold. */
  accentRgb: [number, number, number] | null;
  venueDetails: string;
  /** What kind of event: the conference's own descriptor (settings.public_record) or its delivery mode. */
  eventKind: string;
  /** Where, for in-person and hybrid events ("" when online only). */
  place: string;
  /** How papers were reviewed, as the organizer set it (default "peer review"). */
  reviewProcess: string;
  referenceId: string;
  dateOfIssue: string;
  authorName: string;
  authorInstitution: string;
  authorCountry: string;
  coauthorsText: string;
  paperTitle: string;
  trackName: string;
  bodyParagraphs: string[];
  notesText: string;
  verificationUrl: string;
  generalChairName: string;
  generalChairTitle: string;
  generalChairAffiliation: string;
  generalChairSignature?: string;
  generalChairSignatureStyle: "classic" | "calligraphy" | "executive";
  tpcChairName: string;
  tpcChairTitle: string;
  tpcChairAffiliation: string;
  tpcChairSignature?: string;
  tpcChairSignatureStyle: "classic" | "calligraphy" | "executive";
  sealTitle: string;
  sealSubtext: string;
  sealImage?: string;
  sealStyle: "classic_gold" | "academic_crest" | "modern_verified";
  deliveryMode: "physical" | "virtual" | "hybrid";
  presentationModality: "virtual" | "in_person" | "hybrid";
  isVirtual: boolean;
  doiString: string;
  sessionDuration: string;
  archivalText: string;
  typographyScale: TypographyScale;
  digitalRoomAssignment: string;
  presentationWindow: string;
  consularAuthorityText: string;
  nonRemunerationText: string;
  financialClauseText: string;
  annexureOralDuration: string;
  annexureAspectRatio: string;
  annexureProceedingsFormat: string;
  annexureVirtualPlatform: string;
  annexureCopeStatement: string;
  defaultFormat: AcceptanceLetterFormat;
};

/**
 * Resolves whether to render a 1-page compact credential or a 2-page complete dossier.
 */
export function resolveLetterFormat(
  formatOverride?: AcceptanceLetterFormat | null,
  configuredDefault?: AcceptanceLetterFormat,
  isVirtual?: boolean
): "single_page_compact" | "two_page_dossier" {
  const chosen = formatOverride || configuredDefault || "auto";
  if (chosen === "single_page_compact") return "single_page_compact";
  if (chosen === "two_page_dossier") return "two_page_dossier";
  // Auto routing: Virtual presentations get 1-page compact credential; in-person/hybrid get 2-page dossier
  return isVirtual ? "single_page_compact" : "two_page_dossier";
}

/**
 * Sanitizes verification origin to guarantee official canonical domain on verified credentials.
 */
export function getCanonicalVerificationOrigin(origin?: string): string {
  if (!origin || origin.includes("vercel.app") || origin.includes("localhost") || origin.includes("127.0.0.1")) {
    return "https://app.scholarvault.in";
  }
  return origin.replace(/\/+$/, "");
}

/**
 * Resolves dynamic placeholders in the body template and creates normalized letter data.
 */
export function buildAcceptanceLetterData(
  submission: any,
  edition: any,
  customConfig?: Partial<AcceptanceLetterSettings> | null,
  origin = "https://app.scholarvault.in",
  preloadedAssets?: PreloadedAcceptanceLetterAssets
): AcceptanceLetterData {
  const settings: AcceptanceLetterSettings = {
    ...DEFAULT_LETTER_SETTINGS,
    ...(edition?.settings?.acceptance_letter || {}),
    ...(customConfig || {}),
    ...(preloadedAssets?.sealImage ? { seal_image: preloadedAssets.sealImage } : {}),
    ...(preloadedAssets?.generalChairSignature ? { general_chair_signature: preloadedAssets.generalChairSignature } : {}),
    ...(preloadedAssets?.tpcChairSignature ? { tpc_chair_signature: preloadedAssets.tpcChairSignature } : {}),
    ...(preloadedAssets?.conferenceLogo ? { conference_logo: preloadedAssets.conferenceLogo } : {}),
  };

  const authors = Array.isArray(submission?.authors) ? submission.authors : [];
  const primaryAuthor =
    authors.find((a: any) => a.is_corresponding) ||
    authors[0] ||
    submission?.custom_answers?.public_form_contact ||
    {};

  const authorName =
    primaryAuthor?.name ||
    submission?.custom_answers?.author_name ||
    "Author";

  const authorInstitution =
    primaryAuthor?.institution ||
    submission?.custom_answers?.author_institution ||
    ""; // No placeholder institution on an official letter (port fix, 12 Dec 2026).

  const authorCountry =
    primaryAuthor?.country ||
    submission?.custom_answers?.author_country ||
    "";

  // Port fix (16 Dec 2026): compare the author itself, not the email; co-authors without an email were dropped.
  const coauthorList = authors
    .filter((a: any) => a !== primaryAuthor && !(a.email && primaryAuthor?.email && a.email === primaryAuthor.email))
    .map((a: any) => `${a.name}${a.institution ? ` (${a.institution})` : ""}`);

  // Port fix (16 Dec 2026): the submit form keeps co-authors typed in as custom_answers.coauthors
  // ("Name (Institution), Name (Institution)"); only public_form_contact.coauthors_text was read, so they never
  // reached the letter. Also tidies "a,b" into "a; b".
  const typedCoauthors = String(submission?.custom_answers?.coauthors ?? "")
    .split(/[,;\n]+(?![^(]*\))/)
    .map((x: string) => x.trim().replace(/\s*\(\s*/, " (").replace(/\s*\)\s*$/, ")"))
    .filter((x: string) => x.length > 1 && !authors.some((a: any) => String(a.name).toLowerCase() === x.replace(/\s*\(.*\)\s*$/, "").toLowerCase()))
    .join("; ");
  const coauthorsText =
    coauthorList.length > 0
      ? coauthorList.join("; ")
      : submission?.custom_answers?.public_form_contact?.coauthors_text || typedCoauthors || "";

  const paperTitle = submission?.title || "Submitted Manuscript";
  const trackName = submission?.track?.name || (typeof submission?.track === "string" ? submission.track : "Thematic Research Track");
  // Port fix (16 Dec 2026): everything below comes from the conference record; no built-in conference.
  const conferenceName = edition?.name || "Conference";
  const conferenceShortName = edition?.short_name || edition?.series?.acronym || conferenceName;

  let conferenceDates = "";
  if (edition?.starts_at) {
    const start = new Date(edition.starts_at);
    const end = edition.ends_at ? new Date(edition.ends_at) : start;
    if (start.toDateString() === end.toDateString()) {
      conferenceDates = start.toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
      });
    } else if (
      start.getMonth() === end.getMonth() &&
      start.getFullYear() === end.getFullYear()
    ) {
      conferenceDates = `${start.toLocaleDateString("en-US", {
        month: "long",
      })} ${start.getDate()}–${end.getDate()}, ${start.getFullYear()}`;
    } else {
      conferenceDates = `${start.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      })} – ${end.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })}`;
    }
  }

  const referenceId = submission?.submission_number || "";
  const issueDate = new Date(submission?.acceptance_letter_issue_at || Date.now());
  const dateOfIssue = (Number.isFinite(issueDate.getTime()) ? issueDate : new Date()).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });

  // Determine conference edition delivery mode
  const deliveryMode: "physical" | "virtual" | "hybrid" =
    edition?.delivery_mode === "virtual"
      ? "virtual"
      : edition?.delivery_mode === "physical" || edition?.delivery_mode === "in_person"
        ? "physical"
        : "hybrid";

  // The kind of event, as the conference describes itself ("International Virtual Conference"), else its mode.
  // The organizer's venue line counts when it names the kind of event (worker/records.ts uses the same rule).
  const venueLine = String(settings.venue_details || "").trim();
  const venueIsKind = /\b(conference|summit|symposium|workshop|congress)\b/i.test(venueLine) && venueLine.length <= 60;
  const descriptor = String(edition?.settings?.public_record?.descriptor ?? "").trim() || (venueIsKind ? venueLine : "");
  const eventKind =
    descriptor ||
    (deliveryMode === "virtual" ? "Virtual Conference" : deliveryMode === "physical" ? "In-person Conference" : "Hybrid Conference");
  // Where it happens: the organizer's venue line, else the conference's own place; online-only events have none.
  const ownPlace = [edition?.venue_name, edition?.city && !/^online$/i.test(edition.city) ? edition.city : "", edition?.country]
    .filter(Boolean)
    .join(", ");
  const place = deliveryMode === "virtual" ? "" : String((venueIsKind ? "" : venueLine) || ownPlace || "").trim();
  const venueDetails = deliveryMode === "virtual" ? eventKind : [place, deliveryMode === "hybrid" ? "and online" : ""].filter(Boolean).join(" ") || eventKind;
  const reviewProcess = String((settings as any).review_process || "peer review").trim();

  // Determine presentation modality
  const rawModality =
    submission?.registration?.participation_mode ||
    submission?.presentation_modality ||
    submission?.custom_answers?.presentation_modality ||
    submission?.custom_answers?.participation_mode ||
    submission?.custom_answers?.presentation_mode ||
    submission?.modality ||
    (deliveryMode === "virtual" ? "virtual" : deliveryMode === "physical" ? "in_person" : "hybrid");

  const normalizedModality = String(rawModality).toLowerCase();
  const presentationModality: "virtual" | "in_person" | "hybrid" =
    normalizedModality.includes("virtual") || normalizedModality.includes("online")
      ? "virtual"
      : normalizedModality.includes("physical") ||
        normalizedModality.includes("person") ||
        normalizedModality.includes("in-person")
        ? "in_person"
        : deliveryMode === "virtual"
          ? "virtual"
          : deliveryMode === "physical"
            ? "in_person"
            : "hybrid";

  const isVirtual = presentationModality === "virtual" || deliveryMode === "virtual";

  // Placeholder replacements
  const rawBody = settings.body_template || DEFAULT_LETTER_SETTINGS.body_template || "";
  const replacedBody = rawBody
    .replaceAll("{{author_name}}", authorName)
    .replaceAll("{{paper_title}}", paperTitle)
    .replaceAll("{{track}}", trackName)
    .replaceAll("{{conference_date}}", conferenceDates)
    .replaceAll("{{conference_name}}", conferenceName)
    .replaceAll("{{conference_short_name}}", conferenceShortName)
    .replaceAll("{{submission_number}}", referenceId)
    .replaceAll("{{venue}}", venueDetails)
    .replaceAll("{{event_kind_article}}", /^[aeiou]/i.test(eventKind) ? "an" : "a")
    .replaceAll("{{event_kind}}", eventKind)
    .replaceAll("{{review_process}}", reviewProcess);

  const bodyParagraphs = replacedBody.split("\n\n").map((p) => p.trim()).filter(Boolean);

  const canonicalOrigin = getCanonicalVerificationOrigin(origin);
  const conferenceSlug = edition?.slug || "";
  const verificationUrl = `${canonicalOrigin}/conference/${conferenceSlug}/submission/${encodeURIComponent(referenceId)}`;

  const cleanRef = referenceId.replace(/[^A-Za-z0-9]/g, "").toLowerCase();
  const sessionDuration = settings.session_duration || DEFAULT_LETTER_SETTINGS.session_duration!;
  const archivalText = settings.archival_text || DEFAULT_LETTER_SETTINGS.archival_text!;
  const typographyScale: TypographyScale = (settings.typography_scale || DEFAULT_LETTER_SETTINGS.typography_scale || "prominent") as TypographyScale;
  const doiString = `10.5555/${conferenceSlug}.${cleanRef}`;
  // Wording fix (12 Dec 2026): sessions run on ScholarVault Virtual Stage; the room link arrives before the day.
  const digitalRoomAssignment = String((settings as any).virtual_room || "Online. Your session link is sent before the conference day.");
  const presentationWindow = `${conferenceDates} — ${sessionDuration}`;

  return {
    conferenceLogo:
      settings.conference_logo ||
      edition?.settings?.acceptance_letter?.conference_logo ||
      edition?.settings?.conference_logo ||
      edition?.logo_url ||
      undefined,
    conferenceName,
    conferenceShortName,
    conferenceSlug,
    conferenceDates,
    accentRgb: hexRgb(settings.accent_color),
    venueDetails,
    eventKind,
    place,
    reviewProcess,
    referenceId,
    dateOfIssue,
    authorName,
    authorInstitution,
    authorCountry,
    coauthorsText,
    paperTitle,
    trackName,
    bodyParagraphs,
    notesText: settings.custom_notes || DEFAULT_LETTER_SETTINGS.custom_notes || "",
    verificationUrl,
    generalChairName: settings.general_chair_name || "",
    generalChairTitle: settings.general_chair_title || DEFAULT_LETTER_SETTINGS.general_chair_title!,
    generalChairAffiliation: settings.general_chair_affiliation || "",
    generalChairSignature: settings.general_chair_signature,
    generalChairSignatureStyle: settings.general_chair_signature_style || "classic",
    tpcChairName: settings.tpc_chair_name || "",
    tpcChairTitle: settings.tpc_chair_title || DEFAULT_LETTER_SETTINGS.tpc_chair_title!,
    tpcChairAffiliation: settings.tpc_chair_affiliation || "",
    tpcChairSignature: settings.tpc_chair_signature,
    tpcChairSignatureStyle: settings.tpc_chair_signature_style || "classic",
    sealTitle: settings.seal_title || DEFAULT_LETTER_SETTINGS.seal_title!,
    sealSubtext: settings.seal_subtext || DEFAULT_LETTER_SETTINGS.seal_subtext!,
    sealImage: settings.seal_image,
    sealStyle: settings.seal_style || "classic_gold",
    deliveryMode,
    presentationModality,
    isVirtual,
    doiString,
    sessionDuration,
    archivalText,
    typographyScale,
    digitalRoomAssignment,
    presentationWindow,
    consularAuthorityText: settings.consular_authority_text || DEFAULT_LETTER_SETTINGS.consular_authority_text!,
    nonRemunerationText: settings.non_remuneration_text || DEFAULT_LETTER_SETTINGS.non_remuneration_text!,
    financialClauseText: settings.financial_clause_text || DEFAULT_LETTER_SETTINGS.financial_clause_text!,
    annexureOralDuration: settings.annexure_oral_duration || DEFAULT_LETTER_SETTINGS.annexure_oral_duration!,
    annexureAspectRatio: settings.annexure_aspect_ratio || DEFAULT_LETTER_SETTINGS.annexure_aspect_ratio!,
    annexureProceedingsFormat: settings.annexure_proceedings_format || DEFAULT_LETTER_SETTINGS.annexure_proceedings_format!,
    annexureVirtualPlatform: settings.annexure_virtual_platform || DEFAULT_LETTER_SETTINGS.annexure_virtual_platform!,
    annexureCopeStatement: settings.annexure_cope_statement || DEFAULT_LETTER_SETTINGS.annexure_cope_statement!,
    defaultFormat: settings.default_format || "auto",
  };
}

/**
 * ISO/IEC 18004 QR Code Matrix Generator (Nayuki MIT Algorithm)
 * Generates authentic, verifiable QR Code matrices for URL verification.
 */
class QrEcc {
  public static readonly LOW = new QrEcc(0, 1);
  public static readonly MEDIUM = new QrEcc(1, 0);
  public static readonly QUARTILE = new QrEcc(2, 3);
  public static readonly HIGH = new QrEcc(3, 2);
  private constructor(public readonly ordinal: number, public readonly formatBits: number) {}
}

class QrMode {
  public static readonly NUMERIC = new QrMode(1, [10, 12, 14]);
  public static readonly ALPHANUMERIC = new QrMode(2, [9, 11, 13]);
  public static readonly BYTE = new QrMode(4, [8, 16, 16]);
  private constructor(public readonly modeBits: number, private readonly numBitsCharCount: [number, number, number]) {}
  public numCharCountBits(ver: number): number {
    return this.numBitsCharCount[Math.floor((ver + 7) / 17)];
  }
}

function qrAppendBits(val: number, len: number, bb: number[]): void {
  if (len < 0 || len > 31 || val >>> len !== 0) throw new RangeError("Value out of range");
  for (let i = len - 1; i >= 0; i--) bb.push((val >>> i) & 1);
}

function qrGetBit(x: number, i: number): boolean {
  return ((x >>> i) & 1) !== 0;
}

class QrSegment {
  public static readonly ALPHANUMERIC_CHARSET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";
  public constructor(public readonly mode: QrMode, public readonly numChars: number, public readonly bitData: number[]) {
    if (numChars < 0) throw new RangeError("Invalid argument");
  }
  public static makeBytes(data: number[]): QrSegment {
    const bb: number[] = [];
    for (const b of data) qrAppendBits(b, 8, bb);
    return new QrSegment(QrMode.BYTE, data.length, bb);
  }
  public static makeAlphanumeric(text: string): QrSegment {
    const bb: number[] = [];
    let i = 0;
    for (; i + 2 <= text.length; i += 2) {
      let temp = QrSegment.ALPHANUMERIC_CHARSET.indexOf(text.charAt(i)) * 45;
      temp += QrSegment.ALPHANUMERIC_CHARSET.indexOf(text.charAt(i + 1));
      qrAppendBits(temp, 11, bb);
    }
    if (i < text.length) qrAppendBits(QrSegment.ALPHANUMERIC_CHARSET.indexOf(text.charAt(i)), 6, bb);
    return new QrSegment(QrMode.ALPHANUMERIC, text.length, bb);
  }
  public static makeNumeric(digits: string): QrSegment {
    const bb: number[] = [];
    for (let i = 0; i < digits.length; ) {
      const n = Math.min(digits.length - i, 3);
      qrAppendBits(parseInt(digits.substring(i, i + n), 10), n * 3 + 1, bb);
      i += n;
    }
    return new QrSegment(QrMode.NUMERIC, digits.length, bb);
  }
  public static makeSegments(text: string): QrSegment[] {
    if (text === "") return [];
    if (/^[0-9]*$/.test(text)) return [QrSegment.makeNumeric(text)];
    if (/^[A-Z0-9 $%*+.\/:-]*$/.test(text)) return [QrSegment.makeAlphanumeric(text)];
    const encoded = encodeURI(text);
    const bytes: number[] = [];
    for (let i = 0; i < encoded.length; i++) {
      if (encoded.charAt(i) !== "%") bytes.push(encoded.charCodeAt(i));
      else { bytes.push(parseInt(encoded.substring(i + 1, i + 3), 16)); i += 2; }
    }
    return [QrSegment.makeBytes(bytes)];
  }
  public static getTotalBits(segs: QrSegment[], version: number): number {
    let result = 0;
    for (const seg of segs) {
      const ccbits = seg.mode.numCharCountBits(version);
      if (seg.numChars >= 1 << ccbits) return Infinity;
      result += 4 + ccbits + seg.bitData.length;
    }
    return result;
  }
}

class QrCodeGenerator {
  public static readonly MIN_VERSION = 1;
  public static readonly MAX_VERSION = 40;
  public static readonly ECC_CODEWORDS_PER_BLOCK = [
    [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
    [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  ];
  public static readonly NUM_ERROR_CORRECTION_BLOCKS = [
    [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
    [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
    [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
    [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
  ];

  public readonly size: number;
  public readonly modules: boolean[][];
  private isFunction: boolean[][];

  public constructor(public readonly version: number, public readonly errorCorrectionLevel: QrEcc, dataCodewords: number[], mask: number) {
    this.size = version * 4 + 17;
    this.modules = Array.from({ length: this.size }, () => Array(this.size).fill(false));
    this.isFunction = Array.from({ length: this.size }, () => Array(this.size).fill(false));

    this.drawFunctionPatterns();
    const allCodewords = this.addEccAndInterleave(dataCodewords);
    this.drawCodewords(allCodewords);

    if (mask === -1) {
      let minPenalty = 1e9;
      for (let i = 0; i < 8; i++) {
        this.applyMask(i);
        this.drawFormatBits(i);
        const penalty = this.getPenaltyScore();
        if (penalty < minPenalty) {
          mask = i;
          minPenalty = penalty;
        }
        this.applyMask(i);
      }
    }
    this.applyMask(mask);
    this.drawFormatBits(mask);
    this.isFunction = [];
  }

  public static encodeText(text: string, ecl = QrEcc.MEDIUM): boolean[][] {
    const segs = QrSegment.makeSegments(text);
    let version = 1;
    for (; version <= 40; version++) {
      const dataCapacityBits = (Math.floor(QrCodeGenerator.getNumRawDataModules(version) / 8) -
        QrCodeGenerator.ECC_CODEWORDS_PER_BLOCK[ecl.ordinal][version] *
        QrCodeGenerator.NUM_ERROR_CORRECTION_BLOCKS[ecl.ordinal][version]) * 8;
      const usedBits = QrSegment.getTotalBits(segs, version);
      if (usedBits <= dataCapacityBits) break;
    }
    if (version > 40) version = 40;

    const bb: number[] = [];
    for (const seg of segs) {
      qrAppendBits(seg.mode.modeBits, 4, bb);
      qrAppendBits(seg.numChars, seg.mode.numCharCountBits(version), bb);
      for (const b of seg.bitData) bb.push(b);
    }
    const dataCapacityBits = (Math.floor(QrCodeGenerator.getNumRawDataModules(version) / 8) -
      QrCodeGenerator.ECC_CODEWORDS_PER_BLOCK[ecl.ordinal][version] *
      QrCodeGenerator.NUM_ERROR_CORRECTION_BLOCKS[ecl.ordinal][version]) * 8;
    qrAppendBits(0, Math.min(4, dataCapacityBits - bb.length), bb);
    qrAppendBits(0, (8 - (bb.length % 8)) % 8, bb);
    for (let padByte = 236; bb.length < dataCapacityBits; padByte ^= 236 ^ 17) {
      qrAppendBits(padByte, 8, bb);
    }
    const dataCodewords: number[] = Array(bb.length >>> 3).fill(0);
    bb.forEach((b, i) => (dataCodewords[i >>> 3] |= b << (7 - (i & 7))));

    const qr = new QrCodeGenerator(version, ecl, dataCodewords, -1);
    return qr.modules;
  }

  private drawFunctionPatterns(): void {
    for (let i = 0; i < this.size; i++) {
      this.setFunctionModule(6, i, i % 2 === 0);
      this.setFunctionModule(i, 6, i % 2 === 0);
    }
    this.drawFinderPattern(3, 3);
    this.drawFinderPattern(this.size - 4, 3);
    this.drawFinderPattern(3, this.size - 4);
    const alignPos = this.getAlignmentPatternPositions();
    for (let i = 0; i < alignPos.length; i++) {
      for (let j = 0; j < alignPos.length; j++) {
        if (!((i === 0 && j === 0) || (i === 0 && j === alignPos.length - 1) || (i === alignPos.length - 1 && j === 0))) {
          this.drawAlignmentPattern(alignPos[i], alignPos[j]);
        }
      }
    }
    this.drawFormatBits(0);
    if (this.version >= 7) this.drawVersion();
  }

  private drawFormatBits(mask: number): void {
    const data = (this.errorCorrectionLevel.formatBits << 3) | mask;
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 1335);
    const bits = ((data << 10) | rem) ^ 21522;
    for (let i = 0; i <= 5; i++) this.setFunctionModule(8, i, qrGetBit(bits, i));
    this.setFunctionModule(8, 7, qrGetBit(bits, 6));
    this.setFunctionModule(8, 8, qrGetBit(bits, 7));
    this.setFunctionModule(7, 8, qrGetBit(bits, 8));
    for (let i = 9; i < 15; i++) this.setFunctionModule(14 - i, 8, qrGetBit(bits, i));
    for (let i = 0; i < 8; i++) this.setFunctionModule(this.size - 1 - i, 8, qrGetBit(bits, i));
    for (let i = 8; i < 15; i++) this.setFunctionModule(8, this.size - 15 + i, qrGetBit(bits, i));
    this.setFunctionModule(8, this.size - 8, true);
  }

  private drawVersion(): void {
    let rem = this.version;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 7973);
    const bits = (this.version << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const color = qrGetBit(bits, i);
      const a = this.size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      this.setFunctionModule(a, b, color);
      this.setFunctionModule(b, a, color);
    }
  }

  private drawFinderPattern(x: number, y: number): void {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        const xx = x + dx;
        const yy = y + dy;
        if (xx >= 0 && xx < this.size && yy >= 0 && yy < this.size) {
          this.setFunctionModule(xx, yy, dist !== 2 && dist !== 4);
        }
      }
    }
  }

  private drawAlignmentPattern(x: number, y: number): void {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        this.setFunctionModule(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }
    }
  }

  private setFunctionModule(x: number, y: number, isDark: boolean): void {
    this.modules[y][x] = isDark;
    this.isFunction[y][x] = true;
  }

  private addEccAndInterleave(data: number[]): number[] {
    const ver = this.version;
    const ecl = this.errorCorrectionLevel;
    const numBlocks = QrCodeGenerator.NUM_ERROR_CORRECTION_BLOCKS[ecl.ordinal][ver];
    const blockEccLen = QrCodeGenerator.ECC_CODEWORDS_PER_BLOCK[ecl.ordinal][ver];
    const rawCodewords = Math.floor(QrCodeGenerator.getNumRawDataModules(ver) / 8);
    const numShortBlocks = numBlocks - (rawCodewords % numBlocks);
    const shortBlockLen = Math.floor(rawCodewords / numBlocks);

    const blocks: number[][] = [];
    const rsDiv = QrCodeGenerator.reedSolomonComputeDivisor(blockEccLen);
    for (let i = 0, k = 0; i < numBlocks; i++) {
      const dat = data.slice(k, k + shortBlockLen - blockEccLen + (i >= numShortBlocks ? 1 : 0));
      k += dat.length;
      const ecc = QrCodeGenerator.reedSolomonComputeRemainder(dat, rsDiv);
      // Pad short blocks so interleaving skips padding, not an error-correction byte.
      if (i < numShortBlocks) dat.push(0);
      blocks.push(dat.concat(ecc));
    }

    const result: number[] = [];
    for (let i = 0; i < blocks[0].length; i++) {
      blocks.forEach((b, j) => {
        if (i !== shortBlockLen - blockEccLen || j >= numShortBlocks) result.push(b[i]);
      });
    }
    return result;
  }

  private drawCodewords(data: number[]): void {
    let i = 0;
    for (let right = this.size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < this.size; vert++) {
        for (let j = 0; j < 2; j++) {
          const x = right - j;
          const upward = ((right + 1) & 2) === 0;
          const y = upward ? this.size - 1 - vert : vert;
          if (!this.isFunction[y][x] && i < data.length * 8) {
            this.modules[y][x] = qrGetBit(data[i >>> 3], 7 - (i & 7));
            i++;
          }
        }
      }
    }
  }

  private applyMask(mask: number): void {
    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < this.size; x++) {
        let invert: boolean;
        switch (mask) {
          case 0: invert = (x + y) % 2 === 0; break;
          case 1: invert = y % 2 === 0; break;
          case 2: invert = x % 3 === 0; break;
          case 3: invert = (x + y) % 3 === 0; break;
          case 4: invert = (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; break;
          case 5: invert = ((x * y) % 2) + ((x * y) % 3) === 0; break;
          case 6: invert = (((x * y) % 2) + ((x * y) % 3)) % 2 === 0; break;
          case 7: invert = (((x + y) % 2) + ((x * y) % 3)) % 2 === 0; break;
          default: throw new Error("Unreachable");
        }
        if (!this.isFunction[y][x] && invert) this.modules[y][x] = !this.modules[y][x];
      }
    }
  }

  private getPenaltyScore(): number {
    let result = 0;
    for (let y = 0; y < this.size; y++) {
      let runColor = false;
      let runX = 0;
      for (let x = 0; x < this.size; x++) {
        if (this.modules[y][x] === runColor) {
          runX++;
          if (runX === 5) result += 3;
          else if (runX > 5) result++;
        } else {
          runColor = this.modules[y][x];
          runX = 1;
        }
      }
    }
    for (let x = 0; x < this.size; x++) {
      let runColor = false;
      let runY = 0;
      for (let y = 0; y < this.size; y++) {
        if (this.modules[y][x] === runColor) {
          runY++;
          if (runY === 5) result += 3;
          else if (runY > 5) result++;
        } else {
          runColor = this.modules[y][x];
          runY = 1;
        }
      }
    }
    return result;
  }

  private getAlignmentPatternPositions(): number[] {
    if (this.version === 1) return [];
    const numAlign = Math.floor(this.version / 7) + 2;
    const step = this.version === 32 ? 26 : Math.ceil((this.version * 4 + 4) / (numAlign * 2 - 2)) * 2;
    const result: number[] = [6];
    for (let pos = this.size - 7; result.length < numAlign; pos -= step) result.splice(1, 0, pos);
    return result;
  }

  private static getNumRawDataModules(ver: number): number {
    let result = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
      const numAlign = Math.floor(ver / 7) + 2;
      result -= (25 * numAlign - 10) * numAlign - 55;
      if (ver >= 7) result -= 36;
    }
    return result;
  }

  private static reedSolomonComputeDivisor(degree: number): number[] {
    const result: number[] = Array(degree).fill(0);
    result[degree - 1] = 1;
    let root = 1;
    for (let i = 0; i < degree; i++) {
      for (let j = 0; j < degree; j++) {
        result[j] = QrCodeGenerator.gmult(result[j], root);
        if (j + 1 < degree) result[j] ^= result[j + 1];
      }
      root = QrCodeGenerator.gmult(root, 0x02);
    }
    return result;
  }

  private static reedSolomonComputeRemainder(data: number[], divisor: number[]): number[] {
    const result: number[] = Array(divisor.length).fill(0);
    for (const b of data) {
      const factor = b ^ (result.shift() as number);
      result.push(0);
      divisor.forEach((coef, i) => (result[i] ^= QrCodeGenerator.gmult(coef, factor)));
    }
    return result;
  }

  private static gmult(x: number, y: number): number {
    let z = 0;
    for (let i = 7; i >= 0; i--) {
      z = (z << 1) ^ ((z >>> 7) * 285);
      z ^= ((y >>> i) & 1) * x;
    }
    return z;
  }
}

/**
 * Generates an authentic, standard ISO/IEC 18004 QR Code matrix representation for URL verification.
 */
function drawQRCode(doc: jsPDF, x: number, y: number, size: number, payload: string) {
  doc.setFillColor(255, 255, 255);
  doc.rect(x, y, size, size, "F");

  try {
    const matrix = QrCodeGenerator.encodeText(payload, QrEcc.MEDIUM);
    const N = matrix.length;
    const QUIET_ZONE = 4;
    const totalGrid = N + QUIET_ZONE * 2;
    const step = size / totalGrid;
    const startX = x + QUIET_ZONE * step;
    const startY = y + QUIET_ZONE * step;

    doc.setFillColor(0, 0, 0);
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        if (matrix[r][c]) {
          doc.rect(startX + c * step, startY + r * step, step * 1.01, step * 1.01, "F");
        }
      }
    }
  } catch {
    doc.setTextColor(15, 23, 42);
    doc.setFont("courier", "bold");
    doc.setFontSize(5);
    doc.text("SCAN FOR VERIFICATION", x + size / 2, y + size / 2, { align: "center" });
  }
}

/**
 * Draws an official circular academic seal stamp.
 */
function drawOfficialSeal(
  doc: jsPDF,
  cx: number,
  cy: number,
  radius: number,
  title: string,
  subtext: string,
  sealImage?: string,
  sealStyle: "classic_gold" | "academic_crest" | "modern_verified" = "classic_gold"
) {
  // Port fix (16 Dec 2026): only a seal the organizer uploaded is printed; no stand-in seal is drawn.
  if (!sealImage || !sealImage.startsWith("data:image/")) return;
  void sealStyle;
  {
    try {
      const format = sealImage.includes("image/jpeg") || sealImage.includes("image/jpg") ? "JPEG" : "PNG";
      doc.addImage(sealImage, format, cx - radius, cy - radius, radius * 2, radius * 2, undefined, "FAST");
      if (title) {
        doc.setFont("helvetica", "bold");
        doc.setFontSize(5);
        doc.setTextColor(15, 23, 42);
        doc.text(title.toUpperCase(), cx, cy + radius + 3, { align: "center" });
      }
      return;
    } catch (sealErr) {
      console.warn("[AcceptanceLetterEngine] Failed to add the uploaded seal image:", sealErr);
    }
  }
}

/**
 * Draws an elegant signature stroke or renders custom signature image for academic leadership.
 */
function drawChairSignature(
  doc: jsPDF,
  x: number,
  y: number,
  name: string,
  customSignature?: string,
  style: "classic" | "calligraphy" | "executive" = "classic"
) {
  // No named signatory, no drawn signature: never a squiggle above an empty line (port fix, 12 Dec 2026).
  if (!name) return;
  if (customSignature && customSignature.startsWith("data:image/")) {
    try {
      const format = customSignature.includes("image/jpeg") || customSignature.includes("image/jpg") ? "JPEG" : "PNG";
      doc.addImage(customSignature, format, x, y - 8, 42, 12, undefined, "FAST");
      return;
    } catch (sigErr) {
      console.warn(`[AcceptanceLetterEngine] Failed to add signature for ${name}:`, sigErr);
    }
  }
  // Port fix (16 Dec 2026): no invented signature stroke; without the organizer's own signature, a line to sign on.
  void style;
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.3);
  doc.line(x - 2, y + 2.5, x + 46, y + 2.5);
}

/**
 * Renders the top ribbon and official letterhead across both Mode A and Mode B pages.
 */
function drawPageHeader(
  doc: jsPDF,
  data: AcceptanceLetterData,
  options: {
    pageNumber: number;
    totalPages: number;
    isAnnexure?: boolean;
  }
): number {
  const PAGE_WIDTH = 210;
  const MARGIN_LEFT = 18;
  const MARGIN_RIGHT = 192;
  const refBoxX = 138;
  const refBoxWidth = 54;
  const titleStartX = MARGIN_LEFT + 15;
  const maxHeaderWidth = refBoxX - titleStartX - 2;

  // Top elegant header ribbon
  doc.setFillColor(15, 23, 42); // Navy
  doc.rect(0, 0, PAGE_WIDTH, 6.5, "F");

  doc.setFillColor(...acc(218, 165, 32)); // Gold
  doc.rect(0, 6.5, PAGE_WIDTH, 1.8, "F");

  let currentY = 15;

  // Emblem / Logo
  let logoRendered = false;
  if (data.conferenceLogo && (data.conferenceLogo.startsWith("data:image/") || data.conferenceLogo.startsWith("http"))) {
    try {
      const format = data.conferenceLogo.includes("image/jpeg") || data.conferenceLogo.includes("image/jpg") ? "JPEG" : "PNG";
      doc.addImage(data.conferenceLogo, format, MARGIN_LEFT, currentY - 1, 12.5, 12.5, undefined, "FAST");
      logoRendered = true;
    } catch (logoErr) {
      console.warn("[AcceptanceLetterEngine] Failed to add conference logo, falling back to default mark:", logoErr);
      logoRendered = false;
    }
  }

  if (!logoRendered) {
    doc.setFillColor(15, 23, 42);
    doc.roundedRect(MARGIN_LEFT, currentY, 10.5, 12, 1.5, 1.5, "F");
    doc.setFillColor(...acc(218, 165, 32));
    doc.roundedRect(MARGIN_LEFT + 1.2, currentY + 1.2, 8.1, 9.6, 1, 1, "F");
    doc.setTextColor(15, 23, 42);
    doc.setFont("times", "bold");
    doc.setFontSize(8.5);
    doc.text("SV", MARGIN_LEFT + 5.25, currentY + 7.5, { align: "center" });
  }

  // Tagline
  doc.setTextColor(...acc(180, 140, 50));
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.2);
  const tagline = options.isAnnexure
    ? "SCHOLARVAULT CONFERENCES · TECHNICAL ANNEXURE & COMPLIANCE DOSSIER"
    : "SCHOLARVAULT CONFERENCES · OFFICIAL SCIENTIFIC PROCEEDINGS";
  doc.text(tagline, titleStartX, currentY + 2);

  // Conference Header Title with dynamic wrap
  doc.setTextColor(15, 23, 42);
  doc.setFont("times", "bold");
  const titleFontSize = data.conferenceName.length > 55 ? 10.5 : 11.5;
  doc.setFontSize(titleFontSize);
  const confTitleLines = doc.splitTextToSize(data.conferenceName, maxHeaderWidth);
  const titleLineHeight = titleFontSize * 0.36;
  doc.text(confTitleLines, titleStartX, currentY + 6.5);

  const afterTitleY = currentY + 6.5 + (confTitleLines.length - 1) * titleLineHeight + 4.5;

  // Subtitle
  doc.setTextColor(100, 116, 139);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  const subtitleRaw = [data.conferenceDates, data.eventKind, data.place].filter(Boolean).join("  |  ");
  const subtitleLines = doc.splitTextToSize(subtitleRaw, maxHeaderWidth);
  doc.text(subtitleLines, titleStartX, afterTitleY);

  const textBottomY = afterTitleY + (subtitleLines.length - 1) * 3 + 2;

  // Right side: Reference Box
  const refBoxHeight = 14;
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(refBoxX, currentY - 1, refBoxWidth, refBoxHeight, 1.5, 1.5, "F");
  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.25);
  doc.roundedRect(refBoxX, currentY - 1, refBoxWidth, refBoxHeight, 1.5, 1.5, "S");

  doc.setTextColor(...acc(180, 140, 50));
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6);
  doc.text(options.isAnnexure ? "ANNEXURE REF" : "REFERENCE ID", refBoxX + 3, currentY + 3);
  doc.setTextColor(15, 23, 42);
  doc.setFont("courier", "bold");
  doc.setFontSize(8.5);
  doc.text(data.referenceId, refBoxX + 3, currentY + 7);

  doc.setTextColor(100, 116, 139);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.5);
  const pageLabel = options.totalPages > 1 ? `PAGE ${options.pageNumber} OF ${options.totalPages} · ` : "";
  doc.text(`${pageLabel}ISSUED: ${data.dateOfIssue}`, refBoxX + 3, currentY + 11);

  // Horizontal divider rule
  const headerContentBottom = Math.max(textBottomY, currentY - 1 + refBoxHeight, currentY + 13.5);
  currentY = headerContentBottom + 3.5;

  doc.setDrawColor(...acc(218, 165, 32));
  doc.setLineWidth(0.4);
  doc.line(MARGIN_LEFT, currentY, MARGIN_RIGHT, currentY);

  return currentY;
}

/**
 * Draws the Accepted Manuscript Title Box with DYNAMIC HEIGHT BUDGETING.
 * Guarantees zero text truncation regardless of title length.
 */
function drawAcceptedTitleBox(
  doc: jsPDF,
  paperTitle: string,
  startY: number,
  contentWidth: number,
  marginLeft: number,
  scale: TypographyScale = "prominent"
): number {
  const isProminent = scale === "prominent";
  const isCompact = scale === "compact";
  const titleFontSize = isProminent ? 10.5 : isCompact ? 8.5 : 9.5;
  const titleLineHeight = isProminent ? 4.8 : isCompact ? 3.8 : 4.2;
  const titleLabelSize = isProminent ? 7.0 : isCompact ? 6.0 : 6.5;

  const titleBoxPaddingTop = isProminent ? 4.0 : 3.5;
  const titleBoxPaddingBottom = isProminent ? 3.5 : 3.0;
  const titleLabelHeight = isProminent ? 4.5 : 4.0;

  doc.setFont("times", "bold");
  doc.setFontSize(titleFontSize);
  const titleLines = doc.splitTextToSize(`"${paperTitle}"`, contentWidth - 12);
  const titleBoxHeight = Math.max(14, titleBoxPaddingTop + titleLabelHeight + titleLines.length * titleLineHeight + titleBoxPaddingBottom);

  doc.setFillColor(248, 250, 252);
  doc.roundedRect(marginLeft, startY, contentWidth, titleBoxHeight, 2, 2, "F");
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(marginLeft, startY, contentWidth, titleBoxHeight, 2, 2, "S");

  // Title accent bar
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(marginLeft, startY, 2.5, titleBoxHeight, 1, 1, "F");

  doc.setTextColor(100, 116, 139);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(titleLabelSize);
  doc.text("ACCEPTED MANUSCRIPT TITLE:", marginLeft + 6, startY + titleBoxPaddingTop + 2.5);

  doc.setTextColor(15, 23, 42);
  doc.setFont("times", "bold");
  doc.setFontSize(titleFontSize);
  doc.text(titleLines, marginLeft + 6, startY + titleBoxPaddingTop + titleLabelHeight + 3.2);

  return startY + titleBoxHeight + (isProminent ? 7.5 : 7.0);
}

/**
 * Draws the Addressee block.
 */
function drawAddresseeBlock(
  doc: jsPDF,
  data: AcceptanceLetterData,
  startY: number,
  contentWidth: number,
  marginLeft: number,
  scale: TypographyScale = "prominent"
): number {
  const isProminent = scale === "prominent";
  const isCompact = scale === "compact";
  const labelSize = isProminent ? 7.2 : isCompact ? 6.0 : 6.5;
  const authorSize = isProminent ? 11.5 : isCompact ? 9.0 : 9.5;
  const affilSize = isProminent ? 9.0 : isCompact ? 7.5 : 8.0;

  let currentY = startY;
  doc.setTextColor(...acc(180, 140, 50));
  doc.setFont("helvetica", "bold");
  doc.setFontSize(labelSize);
  doc.text("TO THE CORRESPONDING AUTHOR AND CO-AUTHORS", marginLeft, currentY);

  currentY += isProminent ? 6.2 : 5.8;
  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(authorSize);
  doc.text(data.authorName, marginLeft, currentY);

  currentY += isProminent ? 4.8 : 4.0;
  doc.setTextColor(71, 85, 105);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(affilSize);
  const affilLine = [data.authorInstitution, data.authorCountry].filter(Boolean).join(", ");
  const affilWrapped = affilLine ? doc.splitTextToSize(affilLine, contentWidth) : [""];
  if (affilLine) doc.text(affilWrapped, marginLeft, currentY);
  currentY += (affilWrapped.length - 1) * (isProminent ? 3.8 : 3.2);

  if (data.coauthorsText) {
    currentY += isProminent ? 4.5 : 3.8;
    doc.setFontSize(isProminent ? 8.0 : 7.2);
    doc.setTextColor(100, 116, 139);
    const coauthorsWrapped = doc.splitTextToSize(`Co-Author(s): ${data.coauthorsText}`, contentWidth);
    doc.text(coauthorsWrapped, marginLeft, currentY);
    currentY += (coauthorsWrapped.length - 1) * (isProminent ? 3.5 : 3.2);
  }

  return currentY + (isProminent ? 5.4 : 4.8);
}

/**
 * Draws the Signatures and Official Seal section cleanly at Y = 226mm.
 */
function drawSignatureBlock(doc: jsPDF, data: AcceptanceLetterData, sigSectionY = 226): void {
  const MARGIN_LEFT = 18;
  const CONTENT_WIDTH = 174;
  const colLeftX = MARGIN_LEFT + 2;
  const colRightX = 136;
  const sealCenterX = MARGIN_LEFT + CONTENT_WIDTH / 2;

  // Left Column: General Chair
  drawChairSignature(
    doc,
    colLeftX,
    sigSectionY + 6,
    data.generalChairName,
    data.generalChairSignature,
    data.generalChairSignatureStyle
  );
  if (!data.generalChairName && !data.tpcChairName) {
    doc.setTextColor(15, 23, 42);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.text(`Issued by the Organizing Committee, ${data.conferenceName}`, colLeftX, sigSectionY + 12, { maxWidth: 80 });
  }
  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  if (data.generalChairName) doc.text(data.generalChairName, colLeftX, sigSectionY + 12);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);
  doc.setTextColor(...acc(180, 140, 50));
  if (data.generalChairName) doc.text(data.generalChairTitle, colLeftX, sigSectionY + 15.5);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  if (data.generalChairName && data.generalChairAffiliation) doc.text(data.generalChairAffiliation, colLeftX, sigSectionY + 19);

  // Center: Official Conference Seal Stamp
  drawOfficialSeal(
    doc,
    sealCenterX,
    sigSectionY + 10,
    14.5,
    data.sealTitle,
    data.sealSubtext,
    data.sealImage,
    data.sealStyle
  );

  // Right Column: TPC Chair
  drawChairSignature(
    doc,
    colRightX,
    sigSectionY + 6,
    data.tpcChairName,
    data.tpcChairSignature,
    data.tpcChairSignatureStyle
  );
  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  if (data.tpcChairName) doc.text(data.tpcChairName, colRightX, sigSectionY + 12);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7);
  doc.setTextColor(...acc(180, 140, 50));
  if (data.tpcChairName) doc.text(data.tpcChairTitle, colRightX, sigSectionY + 15.5);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  if (data.tpcChairName && data.tpcChairAffiliation) doc.text(data.tpcChairAffiliation, colRightX, sigSectionY + 19);
}

/**
 * Draws the Security QR Code and Sovereign Registry Footer.
 */
function drawSecurityFooter(doc: jsPDF, data: AcceptanceLetterData, pageNumber = 1, totalPages = 1): void {
  const PAGE_WIDTH = 210;
  const MARGIN_LEFT = 18;
  const MARGIN_RIGHT = 192;
  const footerY = 258;

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.25);
  doc.line(MARGIN_LEFT, footerY, MARGIN_RIGHT, footerY);

  const qrSize = 19;
  drawQRCode(doc, MARGIN_LEFT, footerY + 3, qrSize, data.verificationUrl);

  const textStartX = MARGIN_LEFT + qrSize + 4;
  const maxUrlWidth = MARGIN_RIGHT - textStartX;

  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.text("CHECK THIS LETTER", textStartX, footerY + 6.5);

  doc.setTextColor(71, 85, 105);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.5);
  doc.text(
    "Scan the QR code or open the link to see this acceptance on the ScholarVault record.",
    textStartX,
    footerY + 10.5
  );

  doc.setTextColor(...acc(180, 140, 50));
  doc.setFont("courier", "bold");
  doc.setFontSize(6.5);
  const urlLines = doc.splitTextToSize(data.verificationUrl, maxUrlWidth);
  doc.text(urlLines, textStartX, footerY + 14.5);

  const afterUrlY = footerY + 14.5 + (urlLines.length - 1) * 2.8 + 4;

  doc.setTextColor(148, 163, 184);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(5.5);
  doc.text(
    "The record online is the authority: a copy that differs from it is not valid.",
    textStartX,
    afterUrlY
  );

  // Bottom navy footer strip
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 292, PAGE_WIDTH, 5, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.5);
  const pageText = totalPages > 1 ? `  |  PAGE ${pageNumber} OF ${totalPages}` : "";
  doc.text(
    `SCHOLARVAULT ACADEMIC RECORD  |  CONFERENCE EDITION: ${data.conferenceShortName}  |  REF: ${data.referenceId}${pageText}`,
    PAGE_WIDTH / 2,
    295.5,
    { align: "center" }
  );
}

/**
 * Renders Page 2: Technical Annexure with Presenter Technical Readiness,
 * ScholarVault Proceedings formatting (neutral ScholarVault format), Milestone compliance table,
 * and COPE publication ethics governance.
 */
function renderTechnicalAnnexurePage(doc: jsPDF, data: AcceptanceLetterData): void {
  doc.addPage();

  const PAGE_WIDTH = 210;
  const MARGIN_LEFT = 18;
  const MARGIN_RIGHT = 192;
  const CONTENT_WIDTH = MARGIN_RIGHT - MARGIN_LEFT; // 174mm

  let currentY = drawPageHeader(doc, data, {
    pageNumber: 2,
    totalPages: 2,
    isAnnexure: true,
  });

  // Annexure Subject Banner
  currentY += 4;
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(MARGIN_LEFT, currentY, CONTENT_WIDTH, 10.5, 2, 2, "F");
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.roundedRect(MARGIN_LEFT, currentY, CONTENT_WIDTH, 10.5, 2, 2, "S");

  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.text("TECHNICAL ANNEXURE: PRESENTER READINESS & PROCEEDINGS COMPLIANCE", MARGIN_LEFT + CONTENT_WIDTH / 2, currentY + 4.5, {
    align: "center",
  });

  doc.setTextColor(...accDark(120, 95, 30));
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.5);
  doc.text(
    `MANUSCRIPT REF: ${data.referenceId}  |  THEMATIC TRACK: ${data.trackName.toUpperCase()}`,
    MARGIN_LEFT + CONTENT_WIDTH / 2,
    currentY + 8.2,
    { align: "center" }
  );

  currentY += 13.5;

  // SECTION 1: Presenter Technical Readiness & Presentation Standards
  const sec1Height = 33;
  doc.setFillColor(...accTint(254, 252, 243, 0.95));
  doc.roundedRect(MARGIN_LEFT, currentY, CONTENT_WIDTH, sec1Height, 1.5, 1.5, "F");
  doc.setDrawColor(...acc(218, 165, 32));
  doc.setLineWidth(0.3);
  doc.roundedRect(MARGIN_LEFT, currentY, CONTENT_WIDTH, sec1Height, 1.5, 1.5, "S");
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(MARGIN_LEFT, currentY, 2, sec1Height, 1, 1, "F");

  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.text("1. PRESENTER TECHNICAL READINESS & PRESENTATION STANDARDS", MARGIN_LEFT + 5, currentY + 4.5);

  doc.setTextColor(71, 85, 105);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.5);

  const col1X = MARGIN_LEFT + 5;
  const col2X = MARGIN_LEFT + CONTENT_WIDTH / 2 + 3;

  doc.setFont("helvetica", "bold");
  doc.text("• Slide Deck Layout (16:9 Mandatory):", col1X, currentY + 9);
  doc.setFont("helvetica", "normal");
  doc.text("Presentation slides must be formatted in 16:9 widescreen layout (PowerPoint / PDF). Legacy 4:3 is deprecated.", col1X, currentY + 12.5, { maxWidth: CONTENT_WIDTH / 2 - 8 });

  doc.setFont("helvetica", "bold");
  doc.text("• Oral Presentation Window:", col1X, currentY + 19.5);
  doc.setFont("helvetica", "normal");
  doc.text(`${data.annexureOralDuration} Presenters must adhere strictly to the allotted time.`, col1X, currentY + 23, { maxWidth: CONTENT_WIDTH / 2 - 8 });

  doc.setFont("helvetica", "bold");
  doc.text("• Online session & AV setup:", col2X, currentY + 9);
  doc.setFont("helvetica", "normal");
  doc.text(`${data.annexureVirtualPlatform} Ensure dedicated headset and high-definition video camera.`, col2X, currentY + 12.5, { maxWidth: CONTENT_WIDTH / 2 - 8 });

  doc.setFont("helvetica", "bold");
  doc.text("• Pre-Flight Check-In:", col2X, currentY + 19.5);
  doc.setFont("helvetica", "normal");
  doc.text("Join your assigned hall or online room 15 minutes before the session for a screen-sharing test.", col2X, currentY + 23, { maxWidth: CONTENT_WIDTH / 2 - 8 });

  currentY += sec1Height + 3.5;

  // SECTION 2: ScholarVault Standard Proceedings & Final Publication-Ready Manuscript
  const sec2Height = 31;
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(MARGIN_LEFT, currentY, CONTENT_WIDTH, sec2Height, 1.5, 1.5, "F");
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.roundedRect(MARGIN_LEFT, currentY, CONTENT_WIDTH, sec2Height, 1.5, 1.5, "S");
  doc.setFillColor(15, 23, 42);
  doc.roundedRect(MARGIN_LEFT, currentY, 2, sec2Height, 1, 1, "F");

  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.text("2. SCHOLARVAULT PROCEEDINGS & PUBLICATION-READY MANUSCRIPT GUIDELINES", MARGIN_LEFT + 5, currentY + 4.5);

  doc.setTextColor(71, 85, 105);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.5);

  doc.setFont("helvetica", "bold");
  doc.text("• Formatting Standard:", col1X, currentY + 9);
  doc.setFont("helvetica", "normal");
  doc.text("Format to the organizers' proceedings template: two-column layout, vector figures (300+ DPI), standard font sizes.", col1X, currentY + 12.5, { maxWidth: CONTENT_WIDTH / 2 - 8 });

  doc.setFont("helvetica", "bold");
  doc.text("• Proceedings & Archival Registry:", col1X, currentY + 19.5);
  doc.setFont("helvetica", "normal");
  doc.text(data.archivalText, col1X, currentY + 23, { maxWidth: CONTENT_WIDTH / 2 - 8 });

  doc.setFont("helvetica", "bold");
  doc.text("• Author Affiliations & ORCID:", col2X, currentY + 9);
  doc.setFont("helvetica", "normal");
  doc.text("Verify primary author affiliation, corresponding author email, and ORCID iDs prior to camera-ready upload.", col2X, currentY + 12.5, { maxWidth: CONTENT_WIDTH / 2 - 8 });

  doc.setFont("helvetica", "bold");
  doc.text("• Final Upload Deadline:", col2X, currentY + 19.5);
  doc.setFont("helvetica", "normal");
  doc.text("Camera-ready manuscripts must be submitted before the announced deadline to secure inclusion in proceedings.", col2X, currentY + 23, { maxWidth: CONTENT_WIDTH / 2 - 8 });

  currentY += sec2Height + 3.5;

  // SECTION 3: Milestone & Critical Deadlines Compliance Table
  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.text("3. CRITICAL MILESTONES & COMPLIANCE TIMELINE", MARGIN_LEFT, currentY + 3.5);

  currentY += 5;

  const tableCol1W = 58;
  const tableCol2W = 48;
  const tableCol3W = 68;
  const tableRowH = 7.5;

  // Table Header
  doc.setFillColor(15, 23, 42); // Navy
  doc.rect(MARGIN_LEFT, currentY, CONTENT_WIDTH, 5.5, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.2);
  doc.text("MILESTONE / REQUIREMENT", MARGIN_LEFT + 3, currentY + 3.8);
  doc.text("TIMELINE / DEADLINE", MARGIN_LEFT + tableCol1W + 3, currentY + 3.8);
  doc.text("MANDATORY COMPLIANCE ACTION", MARGIN_LEFT + tableCol1W + tableCol2W + 3, currentY + 3.8);

  currentY += 5.5;

  const milestones = [
    {
      m: "Publication-Ready Manuscript",
      t: "Due 14 Days Post-Acceptance",
      a: "Upload final camera-ready PDF formatted in ScholarVault Standard.",
    },
    {
      m: "Presenter Registration Verification",
      t: "Official Registration Close",
      a: "At least one author must register to secure oral presentation slot.",
    },
    {
      m: "Presentation Slide Deck (16:9)",
      t: "48 Hours Prior to Summit",
      a: "Submit 16:9 slides and test audio and video on the session platform.",
    },
    {
      m: "Summit Delivery & DOI Archival",
      t: data.conferenceDates,
      a: "Oral presentation in your track; proceedings follow as the organizers publish them.",
    },
  ];

  milestones.forEach((item, idx) => {
    const isAlt = idx % 2 === 1;
    doc.setFillColor(isAlt ? 248 : 255, isAlt ? 250 : 255, isAlt ? 252 : 255);
    doc.rect(MARGIN_LEFT, currentY, CONTENT_WIDTH, tableRowH, "F");
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.rect(MARGIN_LEFT, currentY, CONTENT_WIDTH, tableRowH, "S");

    doc.setTextColor(15, 23, 42);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.2);
    doc.text(item.m, MARGIN_LEFT + 3, currentY + 4.8);

    doc.setTextColor(...acc(180, 140, 50));
    doc.setFont("helvetica", "bold");
    doc.setFontSize(5.8);
    doc.text(item.t, MARGIN_LEFT + tableCol1W + 3, currentY + 4.8);

    doc.setTextColor(71, 85, 105);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(5.8);
    doc.text(item.a, MARGIN_LEFT + tableCol1W + tableCol2W + 3, currentY + 4.8);

    currentY += tableRowH;
  });

  currentY += 4.5;

  // SECTION 4: COPE Publication Ethics & Research Integrity Governance
  const sec4Height = 24;
  doc.setFillColor(...accTint(254, 252, 243, 0.95));
  doc.roundedRect(MARGIN_LEFT, currentY, CONTENT_WIDTH, sec4Height, 1.5, 1.5, "F");
  doc.setDrawColor(...acc(218, 165, 32));
  doc.setLineWidth(0.3);
  doc.roundedRect(MARGIN_LEFT, currentY, CONTENT_WIDTH, sec4Height, 1.5, 1.5, "S");
  doc.setFillColor(...acc(180, 140, 50));
  doc.roundedRect(MARGIN_LEFT, currentY, 2, sec4Height, 1, 1, "F");

  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.2);
  doc.text("4. PUBLICATION ETHICS & RESEARCH INTEGRITY GOVERNANCE (COPE)", MARGIN_LEFT + 5, currentY + 4.5);

  doc.setTextColor(71, 85, 105);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.2);
  const copeText =
    "All accepted papers are governed by the Committee on Publication Ethics (COPE) Code of Conduct. Submissions are subject to automated cross-check screening for textual similarity (<15% threshold excluding bibliography). The use of generative AI in drafting must be explicitly disclosed in the methodology section; AI systems do not meet authorship criteria. Any detected data fabrication or dual-submission will result in immediate disqualification and academic reporting.";
  const copeLines = doc.splitTextToSize(copeText, CONTENT_WIDTH - 10);
  doc.text(copeLines, MARGIN_LEFT + 5, currentY + 8.5);

  currentY += sec4Height + 3.5;

  if (data.notesText) {
    const p2NotesLines = doc.splitTextToSize(`PRESENTER DIRECTIVE: ${data.notesText}`, CONTENT_WIDTH - 10);
    const p2NotesHeight = Math.min(22, 5 + p2NotesLines.length * 3.0 + 2);
    doc.setFillColor(...accTint(255, 251, 235, 0.93));
    doc.roundedRect(MARGIN_LEFT, currentY, CONTENT_WIDTH, p2NotesHeight, 1.5, 1.5, "F");
    doc.setDrawColor(...acc(245, 158, 11));
    doc.setLineWidth(0.3);
    doc.roundedRect(MARGIN_LEFT, currentY, CONTENT_WIDTH, p2NotesHeight, 1.5, 1.5, "S");

    doc.setTextColor(...accDark(180, 83, 9, 0.3));
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.2);
    doc.text("CONFERENCE DIRECTIVE & PRESENTER INSTRUCTIONS:", MARGIN_LEFT + 5, currentY + 4.0);

    doc.setTextColor(...accDark(120, 53, 15, 0.55));
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.2);
    doc.text(p2NotesLines, MARGIN_LEFT + 5, currentY + 7.5);
  }

  // Security Verification Footer on Page 2
  drawSecurityFooter(doc, data, 2, 2);
}

/**
 * Synchronous PDF generation using jsPDF.
 * Uses preloaded image data URIs if provided, or defaults to vector fallbacks.
 */
export function generateAcceptanceLetterPdfSync(
  submission: any,
  edition: any,
  customConfig?: Partial<AcceptanceLetterSettings> | null,
  origin = "https://app.scholarvault.in",
  formatOverride?: AcceptanceLetterFormat,
  preloadedAssets?: PreloadedAcceptanceLetterAssets
): jsPDF {
  const data = buildAcceptanceLetterData(submission, edition, customConfig, origin, preloadedAssets);
  // This letter's accent (or the original gold); generation below is synchronous, so it cannot leak into another letter.
  ACCENT = data.accentRgb;
  const activeFormat = resolveLetterFormat(formatOverride, data.defaultFormat, data.isVirtual);
  const isTwoPage = activeFormat === "two_page_dossier";
  const totalPages = isTwoPage ? 2 : 1;

  // A4 dimensions: 210mm x 297mm
  const doc = new jsPDF({
    unit: "mm",
    format: "a4",
    orientation: "portrait",
    compress: true,
  });

  const PAGE_WIDTH = 210;
  const MARGIN_LEFT = 18;
  const MARGIN_RIGHT = 192;
  const CONTENT_WIDTH = MARGIN_RIGHT - MARGIN_LEFT; // 174mm

  // 1. PAGE 1 HEADER & LETTERHEAD
  let currentY = drawPageHeader(doc, data, {
    pageNumber: 1,
    totalPages,
    isAnnexure: false,
  });

  // 2. DOCUMENT SUBJECT BANNER
  const scale = data.typographyScale || "prominent";
  const isProminent = scale === "prominent";
  const isCompact = scale === "compact";

  const bannerTitleSize = isProminent ? 10.5 : isCompact ? 9.0 : 9.5;
  const bannerTrackSize = isProminent ? 7.8 : isCompact ? 6.5 : 7.0;
  const bannerBoxHeight = isProminent ? 12 : 11;

  currentY += 4.5;
  doc.setFillColor(...accTint(254, 252, 243, 0.95));
  doc.roundedRect(MARGIN_LEFT, currentY, CONTENT_WIDTH, bannerBoxHeight, 2, 2, "F");
  doc.setDrawColor(...acc(218, 165, 32));
  doc.setLineWidth(0.35);
  doc.roundedRect(MARGIN_LEFT, currentY, CONTENT_WIDTH, bannerBoxHeight, 2, 2, "S");

  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(bannerTitleSize);

  const bannerTitle = data.isVirtual
    ? "OFFICIAL LETTER OF ACCEPTANCE & PRESENTATION CREDENTIAL"
    : "OFFICIAL LETTER OF ACCEPTANCE & CONSULAR VISA INVITATION";

  doc.text(bannerTitle, MARGIN_LEFT + CONTENT_WIDTH / 2, currentY + (isProminent ? 5.2 : 4.8), {
    align: "center",
  });

  doc.setTextColor(...accDark(120, 95, 30));
  doc.setFont("helvetica", "bold");
  doc.setFontSize(bannerTrackSize);
  doc.text(
    `THEMATIC TRACK: ${data.trackName.toUpperCase()}`,
    MARGIN_LEFT + CONTENT_WIDTH / 2,
    currentY + (isProminent ? 9.5 : 8.8),
    { align: "center" }
  );

  // 3. ADDRESSEE BLOCK
  currentY += bannerBoxHeight + 4.5;
  currentY = drawAddresseeBlock(doc, data, currentY, CONTENT_WIDTH, MARGIN_LEFT, scale);

  // 4. ACCEPTED PAPER TITLE BOX (Dynamic budgeting, NO slice truncation)
  currentY = drawAcceptedTitleBox(doc, data.paperTitle, currentY, CONTENT_WIDTH, MARGIN_LEFT, scale);

  // 5. BODY OR MODALITY-SPECIFIC CONTENT
  if (data.isVirtual) {
    // MODE A (VIRTUAL 1-PAGE): Clean, sovereign credential with digital room assignment, Crossref DOI, zero visa clutter.
    const vIntroSize = isProminent ? 10.2 : isCompact ? 8.5 : 9.0;
    const vIntroLineHeight = isProminent ? 4.8 : isCompact ? 3.8 : 4.0;
    doc.setTextColor(30, 41, 59);
    doc.setFont("times", "normal");
    doc.setFontSize(vIntroSize);
    const vIntro = `On behalf of the Technical Programme Committee and Editorial Board of ${data.conferenceName}, we are pleased to confirm that your submitted research manuscript titled above has been formally evaluated through ${data.reviewProcess} and ACCEPTED for virtual oral presentation in the ${data.trackName} track at ${data.conferenceName}, convening virtually on ${data.conferenceDates}.`;
    const wrappedIntro = doc.splitTextToSize(vIntro, CONTENT_WIDTH);
    doc.text(wrappedIntro, MARGIN_LEFT, currentY);
    currentY += wrappedIntro.length * vIntroLineHeight + (isProminent ? 4.5 : 3.5);

    // Digital Session Credential Box. Measured (port fix, 16 Dec 2026): each value is wrapped to its column first and
    // the next label sits under the wrapped lines, so a two-line room ("...conference day.") never runs into "When:";
    // the box grows to fit the taller column.
    const vHeaderSize = isProminent ? 7.8 : isCompact ? 6.8 : 7.2;
    const vLabelSize = isProminent ? 7.2 : isCompact ? 6.2 : 6.5;
    const vValueSize = isProminent ? 7.8 : isCompact ? 6.5 : 7.0;
    const vColW = CONTENT_WIDTH / 2 - 8;
    const vLine = vValueSize * 0.3528 * 1.2; // mm per wrapped line
    doc.setFont("helvetica", "normal");
    doc.setFontSize(vValueSize);
    const wrap = (t: string) => doc.splitTextToSize(String(t ?? ""), vColW) as string[];
    const where = wrap(data.digitalRoomAssignment);
    const when = wrap(data.presentationWindow);
    const proc = wrap(data.archivalText);
    const before = wrap(data.annexureVirtualPlatform);
    // label 4 mm, its value under it, then a 2 mm gap before the next label
    const colHeight = (a: string[], b: string[]) => 10.5 + 4 + a.length * vLine + 2 + 4 + b.length * vLine;
    const vBoxHeight = Math.max(isProminent ? 36 : isCompact ? 30 : 32, Math.max(colHeight(where, when), colHeight(proc, before)) + 3);
    doc.setFillColor(...accTint(240, 249, 255, 0.94));
    doc.roundedRect(MARGIN_LEFT, currentY, CONTENT_WIDTH, vBoxHeight, 1.5, 1.5, "F");
    doc.setDrawColor(...accTint(186, 230, 253, 0.65));
    doc.setLineWidth(0.3);
    doc.roundedRect(MARGIN_LEFT, currentY, CONTENT_WIDTH, vBoxHeight, 1.5, 1.5, "S");
    doc.setFillColor(...acc(2, 132, 199));
    doc.roundedRect(MARGIN_LEFT, currentY, 2.5, vBoxHeight, 1, 1, "F");

    doc.setTextColor(...acc(2, 132, 199));
    doc.setFont("helvetica", "bold");
    doc.setFontSize(vHeaderSize);
    doc.text("YOUR VIRTUAL PRESENTATION", MARGIN_LEFT + 5, currentY + 5.0);

    const vCol1X = MARGIN_LEFT + 5;
    const vCol2X = MARGIN_LEFT + CONTENT_WIDTH / 2 + 3;
    doc.setTextColor(15, 23, 42);
    const pair = (x: string, label1: string, v1: string[], label2: string, v2: string[]) => {
      let y = currentY + 10.5;
      for (const [label, lines] of [[label1, v1], [label2, v2]] as const) {
        doc.setFont("helvetica", "bold");
        doc.setFontSize(vLabelSize);
        doc.text(label, Number(x), y);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(vValueSize);
        doc.text(lines, Number(x), y + 4);
        y += 4 + lines.length * vLine + 2;
      }
    };
    pair(String(vCol1X), "• Where:", where, "• When:", when);
    // The edition's own platform setting, not a fixed Zoom line (port fix, 12 Dec 2026).
    pair(String(vCol2X), "• Proceedings:", proc, "• Before the session:", before);

    currentY += vBoxHeight + (isProminent ? 4.5 : 3.5);

    // Directives Box (Dynamic Height, NO slice truncation)
    if (data.notesText) {
      const notesWrapped = doc.splitTextToSize(data.notesText, CONTENT_WIDTH - 8);
      const notesLineHeight = isProminent ? 3.8 : 3.2;
      const notesBoxHeight = Math.max(12, 5 + notesWrapped.length * notesLineHeight + 2);
      doc.setFillColor(...accTint(255, 251, 235, 0.93));
      doc.roundedRect(MARGIN_LEFT, currentY, CONTENT_WIDTH, notesBoxHeight, 1.5, 1.5, "F");
      doc.setDrawColor(...acc(245, 158, 11));
      doc.setLineWidth(0.3);
      doc.roundedRect(MARGIN_LEFT, currentY, CONTENT_WIDTH, notesBoxHeight, 1.5, 1.5, "S");

      doc.setTextColor(...accDark(180, 83, 9, 0.3));
      doc.setFont("helvetica", "bold");
      doc.setFontSize(isProminent ? 7.0 : 6.2);
      doc.text("BEFORE YOU PRESENT", MARGIN_LEFT + 4, currentY + 4.0);

      doc.setTextColor(...accDark(120, 53, 15, 0.55));
      doc.setFont("helvetica", "normal");
      doc.setFontSize(isProminent ? 7.8 : 6.8);
      doc.text(notesWrapped, MARGIN_LEFT + 4, currentY + 8.2);

      currentY += notesBoxHeight + (isProminent ? 4.5 : 3.5);
    }
  } else {
    // MODE B PAGE 1 (IN-PERSON / HYBRID): Sovereign Acceptance & Consular Visa Invitation with full official clauses.
    doc.setTextColor(30, 41, 59);
    doc.setFont("times", "normal");
    doc.setFontSize(8.5);
    const pIntro = `On behalf of the Technical Programme Committee and General Chair of ${data.conferenceName}, we are pleased to confirm that the research manuscript titled above has been formally ACCEPTED following ${data.reviewProcess} for oral presentation in ${data.trackName} at ${data.conferenceName}, convening on ${data.conferenceDates} at ${data.venueDetails}.`;
    const wrappedIntro = doc.splitTextToSize(pIntro, CONTENT_WIDTH);
    doc.text(wrappedIntro, MARGIN_LEFT, currentY);
    currentY += wrappedIntro.length * 3.8 + 3.0;

    // OFFICIAL CONSULAR & IMMIGRATION DECLARATIONS BOX
    const authorAffil = [data.authorInstitution, data.authorCountry].filter(Boolean).join(", ");
    const authorCitation = authorAffil ? `${data.authorName} (${authorAffil})` : data.authorName;
    const coauthorsMention = data.coauthorsText ? ` and listed co-authors` : "";
    const clause1 = `1. ORAL PRESENTATION SCOPE & VENUE: The Organizing Committee formally invites ${authorCitation}${coauthorsMention} to attend ${data.conferenceName} in person to deliver an oral research presentation for accepted manuscript "${data.paperTitle}" in the ${data.trackName} track during official conference dates (${data.conferenceDates}) at the designated physical venue (${data.venueDetails}).`;
    const clause2 = `2. NON-EMPLOYMENT & NON-REMUNERATION DECLARATION: ${data.nonRemunerationText}`;
    const clause3 = `3. FINANCIAL RESPONSIBILITY & NON-LIABILITY: ${data.financialClauseText}`;
    const statutoryRef = `STATUTORY CONTEXT: ${data.consularAuthorityText}`;

    const clauseWidth = CONTENT_WIDTH - 8;
    const c1Lines = doc.splitTextToSize(clause1, clauseWidth);
    const c2Lines = doc.splitTextToSize(clause2, clauseWidth);
    const c3Lines = doc.splitTextToSize(clause3, clauseWidth);
    const statLines = doc.splitTextToSize(statutoryRef, clauseWidth);

    const lineSpacing = 3.0;
    const totalLines = c1Lines.length + c2Lines.length + c3Lines.length + statLines.length;
    const consularBoxHeight = Math.max(52, 10 + totalLines * lineSpacing + 6);

    doc.setFillColor(...accTint(254, 252, 243, 0.95));
    doc.roundedRect(MARGIN_LEFT, currentY, CONTENT_WIDTH, consularBoxHeight, 1.5, 1.5, "F");
    doc.setDrawColor(...acc(218, 165, 32));
    doc.setLineWidth(0.4);
    doc.roundedRect(MARGIN_LEFT, currentY, CONTENT_WIDTH, consularBoxHeight, 1.5, 1.5, "S");

    // Navy accent bar
    doc.setFillColor(15, 23, 42);
    doc.roundedRect(MARGIN_LEFT, currentY, 2, consularBoxHeight, 1, 1, "F");

    let boxY = currentY + 4.5;
    doc.setTextColor(15, 23, 42);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.2);
    doc.text("OFFICIAL CONSULAR & IMMIGRATION VISA DECLARATION", MARGIN_LEFT + 4, boxY);

    boxY += 3.5;
    doc.setTextColor(...acc(180, 140, 50));
    doc.setFont("helvetica", "bold");
    doc.setFontSize(5.6);
    doc.text("US 9 FAM 402.2-5(B) · UK VISITOR (ACADEMIC) · SCHENGEN CODE (EC) 810/2009 · INDIA MHA", MARGIN_LEFT + 4, boxY);

    boxY += 3.2;
    doc.setTextColor(51, 65, 85);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.2);

    doc.text(c1Lines, MARGIN_LEFT + 4, boxY);
    boxY += c1Lines.length * lineSpacing + 1.5;

    doc.text(c2Lines, MARGIN_LEFT + 4, boxY);
    boxY += c2Lines.length * lineSpacing + 1.5;

    doc.text(c3Lines, MARGIN_LEFT + 4, boxY);
    boxY += c3Lines.length * lineSpacing + 1.5;

    doc.setTextColor(100, 116, 139);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(5.4);
    doc.text(statLines, MARGIN_LEFT + 4, boxY);

    currentY += consularBoxHeight + 3.0;

    // Mode B Directives Box (Preserves custom notes on Page 1 if budget permits, NO truncation)
    if (data.notesText && currentY + 14 <= 224) {
      const maxNotesHeight = 224 - currentY;
      const notesWrapped = doc.splitTextToSize(data.notesText, CONTENT_WIDTH - 8);
      const notesBoxHeight = Math.min(maxNotesHeight, Math.max(10, 5 + notesWrapped.length * 3.1 + 2));
      doc.setFillColor(...accTint(255, 251, 235, 0.93));
      doc.roundedRect(MARGIN_LEFT, currentY, CONTENT_WIDTH, notesBoxHeight, 1.5, 1.5, "F");
      doc.setDrawColor(...acc(245, 158, 11));
      doc.setLineWidth(0.3);
      doc.roundedRect(MARGIN_LEFT, currentY, CONTENT_WIDTH, notesBoxHeight, 1.5, 1.5, "S");

      doc.setTextColor(...accDark(180, 83, 9, 0.3));
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.2);
      doc.text("BEFORE YOU PRESENT", MARGIN_LEFT + 4, currentY + 3.8);

      doc.setTextColor(...accDark(120, 53, 15, 0.55));
      doc.setFont("helvetica", "normal");
      doc.setFontSize(6.5);
      doc.text(notesWrapped, MARGIN_LEFT + 4, currentY + 7.5);

      currentY += notesBoxHeight + 3.0;
    }
  }

  // 6. SIGNATURES & OFFICIAL SEAL BLOCK (Cleanly budgeted, dynamic to never overlap)
  // Signatures follow the text instead of leaving a gap on short letters; long letters keep the old floor
  // (design fix, 12 Dec 2026).
  const sigSectionY = currentY + 14 <= 226 ? Math.max(currentY + 14, 182) : Math.max(226, currentY + 2);
  drawSignatureBlock(doc, data, sigSectionY);

  // 7. SECURITY & VERIFIABLE QR CODE FOOTER (Page 1)
  drawSecurityFooter(doc, data, 1, totalPages);

  // 8. PAGE 2: TECHNICAL ANNEXURE (If two-page dossier)
  if (isTwoPage) {
    renderTechnicalAnnexurePage(doc, data);
  }

  return doc;
}

/**
 * Asynchronously preloads remote image assets and generates the high-resolution A4 Acceptance Letter PDF.
 * Modality-aware: renders Mode A (1-page virtual) or Mode B (2-page dossier with consular clauses & technical annexure).
 */
export async function generateAcceptanceLetterPdf(
  submission: Parameters<typeof generateAcceptanceLetterPdfSync>[0],
  edition: Parameters<typeof generateAcceptanceLetterPdfSync>[1],
  customConfig?: Partial<AcceptanceLetterSettings> | null,
  origin = "https://app.scholarvault.in",
  formatOverride?: AcceptanceLetterFormat,
  preloadedAssets?: PreloadedAcceptanceLetterAssets
): Promise<jsPDF> {
  const effectiveConfig: Partial<AcceptanceLetterSettings> = {
    ...(edition?.settings?.acceptance_letter || {}),
    ...(customConfig || {}),
  };
  const logoCandidate =
    effectiveConfig.conference_logo ||
    edition?.settings?.conference_logo ||
    edition?.logo_url;

  const assets =
    preloadedAssets ||
    (await preloadAcceptanceLetterAssets({
      ...effectiveConfig,
      conference_logo: logoCandidate,
    }));

  return generateAcceptanceLetterPdfSync(
    submission,
    edition,
    customConfig,
    origin,
    formatOverride,
    assets
  );
}

/**
 * Browser-side direct download trigger for Acceptance Letter PDF.
 * Modality-aware: routes automatically or applies format override.
 */
export async function downloadAcceptanceLetterPdf(
  submission: any,
  edition: any,
  customConfig?: Partial<AcceptanceLetterSettings> | null,
  filename?: string,
  origin?: string,
  formatOverride?: AcceptanceLetterFormat
): Promise<void> {
  const resolvedOrigin =
    origin || (typeof window !== "undefined" && window.location.origin ? window.location.origin : "https://app.scholarvault.in");
  const doc = await generateAcceptanceLetterPdf(submission, edition, customConfig, resolvedOrigin, formatOverride);

  const isVirtual = submission?.delivery_mode === "virtual" || edition?.delivery_mode === "virtual";
  const activeFormat = resolveLetterFormat(
    formatOverride,
    customConfig?.default_format,
    isVirtual
  );

  const defaultPrefix =
    activeFormat === "two_page_dossier"
      ? "Presentation_Dossier"
      : isVirtual
        ? "Acceptance_Letter"
        : "Visa_Invitation_Letter";

  const targetFilename =
    filename ||
    `${defaultPrefix}_${submission?.submission_number || "Letter"}.pdf`;

  doc.save(targetFilename);
}
