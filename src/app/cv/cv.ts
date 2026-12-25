/**
 * The CV maker's data. Production's resume maker works from one master
 * profile and forks a tailored resume per role, without ever changing the
 * master. The same idea here, for academics:
 *
 *   master     everything you could put on a CV. Positions and degrees come
 *              from your profile; papers from your works; presentations,
 *              talks, reviewing and awards from ScholarVault certificates (each
 *              checkable); summaries, teaching, grants, patents, skills and
 *              languages are kept here.
 *   versions   one per purpose (faculty application, industry role, grant
 *              bio, UGC CAS). Each picks its template, its sections and their
 *              order, which lines go in, its own summary and look. Editing a
 *              version never touches the master.
 *   share      a version can have a public link. Opening it counts a view and
 *              tells you (a notice in your inbox).
 *
 * Sample, saved on this device (sv:cv:v1). With real data on: a cv_versions
 * table in Supabase beside production's resume rows.
 */
import { richPlain, richWords } from "@/lib/rich";
import { useEffect, useSyncExternalStore } from "react";
import { WORKS } from "@/app/research/works";
import { credentialsFor, papersFor, type Credential } from "@/app/public/records";
import { years, type Profile } from "@/app/profile/profile";
import { DEMO_ALLOWED, useDemo } from "@/app/demo";
import { useAccountScope, useMe } from "@/app/api";
import { validateCvBackup } from "./backup-validation";

export type Template = "classic" | "modern" | "compact" | "cas" | "folio" | "ledger" | "column" | "journal" | "studio" | "minimal";
export type Purpose = "faculty" | "industry" | "grant" | "cas";
export type SectionKey =
  | "summary"
  | "positions"
  | "education"
  | "journals"
  | "conferences"
  | "talks"
  | "teaching"
  | "grants"
  | "patents"
  | "reviewing"
  | "awards"
  | "skills"
  | "languages"
  | "projects"
  | "certifications"
  | `custom-${string}`;

export const SECTION: Record<SectionKey, string> = {
  summary: "Summary",
  positions: "Positions",
  education: "Education",
  journals: "Journal articles",
  conferences: "Conference papers",
  talks: "Invited talks and chairing",
  teaching: "Teaching and supervision",
  grants: "Grants",
  patents: "Patents",
  reviewing: "Reviewing and service",
  awards: "Awards",
  skills: "Skills",
  languages: "Languages",
  projects: "Projects and initiatives",
  certifications: "Certifications",
};

/** UGC CAS asks for teaching, research and service under its own names. */
export const CAS_NAME: Partial<Record<SectionKey, string>> = {
  positions: "Teaching experience and positions",
  education: "Qualifications",
  teaching: "Category I: Teaching, learning and evaluation",
  journals: "Category II: Research papers in journals",
  conferences: "Category II: Papers presented and published in proceedings",
  talks: "Category II: Invited lectures and chairing",
  grants: "Category II: Research projects",
  patents: "Category II: Patents",
  reviewing: "Category III: Service and peer review",
  awards: "Awards and recognition",
};

export const PURPOSE: Record<Purpose, { label: string; hint: string; template: Template; order: SectionKey[] }> = {
  faculty: {
    label: "Faculty application",
    hint: "Everything, research first",
    template: "classic",
    order: ["summary", "positions", "education", "journals", "conferences", "talks", "grants", "patents", "teaching", "reviewing", "awards"],
  },
  industry: {
    label: "Industry research role",
    hint: "Two pages, skills up top",
    template: "compact",
    order: ["summary", "skills", "positions", "conferences", "journals", "patents", "education", "languages"],
  },
  grant: {
    label: "Grant bio",
    hint: "Short: track record and funding",
    template: "modern",
    order: ["summary", "positions", "education", "grants", "journals", "awards"],
  },
  cas: {
    label: "UGC CAS",
    hint: "In the Scheme's categories",
    template: "cas",
    order: ["positions", "education", "teaching", "journals", "conferences", "talks", "grants", "patents", "reviewing", "awards"],
  },
};

