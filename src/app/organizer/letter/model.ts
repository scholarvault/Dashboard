/**
 * The acceptance letter's settings, one set per conference, kept in this
 * browser (sv:org:letter:<conference>). Images (logo, signatures, seal) are
 * kept as data URLs here only; nothing is uploaded anywhere.
 */
import { useSyncExternalStore } from "react";

export type Format = "auto" | "single" | "dossier";
export type Scale = "large" | "standard" | "compact";
export type Delivery = "virtual" | "in-person" | "hybrid";
export type SealPreset = "gold" | "ink" | "maroon";
/** A hex colour (16 Dec 2026: any colour from the picker). Old saved names (ink, amber, navy) still read. */
export type Accent = string;
/** The PDF's own gold, used when nothing was picked, so an unchanged letter looks as it always did. */
export const DEFAULT_ACCENT = "#B48C32";
const NAMED: Record<string, string> = { ink: "#24211C", amber: "#B5741F", navy: "#23406E" };
/** Any saved accent as a hex colour. */
export function accentHex(a: string | undefined | null): string {
  const v = String(a ?? "").trim();
  if (NAMED[v]) return NAMED[v];
  return /^#[0-9a-f]{6}$/i.test(v) ? v.toUpperCase() : DEFAULT_ACCENT;
}
export type Signature = { mode: "draw" | "upload" | "type"; image?: string; typed?: string };
export type Chair = { name: string; title: string; org: string; sign: Signature };
export type Clause = { id: string; title: string; on: boolean; text: string };
export type Spec = { id: string; label: string; value: string; on: boolean };

export type Letter = {
  format: Format;
  scale: Scale;
  accent: Accent;
  logo?: string;
  venue: string;
  address: string;
  session: string;
  proceedings: string;
  body: string;
  directives: string;
  regimes: string[];
  clauses: Clause[];
  passport: boolean;
  specs: Spec[];
  chairs: [Chair, Chair];
  seal: { on: boolean; preset: SealPreset; top: string; bottom: string; image?: string };
  qr: boolean;
  contact: string;
};

export const FIELDS = ["author_name", "paper_title", "track", "conference_name", "conference_date", "submission_number", "venue", "session"] as const;

export const REGIMES = [
  { id: "us", label: "US 9 FAM 402.2-5(B)" },
  { id: "uk", label: "UK Visitor: academic and conference" },
  { id: "schengen", label: "Schengen Visa Code (EC) 810/2009" },
  { id: "india", label: "India MHA conference visa" },
];

export const DEFAULT: Letter = {
  format: "auto",
  scale: "standard",
  accent: "#B48C32",
  venue: "Main hall and online sessions",
  address: "Sample Convention Centre, 12 Example Road, New Delhi 110001, India",
  session: "20-minute oral slot (15 min talk + 5 min questions)",
  proceedings: "Conference proceedings, as published by the organizers",
  body: `Dear {{author_name}},

On behalf of the Programme Committee of {{conference_name}}, we are pleased to tell you that your paper

"{{paper_title}}"

has been accepted after {{review_process}} for presentation in the {{track}} track at {{conference_name}}, {{event_kind_article}} {{event_kind}} held on {{conference_date}}.

We invite you and your co-authors to present your work. Details of your session will reach you before the conference day.`,
  // No "camera-ready" or manuscript (17 Dec 2026): ScholarVault's conferences publish abstracts, and a full-paper ask confused authors.
  directives: "Please complete your registration, confirm who is presenting and check your slides (16:9) before the deadline, so your slot and your abstract's place in the proceedings are confirmed.",
  regimes: ["us", "uk", "schengen", "india"],
  clauses: [
    { id: "employment", title: "No employment or payment", on: true, text: "The participant will receive no salary, honorarium, allowance or payment of any kind from sources in the host country. The sole purpose of the visit is to attend the conference and present peer-reviewed research." },
    { id: "finance", title: "Who pays", on: true, text: "The organisers do not cover travel, accommodation, living costs or medical insurance. These remain the responsibility of the participant or their institution, unless a separate travel grant letter says otherwise." },
    { id: "return", title: "Return after the conference", on: true, text: "The participant is expected to return to their country of residence after the conference. This letter is not a guarantee of a visa, which is decided by the issuing authority." },
  ],
  passport: true,
  specs: [
    { id: "duration", label: "Talk length", value: "15 minutes, then 5 minutes of questions", on: true },
    { id: "slides", label: "Slides", value: "16:9 widescreen, PowerPoint or PDF", on: true },
    { id: "av", label: "Online check", value: "Your session link and an audio and video check are sent before the conference day", on: true },
    { id: "format", label: "Proceedings format", value: "The organizers' proceedings template", on: true },
    { id: "ethics", label: "Ethics", value: "COPE code of conduct; AI assistance declared", on: true },
  ],
  chairs: [
    { name: "Dr. R. Varma", title: "General chair", org: "Sample University", sign: { mode: "type", typed: "R. Varma" } },
    { name: "Dr. S. Pillai", title: "Programme committee chair", org: "Sample Institute of Technology", sign: { mode: "type", typed: "S. Pillai" } },
  ],
  // Only a seal the organizer uploads is printed (16 Dec 2026).
  seal: { on: false, preset: "gold", top: "", bottom: "" },
  qr: true,
  contact: "secretariat@example.org",
};

const key = (conf: string) => `sv:org:letter:${conf}`;
const listeners = new Set<() => void>();
const cache = new Map<string, Letter>();

function load(conf: string): Letter {
  if (cache.has(conf)) return cache.get(conf)!;
  let v = DEFAULT;
  try {
    const raw = localStorage.getItem(key(conf));
    if (raw) v = { ...DEFAULT, ...(JSON.parse(raw) as Partial<Letter>) };
  } catch {
    /* keep default */
  }
  cache.set(conf, v);
  return v;
}

export function useLetter(conf: string): [Letter, (patch: Partial<Letter> | ((l: Letter) => Partial<Letter>)) => void] {
  const value = useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => load(conf),
  );
  const set = (patch: Partial<Letter> | ((l: Letter) => Partial<Letter>)) => {
    const cur = load(conf);
    cache.set(conf, { ...cur, ...(typeof patch === "function" ? patch(cur) : patch) });
    listeners.forEach((l) => l());
  };
  return [value, set];
}

export function saveLetter(conf: string) {
  try {
    localStorage.setItem(key(conf), JSON.stringify(load(conf)));
    return true;
  } catch {
    return false; // images too large for this browser's storage
  }
}

export function resetLetter(conf: string) {
  cache.set(conf, DEFAULT);
  try {
    localStorage.removeItem(key(conf));
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l());
}

/** How many pages a given author's letter has. */
export function pagesFor(l: Letter, d: Delivery): 1 | 2 {
  if (l.format === "single") return 1;
  if (l.format === "dossier") return 2;
  return d === "virtual" ? 1 : 2;
}

export function fill(text: string, v: Record<string, string>) {
  return text.replace(/\{\{(\w+)\}\}/g, (m, k: string) => v[k] ?? m);
}

export function readImage(file: File): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(file);
  });
}
