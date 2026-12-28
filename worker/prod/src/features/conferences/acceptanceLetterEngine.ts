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
 *   - Page 2: Technical Annexure with Presenter Technical Readiness (session platform / 16:9 AV checks), ScholarVault
 *     Proceedings formatting, milestone compliance table, and COPE governance.
 * - Format selection: "auto" (routes by event format & author presentation modality),
 *   "single_page_compact", and "two_page_dossier".
 */

import { jsPDF } from "jspdf";
import { LETTER_DEFAULT_BODY, LETTER_DEFAULT_DIRECTIVES, LETTER_STAGE_CHECK, LETTER_VISA_REGIMES, letterVerificationUrl } from "../../../../../src/lib/acceptance-letter-layout";
import { renderDesignedAcceptanceLetter } from "./acceptanceLetterLayout";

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
  // Optional persisted Studio controls (legacy settings remain readable).
  studio_passport?: boolean;
  studio_regimes?: string[];
  studio_clause_ids?: string[];
  studio_specs?: { id: string; label: string; value: string; on: boolean }[];
  studio_contact?: string;
  studio_address?: string;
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

type Rgb = [number, number, number];
function hexRgb(hex: unknown): Rgb | null {
  const m = typeof hex === "string" ? hex.trim().match(/^#?([0-9a-f]{6})$/i) : null;
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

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
  body_template: LETTER_DEFAULT_BODY,
  custom_notes: LETTER_DEFAULT_DIRECTIVES,
  consular_authority_text:
    "This letter confirms acceptance for presentation and may be shown to consular authorities. It is not a guarantee of a visa, which is decided by the issuing authority.",
  non_remuneration_text:
    "The participant will receive no salary, honorarium, allowance or payment of any kind from sources in the host country. The sole purpose of the visit is to attend the conference and present peer-reviewed research.",
  financial_clause_text:
    "The organizers do not cover travel, accommodation, living costs or medical insurance. These remain the responsibility of the participant or their institution, unless a separate travel grant letter says otherwise.",
  annexure_oral_duration: "As set in the published programme.",
  annexure_aspect_ratio: "16:9 widescreen slides (PowerPoint or PDF).",
  annexure_proceedings_format: "The organizers' proceedings template.",
  annexure_virtual_platform: LETTER_STAGE_CHECK,
  annexure_cope_statement: "Adherence to the COPE Code of Conduct, with any AI assistance declared.",
};

export type AcceptanceLetterData = {
  coauthorOnly?: boolean;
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
  displayAuthors: string[];
  registered: boolean;
  contact: string;
  passport: boolean;
  regimes: string[];
  clauseIds: string[];
  specs: { id: string; label: string; value: string; on: boolean }[];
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
  // Only an explicit export choice may override a physical/hybrid author's visa dossier.
  // An inherited compact default (e.g. copied from an online edition) never suppresses the visa page.
  if (formatOverride === "single_page_compact" || formatOverride === "two_page_dossier") return formatOverride;
  if (!isVirtual) return "two_page_dossier";
  return configuredDefault === "two_page_dossier" ? "two_page_dossier" : "single_page_compact";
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

  const authors = Array.isArray(submission?.authors) ? [...submission.authors].sort((a,b)=>(Number(a.author_order)||999)-(Number(b.author_order)||999)) : [];
  const primaryAuthor =
    authors.find((a: any) => a.id === submission?.acceptance_letter_recipient_id) ||
    authors.find((a: any) => a.is_corresponding) ||
    authors[0] ||
    submission?.custom_answers?.public_form_contact ||
    {};

  const coauthorOnly = Boolean(submission?.acceptance_letter_recipient_id && !primaryAuthor?.is_presenting);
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
  const dateOfIssue = (Number.isFinite(issueDate.getTime()) ? issueDate : new Date()).toLocaleDateString("en-GB", {
    timeZone: "UTC",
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
  const place = deliveryMode === "virtual" ? "" : String(settings.studio_address || (venueIsKind ? "" : venueLine) || ownPlace || "").trim();
  const venueDetails = deliveryMode === "virtual" ? eventKind : [place, deliveryMode === "hybrid" ? "and online" : ""].filter(Boolean).join(" ") || eventKind;
  const reviewProcess = String((settings as any).review_process || "peer review").trim();

  // Determine presentation modality
  const registration = Array.isArray(submission?.registration) ? submission.registration.find((r:any)=>["paid","waived"].includes(r.payment_status)) || submission.registration[0] : submission?.registration;
  const rawModality =
    registration?.participation_mode ||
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
  // An individually addressed co-author letter confirms the accepted paper,
  // never an additional invitation to present or a presentation slot.
  const rawBody = coauthorOnly
    ? "Dear {{author_name}},\n\nWe are pleased to confirm that the research paper entitled {{paper_title}} ({{submission_number}}) has been accepted for presentation at {{conference_name}} on {{conference_date}}. This letter acknowledges your contribution as a co-author of the accepted paper.\n\nThe designated presenting author is identified in the authors list. This letter does not confirm your own presentation slot, registration, attendance, or a visa invitation."
    : settings.body_template ?? DEFAULT_LETTER_SETTINGS.body_template ?? "";
  const applyFields = (body:string) => body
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
    .replaceAll("{{review_process}}", reviewProcess)
    .replaceAll("{{session}}", settings.session_duration || DEFAULT_LETTER_SETTINGS.session_duration || "");

  const bodyParagraphs = applyFields(rawBody).split(/\n[ \t]*\n/).map((p) => p.trim()).filter(Boolean);

  const canonicalOrigin = getCanonicalVerificationOrigin(origin);
  const conferenceSlug = edition?.slug || "";
  const verificationUrl = letterVerificationUrl(referenceId,canonicalOrigin);

  const sessionDuration = settings.session_duration || DEFAULT_LETTER_SETTINGS.session_duration!;
  const archivalText = settings.archival_text || DEFAULT_LETTER_SETTINGS.archival_text!;
  const typographyScale: TypographyScale = (settings.typography_scale || DEFAULT_LETTER_SETTINGS.typography_scale || "prominent") as TypographyScale;
  const doiString = ""; // Do not invent a DOI for an accepted abstract.
  // Wording fix (12 Dec 2026): sessions run on ScholarVault Virtual Stage; the room link arrives before the day.
  const digitalRoomAssignment = String((settings as any).virtual_room || "Online. Your session link is sent before the conference day.");
  const presentationWindow = `${conferenceDates} — ${sessionDuration}`;

  const displayAuthors = authors.filter(a=>a?.name).map((a:any)=> [a.name + (a.is_presenting ? " (presenting)" : ""), [a.institution,a.country].filter(Boolean).join(", ")].filter(Boolean).join("\n"));
  if (!displayAuthors.length) displayAuthors.push([authorName,[authorInstitution,authorCountry].filter(Boolean).join(", ")].filter(Boolean).join("\n"));
  if (coauthorList.length === 0 && coauthorsText) displayAuthors.push(coauthorsText);
  // Legacy stored Zoom instructions are not the online first-page text. For the dossier,
  // the app's default directs authors to their actual session link; explicitly named
  // other platforms on a non-Stage conference remain organizer settings.
  const ownPlatform = settings.annexure_virtual_platform || LETTER_STAGE_CHECK;
  const platformText = (edition?.stage_provider === "realtimekit" || edition?.stage_provider === "scholarvault") && /\bzoom\b/i.test(ownPlatform) ? LETTER_STAGE_CHECK : ownPlatform;
  const defaultSpecs = [
    { id:"duration", label:"Talk length", value:settings.annexure_oral_duration || sessionDuration, on:true },
    { id:"slides", label:"Slides", value:settings.annexure_aspect_ratio || DEFAULT_LETTER_SETTINGS.annexure_aspect_ratio, on:true },
    { id:"av", label:"Online check", value:platformText, on:true },
    { id:"format", label:"Proceedings format", value:settings.annexure_proceedings_format || DEFAULT_LETTER_SETTINGS.annexure_proceedings_format, on:true },
    { id:"ethics", label:"Ethics", value:settings.annexure_cope_statement || DEFAULT_LETTER_SETTINGS.annexure_cope_statement, on:true },
  ];
  const specs = Array.isArray(settings.studio_specs) ? settings.studio_specs.map(spec=>({...spec,value:spec.id==="av"&&(edition?.stage_provider==="realtimekit"||edition?.stage_provider==="scholarvault")&&/\bzoom\b/i.test(spec.value)?LETTER_STAGE_CHECK:spec.value})) : defaultSpecs;
  const registered = Boolean(registration && (["paid","waived"].includes(registration.payment_status) && registration.registration_status === "confirmed"));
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
    accentRgb: hexRgb(settings.accent_color) ?? hexRgb("#B48C32"),
    venueDetails,
    eventKind,
    place,
    reviewProcess,
    referenceId,
    dateOfIssue,
    authorName,
    authorInstitution,
    authorCountry,
    displayAuthors, registered: coauthorOnly ? false : registered, coauthorOnly,
    contact: settings.studio_contact ?? "",
    passport: settings.studio_passport !== false,
    regimes: Array.isArray(settings.studio_regimes) ? settings.studio_regimes : LETTER_VISA_REGIMES.map(r=>r.id),
    clauseIds: Array.isArray(settings.studio_clause_ids) ? settings.studio_clause_ids : ["employment","finance","return"],
    specs,
    coauthorsText,
    paperTitle,
    trackName,
    bodyParagraphs,
    notesText: coauthorOnly ? "" : applyFields(settings.custom_notes ?? DEFAULT_LETTER_SETTINGS.custom_notes ?? ""),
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

/** Worker-safe A4 counterpart to Letter Studio's LetterPages. */
export function generateAcceptanceLetterPdfSync(
  submission: any,
  edition: any,
  customConfig?: Partial<AcceptanceLetterSettings> | null,
  origin = "https://app.scholarvault.in",
  formatOverride?: AcceptanceLetterFormat,
  preloadedAssets?: PreloadedAcceptanceLetterAssets
): jsPDF {
  const data = buildAcceptanceLetterData(submission, edition, customConfig, origin, preloadedAssets);
  const format = data.coauthorOnly ? "single_page_compact" : resolveLetterFormat(formatOverride, data.defaultFormat, data.isVirtual);
  return renderDesignedAcceptanceLetter(data, format === "two_page_dossier" ? 2 : 1, drawQRCode);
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