export type Item = {
  id: string;
  section: SectionKey;
  title: string;
  sub?: string;
  year: string;
  /** A ScholarVault certificate number: printed with its check link. */
  check?: string;
  doi?: string;
  from: "ScholarVault" | "Profile" | "Works" | "You";
  /** Skills: the tags. */
  tags?: string[];
  /** Reviewed source text used when reusing this private library item. */
  importedDetail?: string;
};

export type Entry = { id: string; title: string; sub: string; from: string; to?: string };
export type CvPersonal = Partial<Record<"name"|"title"|"institution"|"department"|"country"|"phone"|"email"|"website"|"linkedin"|"location"|"orcid", string>>;
export type CvProfile = Profile & { website?: string; linkedin?: string; location?: string };
export type Master = {
  personal?: CvPersonal;
  entries?: Item[];
  summaries: { id: string; tag: string; text: string }[];
  teaching: Entry[];
  grants: Entry[];
  patents: Entry[];
  skills: { id: string; group: string; tags: string[] }[];
  languages: { id: string; name: string; level: string }[];
};

export type Look = {
  accent: string;
  font: "sans" | "serif" | "arial" | "georgia" | "times";
  lineHeight?: number;
  letterSpacing?: number;
  wordSpacing?: number;
  paragraphSpacing?: number;
  sectionSpacing?: number;
  marginMm?: number;
  ats?: boolean;
  size: number;
  density: "airy" | "normal" | "tight";
  pubStyle: "APA" | "IEEE";
  checks: boolean;
  dois: boolean;
  numbers: boolean;
};

export type Share = { slug: string; owner: string; on: boolean; expires: "7d" | "30d" | "never" | "date"; /** The last day the link opens, when expires is "date" (YYYY-MM-DD). */ until?: string; at: string; views: number; lastView?: string };

export type Version = {
  /** References into this reader's private, local CV library. */
  libraryIds?: string[];
  sourceIds?: string[];
  highlights?: {id:string;value:string;label:string}[];
  pageBreaks?: SectionKey[];
  sectionStyles?: Partial<Record<SectionKey, SectionStyle>>;
  customSections?: Partial<Record<SectionKey, string>>;
  entryLinks?: Record<string, string>;
  id: string;
  name: string;
  purpose: Purpose;
  template: Template;
  /** Rich text (lib/rich.ts): bold, italic, underline, links, lists. */
  summary: string;
  /** What you did in a line's role or project, as rich text, for this version only. Keyed by line id. */
  details?: Record<string, string>;
  order: SectionKey[];
  hidden: SectionKey[];
  /** Lines left out of this version. */
  off: string[];
  /** Keywords added for this version only (from a job or call). */
  extra: string[];
  target: string;
  look: Look;
  share?: Share;
  edited: string;
};

export type SectionStyle = { title?: string; color?: string; background?: string; rule?: boolean; size?: number };
export const isCustomSection = (key: string): key is `custom-${string}` => key.startsWith("custom-");
export const sectionTitle = (v: Version, key: SectionKey) => v.sectionStyles?.[key]?.title?.trim() || (v.template === "cas" ? CAS_NAME[key] : undefined) || SECTION[key] || "Custom section";
export const sectionContent = (v: Version, key: SectionKey) => isCustomSection(key) ? v.customSections?.[key] ?? "" : "";
export const cvMarginMm = (v: Version) => v.look.marginMm ?? (v.template === "compact" || v.look.ats ? 14 : 17);
export const safeCvLink = (value?: string) => { try { const url=new URL(value ?? ""); return ["https:","http:"].includes(url.protocol) ? url.href : undefined; } catch { return undefined; } };

export const ACCENTS = [
  { id: "ink", label: "Ink", value: "#1f1d1a" },
  { id: "amber", label: "Amber", value: "#8a6a22" },
  { id: "green", label: "Green", value: "#2f6b3a" },
  { id: "blue", label: "Blue", value: "#1f4e79" },
  { id: "plum", label: "Plum", value: "#6b2f5a" },
];

