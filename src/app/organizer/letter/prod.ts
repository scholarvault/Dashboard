/**
 * The studio's Letter ⇄ production's acceptance-letter settings (conference_editions.settings.acceptance_letter).
 * Read from what is stored, never from production's defaults: those carry invented chairs, so an unset field starts
 * empty here instead.
 */
import type { Conference } from "../conferences";
import { accentHex, DEFAULT, type Letter, type Scale } from "./model";

type Prod = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : "");
const SCALE_IN: Record<string, Scale> = { prominent: "large", standard: "standard", compact: "compact" };
const SCALE_OUT: Record<Scale, string> = { large: "prominent", standard: "standard", compact: "compact" };

export function fromProd(p: Prod | null, c: Conference | null): Letter {
  const s = p ?? {};
  const sig = (img: unknown, name: string) => (str(img) ? { mode: "upload" as const, image: str(img) } : { mode: "type" as const, typed: name });
  const gName = str(s.general_chair_name);
  const tName = str(s.tpc_chair_name);
  return {
    ...DEFAULT,
    format: s.default_format === "single_page_compact" ? "single" : s.default_format === "two_page_dossier" ? "dossier" : "auto",
    scale: SCALE_IN[str(s.typography_scale)] ?? "standard",
    accent: accentHex(str(s.accent_color)),
    logo: str(s.conference_logo) || undefined,
    venue: str(s.venue_details) || (c?.mode === "online" ? "Online" : c?.city ?? ""),
    address: str(s.studio_address),
    session: str(s.session_duration) || str(s.annexure_oral_duration) || DEFAULT.session,
    proceedings: str(s.archival_text) || str(s.annexure_proceedings_format) || DEFAULT.proceedings,
    body: str(s.body_template) || DEFAULT.body,
    directives: str(s.custom_notes) || DEFAULT.directives,
    passport: typeof s.studio_passport === "boolean" ? s.studio_passport : DEFAULT.passport,
    regimes: Array.isArray(s.studio_regimes) ? s.studio_regimes.filter((v): v is string => typeof v === "string") : DEFAULT.regimes,
    specs: Array.isArray(s.studio_specs) ? DEFAULT.specs.map((spec) => { const stored = (s.studio_specs as unknown[]).find((v): v is Record<string, unknown> => !!v && typeof v === "object" && (v as Record<string, unknown>).id === spec.id); return stored ? { ...spec, value: str(stored.value) || spec.value, on: typeof stored.on === "boolean" ? stored.on : spec.on } : spec; }) : DEFAULT.specs.map((spec) => { const fields: Record<string, string> = { duration:"annexure_oral_duration", slides:"annexure_aspect_ratio", av:"annexure_virtual_platform", format:"annexure_proceedings_format", ethics:"annexure_cope_statement" }; return {...spec, value:str(s[fields[spec.id]]) || spec.value}; }),
    clauses: DEFAULT.clauses.map((cl) => {
      const t = cl.id === "employment" ? str(s.non_remuneration_text) : cl.id === "finance" ? str(s.financial_clause_text) : cl.id === "return" ? str(s.consular_authority_text) : "";
      return { ...cl, text: t || cl.text, on: Array.isArray(s.studio_clause_ids) ? s.studio_clause_ids.includes(cl.id) : cl.on };
    }),
    chairs: [
      { name: gName, title: str(s.general_chair_title) || "General chair", org: str(s.general_chair_affiliation), sign: sig(s.general_chair_signature, gName) },
      { name: tName, title: str(s.tpc_chair_title) || "Programme committee chair", org: str(s.tpc_chair_affiliation), sign: sig(s.tpc_chair_signature, tName) },
    ],
    // Only an uploaded seal is printed (16 Dec 2026), so the seal is on exactly when there is one.
    seal: { on: Boolean(str(s.seal_image)), preset: s.seal_style === "academic_crest" ? "maroon" : s.seal_style === "modern_verified" ? "ink" : "gold", top: str(s.seal_title), bottom: str(s.seal_subtext), image: str(s.seal_image) || undefined },
    contact: str(s.studio_contact),
  };
}

export function toProd(l: Letter): Prod {
  const sig = (c: Letter["chairs"][number]) => (c.sign.mode !== "type" && c.sign.image ? c.sign.image : undefined);
  const clause = (id: string) => l.clauses.find((c) => c.id === id)?.text;
  return {
    default_format: l.format === "single" ? "single_page_compact" : l.format === "dossier" ? "two_page_dossier" : "auto",
    typography_scale: SCALE_OUT[l.scale],
    accent_color: accentHex(l.accent),
    conference_logo: l.logo,
    venue_details: [l.venue, l.address].filter(Boolean).join(", "),
    studio_address: l.address,
    studio_contact: l.contact,
    studio_passport: l.passport,
    studio_regimes: l.regimes,
    studio_clause_ids: l.clauses.filter(c=>c.on).map(c=>c.id),
    studio_specs: l.specs,
    session_duration: l.session,
    archival_text: l.proceedings,
    body_template: l.body,
    custom_notes: l.directives,
    non_remuneration_text: clause("employment"),
    financial_clause_text: clause("finance"),
    consular_authority_text: clause("return"),
    general_chair_name: l.chairs[0].name,
    general_chair_title: l.chairs[0].title,
    general_chair_affiliation: l.chairs[0].org,
    general_chair_signature: sig(l.chairs[0]),
    tpc_chair_name: l.chairs[1].name,
    tpc_chair_title: l.chairs[1].title,
    tpc_chair_affiliation: l.chairs[1].org,
    tpc_chair_signature: sig(l.chairs[1]),
    seal_title: l.seal.top,
    seal_subtext: l.seal.bottom,
    seal_image: l.seal.image,
    seal_style: l.seal.preset === "maroon" ? "academic_crest" : l.seal.preset === "ink" ? "modern_verified" : "classic_gold",
  };
}