const LOOK: Look = { accent: "#8a6a22", font: "sans", size: 11.5, density: "normal", pubStyle: "APA", checks: true, dois: true, numbers: true };

export const SAMPLE_MASTER: Master = {
  summaries: [
    { id: "s-faculty", tag: "Faculty", text: "Assistant Professor working on research data systems for Indian universities: repository metadata, persistent identifiers and the decay of references. Fourteen peer-reviewed papers, a funded seed grant, and two years of teaching database systems and research data management." },
    { id: "s-industry", tag: "Industry", text: "Researcher who builds and measures data systems: search over scholarly records, caching for research portals, and metadata pipelines across ORCID and national repositories. Comfortable from the data model to the deployed service." },
    { id: "s-grant", tag: "Grant", text: "Works on keeping research records findable and checkable in Indian universities. Principal investigator on a seed research grant (2024) on offline-first repository mirrors." },
  ],
  teaching: [
    { id: "t1", title: "Database Systems (BTech, third year)", sub: "Sample Institute of Technology · about 120 students a year", from: "2023" },
    { id: "t2", title: "Research Data Management (MTech elective)", sub: "Sample Institute of Technology", from: "2023" },
    { id: "t3", title: "Co-supervising two PhD scholars", sub: "Research data systems", from: "2024" },
  ],
  grants: [{ id: "g1", title: "Seed research grant, ₹4 lakh (principal investigator)", sub: "Your university (sample) · offline-first repository mirrors", from: "2024" }],
  patents: [{ id: "pt1", title: "Offline-first repository mirror (filed)", sub: "Indian Patent Office (sample)", from: "2025" }],
  skills: [
    { id: "k1", group: "Data systems", tags: ["PostgreSQL", "Search indexing", "Caching", "Metadata pipelines"] },
    { id: "k2", group: "Research methods", tags: ["Bibliometrics", "Survey design", "Statistics in R"] },
    { id: "k3", group: "Programming", tags: ["Python", "TypeScript", "SQL"] },
  ],
  languages: [
    { id: "l1", name: "Tamil", level: "Native" },
    { id: "l2", name: "English", level: "Fluent" },
    { id: "l3", name: "Hindi", level: "Conversational" },
  ],
};

function newVersion(purpose: Purpose, master: Master, name?: string): Version {
  const p = PURPOSE[purpose];
  const tag = purpose === "industry" ? "Industry" : purpose === "grant" ? "Grant" : "Faculty";
  return {
    id: `v-${Math.random().toString(36).slice(2, 8)}`,
    name: name || p.label,
    purpose,
    template: p.template,
    summary: master.summaries.find((s) => s.tag === tag)?.text ?? master.summaries[0]?.text ?? "",
    order: p.order,
    hidden: [],
    off: [],
    extra: [],
    target: "",
    look: { ...LOOK, accent: purpose === "industry" ? "#1f4e79" : purpose === "cas" ? "#1f1d1a" : LOOK.accent, size: purpose === "industry" ? 11 : LOOK.size, density: purpose === "industry" ? "tight" : "normal" },
    edited: new Date().toISOString(),
  };
}

const START = () => {
  const faculty = { ...newVersion("faculty", SAMPLE_MASTER), id: "v-faculty", edited: "2026-12-06T19:20:00+05:30" };
  const industry = { ...newVersion("industry", SAMPLE_MASTER), id: "v-industry", edited: "2026-11-30T11:05:00+05:30" };
  const cas = { ...newVersion("cas", SAMPLE_MASTER), id: "v-cas", edited: "2026-11-12T16:40:00+05:30" };
  faculty.share = { slug: "shyam-r-faculty", owner: "shyam@example.edu", on: true, expires: "30d", at: "2026-12-02T10:00:00+05:30", views: 3, lastView: "2026-12-06T15:12:00+05:30" };
  return { master: SAMPLE_MASTER, versions: [faculty, industry, cas], active: "v-faculty" };
};
export type CvState = ReturnType<typeof START>;

/* ── Store ────────────────────────────────────────────────── */

/**
 * Two stores: the sample (Demo data on, sv:cv:v1) and your own (Demo data off, sv:cv:real:v1), which starts empty,
 * so the sample's teaching, grants and skills never land on a real CV.
 */
const SAMPLE_KEY = "sv:cv:v1";
const REAL_KEY = "sv:cv:real:v1";
const EMPTY_MASTER: Master = { summaries: [], teaching: [], grants: [], patents: [], skills: [], languages: [] };
const REAL_START = (): CvState => ({ master: EMPTY_MASTER, versions: [], active: "" });
const currentMode = (): "sample" | "real" => {
  try {
    return DEMO_ALLOWED && localStorage.getItem("sv:demo") === "on" ? "sample" : "real";
  } catch {
    return "real";
  }
};
let mode = currentMode();
let owner: string | null = null;
const keyNow = () => mode === "sample" ? SAMPLE_KEY : owner ? "sv:cv:real:v2:" + encodeURIComponent(owner) : null;
export function useCvOwner() {
  const [demo] = useDemo();
  const account = useAccountScope();
  const me = useMe();
  return demo ? "demo" : account === "signed-out" ? null : account === "local" ? me.data?.userId ?? null : account;
}
const startNow = () => (mode === "sample" ? START() : REAL_START());
const listeners = new Set<() => void>();
let state: CvState = load();
function load(): CvState {
  try {
    const key = keyNow();
    const raw = key ? localStorage.getItem(key) : null;
    if (raw) return { ...startNow(), ...JSON.parse(raw) };
  } catch {
    /* fall through */
  }
  return startNow();
}
/** The Demo data switch moved: read the other store. */
function sync(nextOwner = owner) {
  const m = currentMode();
  if (m === mode && nextOwner === owner) return;
  owner = nextOwner; mode = m; state = load();
}
function commit(next: CvState,requirePersistence=false) {
  const key = keyNow();
  if (!key) return false;
  try {
    localStorage.setItem(key, JSON.stringify(next));
  } catch {
    if(requirePersistence)return false;
    /* private mode: non-restore edits remain on screen. */
  }
  state = next;
  listeners.forEach((l) => l());
  return true;
}
if (typeof window !== "undefined")
  window.addEventListener("storage", (e) => {
    if (e.key === keyNow()) {
      state = load();
      listeners.forEach((l) => l());
    }
  });

export const useCv = () => {
  const account = useCvOwner();
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => (sync(account), state),
    () => state,
  );
};
/** Bind the local CV store to the signed-in subject even when the CV screen is not mounted. */
export function useCvScopeBridge(){const account=useCvOwner();sync(account);useEffect(()=>{sync(account);return()=>{if(owner===account)sync(null)}},[account]);}
export const cvState = () => (sync(), state);
export const isCvOwner=(account:string|null)=>account!==null&&owner===account;

export function setActive(id: string) {
  commit({ ...state, active: id });
}
export function updateVersion(id: string, patch: Partial<Version>) {
  commit({ ...state, versions: state.versions.map((v) => (v.id === id ? { ...v, ...patch, edited: new Date().toISOString() } : v)) });
}
export function updateLook(id: string, patch: Partial<Look>) {
  const v = state.versions.find((x) => x.id === id);
  if (v) updateVersion(id, { look: { ...v.look, ...patch } });
}
export function createVersion(purpose: Purpose, name: string) {
  const v = {...newVersion(purpose, state.master, name), ...(mode==="real"?{sourceIds: [] as string[]}:{}),order:[...new Set([...PURPOSE[purpose].order,...(state.master.entries??[]).map(e=>e.section)])]};
  commit({ ...state, versions: [v, ...state.versions], active: v.id });
  return v;
}
export function duplicateVersion(id: string) {
  const v = state.versions.find((x) => x.id === id);
  if (!v) return;
  const copy: Version = { ...v, id: `v-${Math.random().toString(36).slice(2, 8)}`, name: `${v.name} (copy)`, share: undefined, edited: new Date().toISOString() };
  commit({ ...state, versions: [copy, ...state.versions], active: copy.id });
  return copy;
}
export function removeVersion(id: string) {
  const versions = state.versions.filter((v) => v.id !== id);
  commit({ ...state, versions, active: state.active === id ? (versions[0]?.id ?? "") : state.active });
}
export function restoreVersion(v: Version, at: number) {
  const versions = [...state.versions];
  versions.splice(at, 0, v);
  commit({ ...state, versions, active: v.id });
}
export function updateMaster(patch: Partial<Master>) {
  commit({ ...state, master: { ...state.master, ...patch } });
}
/** Settings → reset the sample: only the sample store; your own CV is never touched. */
export function resetCv() {
  try {
    localStorage.removeItem(SAMPLE_KEY);
  } catch {
    /* private mode */
  }
  if (mode !== "sample") return;
  state = START();
  listeners.forEach((l) => l());
}
/** Demo off: start your own CV again, empty (undo restores it from the snapshot). */
export function clearMyCv(expectedOwner:string|null) {
  if(!isCvOwner(expectedOwner))return;
  if (mode === "sample") return resetCv();
  commit(REAL_START());
}
export function legacyCvExists() {
  try { return !!localStorage.getItem(REAL_KEY); } catch { return false; }
}
export function recoverLegacyCv() {
  if (!owner || mode !== "real" || state.versions.length) return false;
  try { return importBackup(localStorage.getItem(REAL_KEY) ?? "",owner); } catch { return false; }
}
/** Replace everything from a backup file. Returns false when the file isn't one. */
export function importBackup(json: string, expectedOwner:string|null) {
  try {
    const d = validateCvBackup(JSON.parse(json));
    if (!isCvOwner(expectedOwner)||!keyNow()||!d)return false;
    return commit({master:d.master,versions:d.versions,active:d.active},true);
  } catch {
    return false;
  }
}

/* ── Sharing: a public link that counts its views ─────────── */

export const cvUrl = (slug: string) => `/cv/${encodeURIComponent(slug)}`;
const EXPIRES: Record<Exclude<Share["expires"], "date">, number> = { "7d": 7, "30d": 30, never: 0 };
export function shareOn(id: string, profileName: string, owner: string) {
  const v = state.versions.find((x) => x.id === id);
  if (!v) return;
  const base = `${profileName}-${v.purpose}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const slug = v.share?.slug ?? (state.versions.some((x) => x.share?.slug === base) ? `${base}-${v.id.slice(2)}` : base);
  updateVersion(id, { share: { slug, owner, on: true, expires: v.share?.expires ?? "30d", at: new Date().toISOString(), views: v.share?.views ?? 0, lastView: v.share?.lastView } });
}
export function shareSet(id: string, patch: Partial<Share>) {
  const v = state.versions.find((x) => x.id === id);
  if (v?.share) updateVersion(id, { share: { ...v.share, ...patch } });
}
export function shareExpired(s: Share, now = Date.now()) {
  // A chosen date: the link opens through the end of that day, India time.
  if (s.expires === "date") return !!s.until && now > new Date(`${s.until}T23:59:59+05:30`).getTime();
  const days = EXPIRES[s.expires];
  return days > 0 && now - new Date(s.at).getTime() > days * 86400000;
}
export function findShared(slug: string) {
  return state.versions.find((v) => v.share?.slug === slug);
}
/** Called by the public page: counts the view and returns whether to notify. */
export function countView(slug: string) {
  const v = findShared(slug);
  if (!v?.share) return null;
  commit({ ...state, versions: state.versions.map((x) => (x.id === v.id ? { ...x, share: { ...x.share!, views: x.share!.views + 1, lastView: new Date().toISOString() } } : x)) });
  return v;
}

/* ── Lines: the master record as CV lines ─────────────────── */

const isPresentation = (c: Credential) => !/award|review|chair|talk|attend|particip/i.test(`${c.kind} ${c.for}`);

export function buildItems(master: Master, profile: Profile, email: string, demo: boolean): Item[] {
  const certs = credentialsFor(email, demo).filter((c) => c.status === "issued");
  const items: Item[] = [];
  profile.positions.filter((e) => e.role).forEach((e) => items.push({ id: e.id, section: "positions", title: e.role, sub: e.place, year: years(e), from: "Profile" }));
  profile.education.filter((e) => e.role).forEach((e) => items.push({ id: e.id, section: "education", title: e.role, sub: e.place, year: years(e), from: "Profile" }));

  // Papers: your works. A paper presented at a ScholarVault conference carries its certificate.
  // The sample works are a design reference only: with the sample switch off they are not yours.
  if (demo)
    WORKS.filter((w) => !w.flag)
      .sort((a, b) => b.year - a.year)
      .forEach((w) => {
        const cert = certs.find((c) => isPresentation(c) && c.for.toLowerCase().includes(w.title.toLowerCase().slice(0, 24)));
        items.push({ id: w.id, section: w.kind === "journal" ? "journals" : "conferences", title: w.title, sub: w.venue.replace(/ \(sample\)$/, ""), year: String(w.year), doi: w.doi, check: cert?.number, from: cert ? "ScholarVault" : "Works" });
      });
  papersFor(email, demo)
    .filter((p) => p.decision === "accepted")
    .forEach((p) => items.push({ id: p.reference, section: "conferences", title: `${p.title} (accepted)`, sub: `${p.edition.name}, to be presented ${p.edition.dates}`, year: "2027", from: "ScholarVault" }));

  certs.forEach((c) => {
    const k = `${c.kind} ${c.for}`.toLowerCase();
    const section: SectionKey | null = k.includes("award") ? "awards" : k.includes("review") ? "reviewing" : k.includes("chair") || k.includes("talk") ? "talks" : isPresentation(c) ? "conferences" : "certifications";
    if (!section) return;
    items.push({ id: c.number, section, title: c.for.replace(/^Presented /, ""), sub: `${c.edition.name}, ${c.edition.series}`, year: c.issuedAt.slice(0, 4), check: c.number, from: "ScholarVault" });
  });
  if (demo) items.push({ id: "own-award-1", section: "awards", title: "Young Researcher Award", sub: "State science council (sample)", year: "2025", from: "You" });

  const entry = (section: SectionKey) => (e: Entry) => items.push({ id: e.id, section, title: e.title, sub: e.sub, year: e.to ? `${e.from}–${e.to}` : section === "teaching" ? `${e.from}–` : e.from, from: "You" });
  master.teaching.forEach(entry("teaching"));
  master.grants.forEach(entry("grants"));
  master.patents.forEach(entry("patents"));
  master.skills.forEach((s) => items.push({ id: s.id, section: "skills", title: s.group, tags: s.tags, year: "", from: "You" }));
  master.languages.forEach((l) => items.push({ id: l.id, section: "languages", title: l.name, sub: l.level, year: "", from: "You" }));
  items.push(...(master.entries ?? []).map(e => ({...e,from:"You" as const,check:undefined})));
  return items;
}

/** Author line for a paper. Co-author names are not in the sample, so it never invents them. */
export function citation(item: Item, style: Look["pubStyle"], name: string) {
  if (item.from === "You" || item.id.startsWith("import-")) return item.title;
  const w = WORKS.find((x) => x.id === item.id);
  const others = w && w.authors > 1 ? " et al." : "";
  const venue = item.sub ?? "";
  if (style === "IEEE") return `${name}${others}, “${item.title},” ${venue}, ${item.year}.`;
  return `${name}${others} (${item.year}). ${item.title}. ${venue}.`;
}

/* ── Checks: what a committee or a recruiter will notice ──── */

const STOP = new Set(
  "a an and are as at be by for from has have in is it its of on or that the this to was were will with we you your our their they who which what when where how than then also can may must should about into over more most other such only not no any all each per via using use used across within between among based new well very job role candidate experience work team years year required preferred ability strong excellent including include includes responsibilities position apply applicants applications university institute department faculty professor assistant associate".split(
    " ",
  ),
);

export function keywords(text: string, max = 14) {
  const counts = new Map<string, number>();
  const words = text.toLowerCase().match(/[a-z][a-z+#.-]{2,}/g) ?? [];
  words.forEach((w) => {
    const t = w.replace(/[.-]+$/, "");
    if (t.length < 4 || STOP.has(t)) return;
    counts.set(t, (counts.get(t) ?? 0) + 1);
  });
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .slice(0, max)
    .map(([w]) => w);
}

export type Check = { id: string; ok: boolean; label: string; detail: string; fix?: "profile" | "summary" | "content" | "design" };

export function runChecks(v: Version, items: Item[], profile: Profile, email: string, pages: number, orcidOk: (s: string) => boolean): Check[] {
  const on = items.filter((i) => !v.off.includes(i.id) && !v.hidden.includes(i.section) && v.order.includes(i.section));
  const words = richWords(v.summary);
  const dated = on.filter((i) => i.section !== "skills" && i.section !== "languages");
  const undated = dated.filter((i) => !i.year);
  const papers = on.filter((i) => i.section === "journals" || i.section === "conferences");
  const withDoi = papers.filter((i) => i.doi);
  const checkable = on.filter((i) => i.check);
  const limit = v.purpose === "industry" || v.purpose === "grant" ? 2 : 0;
  return [
    { id: "contact", ok: !!email && !!profile.institution, label: "Contact and affiliation", detail: email && profile.institution ? `${email} · ${profile.institution}` : "Add your institution in your profile", fix: "profile" },
    { id: "orcid", ok: orcidOk(profile.orcid), label: "ORCID iD", detail: orcidOk(profile.orcid) ? `${profile.orcid} passes ORCID's checksum` : "Missing or mistyped", fix: "profile" },
    {
      id: "summary",
      ok: !v.order.includes("summary") || (words >= 35 && words <= 120),
      label: "Summary length",
      detail: !v.order.includes("summary") ? "This version has no summary" : `${words} words; 35 to 120 reads best`,
      fix: "summary",
    },
    { id: "dates", ok: undated.length === 0, label: "Every line has a year", detail: undated.length ? `${undated.length} without a year` : `All ${dated.length} dated`, fix: "content" },
    { id: "doi", ok: papers.length === 0 || withDoi.length === papers.length, label: "Papers with a DOI", detail: `${withDoi.length} of ${papers.length}${papers.length - withDoi.length ? "; accepted papers get one when published" : ""}` },
    { id: "checkable", ok: checkable.length > 0, label: "Lines anyone can check", detail: `${checkable.length} link to a ScholarVault record${v.look.checks ? "" : " (hidden in this version)"}`, fix: "design" },
    { id: "length", ok: !limit || pages <= limit, label: "Length", detail: limit ? `${pages} ${pages === 1 ? "page" : "pages"}; ${PURPOSE[v.purpose].label.toLowerCase()}s are usually ${limit} at most` : `${pages} ${pages === 1 ? "page" : "pages"}; a full academic CV can run long`, fix: "content" },
  ];
}

/** Every word on the CV, for matching against a job or a call. */
export function cvText(v: Version, items: Item[]) {
  const on = items.filter((i) => !v.off.includes(i.id) && !v.hidden.includes(i.section) && v.order.includes(i.section));
  return [richPlain(v.summary), ...v.order.filter(k=>!v.hidden.includes(k)&&isCustomSection(k)).map(k=>richPlain(sectionContent(v,k))), ...on.map((i) => `${i.title} ${i.sub ?? ""} ${(i.tags ?? []).join(" ")} ${richPlain(v.details?.[i.id] ?? "")}`), ...v.extra].join(" ").toLowerCase();
}
