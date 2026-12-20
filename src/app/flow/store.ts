/**
 * The sample round trip between an author and the organizers, shared by both
 * sides of the app:
 *
 *   paper        organizer asks for changes → the author ticks off each note
 *                and sends a revised file → it comes back to Screening as v2
 *                → pass or decline. The newest file is always the one shown.
 *   certificate  the author asks for a correction → the organizers approve
 *                (re-issue from the template or upload a corrected PDF) or
 *                decline → the old number shows "Replaced" on its public page.
 *   inbox        every step leaves a notice for the other side: a toast, a
 *                sound if sounds are on, and a row in the bell's inbox.
 *
 * Sample only. It lives in this browser's localStorage, so two tabs (one as
 * the author, one as the organizer) see each other's steps. Nothing is sent
 * and nothing touches Supabase. Settings → "Reset the sample" starts over.
 */
import { useSyncExternalStore } from "react";
import type { Credential, PaperEvent } from "@/app/public/records";
import { SEEN_CREDENTIALS } from "@/app/public/records";

/** Who a notice is for: an author, a conference's organizers, or the ScholarVault team (us). */
export type Side = "author" | "organizer" | "platform";

export type PaperFile = {
  v: number;
  name: string;
  /** Bytes. */
  size: number;
  /** SHA-256 in hex. Real for files uploaded here; sample for the seeded ones. */
  sha: string;
  at: string;
  /** A note the author sent with this version. */
  note?: string;
  /** Only for files uploaded in this browser session: an object URL to view it. */
  url?: string;
};
export type ChangeNote = { id: string; text: string; done: boolean; reply: string };
export type PaperFlow = {
  status: "with_us" | "changes" | "revised" | "passed" | "declined";
  files: PaperFile[];
  ask?: { round: number; at: string; due: string; from: string; notes: ChangeNote[] };
  reason?: string;
  events: PaperEvent[];
};

export type CorrectionField = "recipient" | "kind" | "for" | "dates" | "other";
export const FIELD_LABEL: Record<CorrectionField, string> = {
  recipient: "Name as printed",
  kind: "Certificate type",
  for: "What it's for",
  dates: "Conference dates",
  other: "Something else",
};
export type Correction = {
  id: string;
  number: string;
  recipient: string;
  at: string;
  /** `label`: on real requests, the holder's own choice ("Printed wrong"), shown instead of the field name. */
  items: { field: CorrectionField; now: string; should: string; label?: string }[];
  why: string;
  proof?: string;
  status: "open" | "approved" | "declined" | "withdrawn";
  decidedAt?: string;
  answer?: string;
  replacement?: string;
  via?: "template" | "upload";
};

/** What a notice is about; production's conference_notifications.notification_type, grouped. */
export type NoticeKind = "paper" | "certificate" | "payment" | "review" | "conference" | "deadline" | "check" | "platform";
/** Who sent it: a conference's organizers, the ScholarVault team, or the system on your behalf. */
export type NoticeSource = "organizer" | "scholarvault" | "system";

/**
 * One notice for one person. Maps to a row of production's
 * conference_notifications (user_id, notification_type → kind, title, body,
 * action_url → href, read_at → read, created_at → at), plus what the inbox
 * needs that production lacks: source, action (it needs you), due, ref,
 * snoozed and archived. ScholarVault-team notices would live in their own
 * table (platform_notices), fanned out per person the same way.
 */
export type Notice = {
  id: string;
  side: Side;
  kind?: NoticeKind;
  source?: NoticeSource;
  /** Waiting on you; it stays in "Needs you" until it's done or archived. */
  action?: boolean;
  /** When the thing it asks is due (YYYY-MM-DD). */
  due?: string;
  /** The paper reference or certificate number it's about. */
  ref?: string;
  /** Hidden from the inbox until then (ISO). */
  snoozed?: string;
  title: string;
  body?: string;
  at: string;
  read?: boolean;
  archived?: boolean;
  href?: string;
  from?: string;
  /** Toasted already, in some tab. */
  shown?: boolean;
};

type State = {
  v: 1;
  seq: number;
  papers: Record<string, PaperFlow>;
  corrections: Correction[];
  /** Certificates issued here (corrected re-issues). */
  issued: Credential[];
  /** Old number → what replaced it. */
  replaced: Record<string, { by: string; reason: string; at: string }>;
  inbox: Notice[];
  /** Certificates whose "just issued" moment has been shown. */
  celebrated: string[];
  /** Calls for papers you saved (saved_conference_editions in production). Missing in older samples: read through savedCalls(). */
  saved?: string[];
  /** What you asked the ScholarVault team (expert reviews, help, feedback). Missing in older samples: read through teamRequests(). */
  requests?: TeamRequest[];
};

const KEY = "sv:flow:v3";
const YOU = "shyam@example.edu";
const iso = (d = new Date()) => d.toISOString();
const ago = (hours: number) => iso(new Date(Date.now() - hours * 3600_000));

/** A stable sample fingerprint, so the seeded files look like files and never claim to be real. */
function sampleSha(seed: string) {
  let h = 2166136261;
  let out = "";
  for (let i = 0; out.length < 64; i++) {
    h ^= seed.charCodeAt(i % seed.length) + i;
    h = Math.imul(h, 16777619) >>> 0;
    out += h.toString(16).padStart(8, "0");
  }
  return out.slice(0, 64);
}

function seed(): State {
  const file = (name: string, size: number, at: string): PaperFile => ({ v: 1, name, size, sha: sampleSha(name), at });
  return {
    v: 1,
    seq: 0,
    papers: {
      "SV-ICDS-261205-7A1": { status: "with_us", files: [file("retraction-signals.pdf", 1_887_436, "2026-12-05T18:42:00+05:30")], events: [] },
      "SV-ICDS-261130-2F9": {
        status: "changes",
        files: [file("ai-disclosure-rubric.pdf", 1_204_224, "2026-11-30T12:00:00+05:30")],
        ask: {
          round: 1,
          at: "2026-12-05T16:10:00+05:30",
          due: "2026-12-14",
          from: "ICDS programme committee",
          notes: [
            { id: "n1", text: "Say how the forty volunteers were chosen.", done: false, reply: "" },
            { id: "n2", text: "Add one example of a disclosure before and after the rubric.", done: false, reply: "" },
          ],
        },
        events: [],
      },
      "SV-ICDS-261128-4C2": { status: "passed", files: [file("edge-caching-portals.pdf", 2_310_144, "2026-11-28T10:12:00+05:30")], events: [] },
      "SV-ICDS-261127-9B3": { status: "passed", files: [file("regional-theses-poster.pdf", 3_145_728, "2026-11-27T09:00:00+05:30")], events: [] },
    },
    corrections: [],
    issued: [],
    replaced: {},
    inbox: [
      { id: "seed-1", side: "author", kind: "paper", source: "organizer", action: true, due: "2026-12-14", ref: "SV-ICDS-261130-2F9", title: "Small changes asked on SV-ICDS-261130-2F9", body: "Two notes from the ICDS programme committee. Send the revised file by 14 Dec.", at: "2026-12-05T16:10:00+05:30", href: "/p/SV-ICDS-261130-2F9", from: "ICDS 2027", shown: true },
      { id: "seed-3", side: "author", kind: "review", source: "organizer", action: true, due: "2026-12-12", title: "Review invitation: one paper on edge caching", body: "ICDS 2027 asks you to review one paper in Systems and infrastructure. Reviews are due 2 Jan; please answer by 12 Dec.", at: "2026-12-06T09:20:00+05:30", href: "/review/invitations", from: "ICDS 2027", shown: true },
      { id: "seed-4", side: "author", kind: "certificate", source: "organizer", ref: "SVC-ICDS26-000203", title: "Your certificate of session chairing is ready", body: "ICDS 2026 issued it to you. Add it to LinkedIn, share it, or check it any time.", at: "2026-12-04T11:05:00+05:30", href: "/research/certificates", from: "ICDS 2026", shown: true },
      { id: "seed-5", side: "author", kind: "conference", source: "organizer", title: "Camera-ready template is out", body: "ICDS 2027 has published the camera-ready template and the formatting checklist. It applies once your paper is accepted.", at: "2026-12-03T17:40:00+05:30", href: "/c/icds-2027", from: "ICDS 2027", shown: true, read: true },
      { id: "seed-6", side: "author", kind: "deadline", source: "system", due: "2026-12-09", title: "A call you saved closes in 3 days", body: "Abstracts for the national conference on research analytics you saved are due 9 Dec.", at: "2026-12-06T07:00:00+05:30", href: "/research/conferences", from: "ScholarVault", shown: true },
      { id: "seed-7", side: "author", kind: "check", source: "system", ref: "SV-ICDS-261205-7A1", title: "Integrity check finished", body: "retraction-signals.pdf: every reference resolved, no cited site on the risk list, and two phrases repeated inside the draft.", at: "2026-12-05T19:02:00+05:30", href: "/research/integrity", from: "ScholarVault", shown: true, read: true },
      { id: "seed-8", side: "author", kind: "platform", source: "scholarvault", title: "Planned maintenance on Sunday", body: "On 8 Dec from 02:00 to 02:30 IST uploads pause. Everything else stays open, and nothing you've saved is affected.", at: "2026-12-02T12:00:00+05:30", from: "ScholarVault team", shown: true, read: true },
      { id: "seed-2", side: "organizer", title: "4 papers waiting in Screening", body: "The oldest arrived 31 hours ago.", at: ago(2), href: "/organize/screening", from: "ICDS 2027", shown: true },
    ],
    celebrated: [...SEEN_CREDENTIALS],
    saved: ["ncra-2027"],
    requests: SEED_REQUESTS,
  };
}

/* ── the store ───────────────────────────────────────────── */

let cache: State | null = null;
const listeners = new Set<() => void>();

function load(): State {
  if (cache) return cache;
  try {
    const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as State) : null;
    cache = parsed?.v === 1 ? parsed : seed();
  } catch {
    cache = seed();
  }
  return cache;
}

function save(next: State) {
  cache = next;
  try {
    // Object URLs only mean something in this tab; keep them out of storage.
    const stored: State = { ...next, papers: Object.fromEntries(Object.entries(next.papers).map(([k, p]) => [k, { ...p, files: p.files.map(({ url: _url, ...f }) => f) }])) };
    localStorage.setItem(KEY, JSON.stringify(stored));
  } catch {
    /* private mode or full: the sample still works in this tab */
  }
  listeners.forEach((l) => l());
}

if (typeof window !== "undefined")
  window.addEventListener("storage", (e) => {
    if (e.key !== KEY) return;
    // Another tab moved the sample on; keep this tab's file links.
    const local = cache;
    cache = null;
    const fresh = load();
    if (local)
      for (const [ref, p] of Object.entries(fresh.papers))
        p.files = p.files.map((f) => ({ ...f, url: local.papers[ref]?.files.find((x) => x.v === f.v && x.sha === f.sha)?.url }));
    listeners.forEach((l) => l());
  });

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/* ── real data overlay (12 Dec 2026) ──────────────────────
 * With Demo data off, the designed pages read the account's real papers through this same store: setRealPapers()
 * puts each paper's flow (files, the committee's asks, status) over the sample state, and the actions below talk to
 * the server instead of this browser. The designed components don't change.
 */
let realFlows: Record<string, PaperFlow> | null = null;
let realIds: Record<string, string> = {};
let realSender: ((id: string, file: File, response: string, abstract?:string) => Promise<void>) | null = null;
let overlay: { base: State; out: State } | null = null;
function view(): State {
  const base = load();
  if (!realFlows) return base;
  if (overlay?.base !== base) overlay = { base, out: { ...base, papers: realFlows } };
  return overlay.out;
}
/** The submission id behind a real paper reference (Demo data off). */
export const realPaperId = (ref: string): string | null => realIds[ref] ?? null;

export function setRealPapers(flows: Record<string, PaperFlow> | null, ids: Record<string, string> = {}, send: typeof realSender = null) {
  // Keep ticks and replies the author already made on this device for an ask that is still open.
  if (flows && realFlows)
    for (const [ref, f] of Object.entries(flows)) {
      const old = realFlows[ref]?.ask;
      if (f.ask && old) f.ask.notes = f.ask.notes.map((n) => old.notes.find((o) => o.id === n.id) ?? n);
    }
  realFlows = flows;
  realIds = ids;
  realSender = send;
  overlay = null;
  listeners.forEach((l) => l());
}
function updateReal(ref: string, fn: (f: PaperFlow) => PaperFlow) {
  if (!realFlows?.[ref]) return false;
  realFlows = { ...realFlows, [ref]: fn(realFlows[ref]) };
  overlay = null;
  listeners.forEach((l) => l());
  return true;
}

export function useFlow(): State {
  return useSyncExternalStore(subscribe, view, view);
}
export const readFlow = load;

function update(fn: (s: State) => State) {
  save(fn(load()));
}

function notice(s: State, n: Omit<Notice, "id" | "at">): State {
  const seq = s.seq + 1;
  return { ...s, seq, inbox: [{ ...n, id: `n${Date.now()}-${seq}`, at: iso() }, ...s.inbox] };
}

function event(e: Omit<PaperEvent, "id" | "at">): PaperEvent {
  return { ...e, id: `f${Date.now()}`, at: iso() };
}

function paper(s: State, ref: string): PaperFlow {
  return s.papers[ref] ?? { status: "with_us", files: [], events: [] };
}

/* ── paper: organizer side ───────────────────────────────── */

export function askChanges(ref: string, notes: string[], { to, due, from = "ICDS screening team" }: { to: string; due: string; from?: string }) {
  update((s) => {
    const p = paper(s, ref);
    const round = (p.ask?.round ?? 0) + 1;
    const next: PaperFlow = {
      ...p,
      status: "changes",
      ask: { round, at: iso(), due, from, notes: notes.map((text, i) => ({ id: `r${round}-${i}`, text, done: false, reply: "" })) },
      events: [...p.events, event({ kind: "screening", title: round > 1 ? "More changes asked" : "Changes asked before review", body: notes.join(" "), email: { template: "Changes requested", to, status: "delivered" } })],
    };
    return notice({ ...s, papers: { ...s.papers, [ref]: next } }, { side: "author", kind: "paper", source: "organizer", action: true, due, ref, title: `Changes asked on ${ref}`, body: `${notes.length} ${notes.length === 1 ? "note" : "notes"} from ${from}. Send the revised file on your paper's page.`, href: `/p/${ref}`, from: "ICDS 2027" });
  });
}

export function passPaper(ref: string, to: string) {
  update((s) => {
    const p = paper(s, ref);
    const next: PaperFlow = { ...p, status: "passed", events: [...p.events, event({ kind: "screening", title: "Passed the first check", body: p.files.length > 1 ? `Version ${p.files.length} went to the reviewers.` : "Now with the reviewers.", email: { template: "Screening update", to, status: "delivered" } })] };
    return notice({ ...s, papers: { ...s.papers, [ref]: next } }, { side: "author", kind: "paper", source: "organizer", ref, title: `${ref} passed the first check`, body: "It's with the reviewers now. Nothing for you to do.", href: `/p/${ref}`, from: "ICDS 2027" });
  });
}

export function declinePaper(ref: string, reason: string, to: string) {
  update((s) => {
    const p = paper(s, ref);
    const next: PaperFlow = { ...p, status: "declined", reason, events: [...p.events, event({ kind: "screening", title: "Not taken to review", body: reason, email: { template: "Screening update", to, status: "delivered" } })] };
    return notice({ ...s, papers: { ...s.papers, [ref]: next } }, { side: "author", kind: "paper", source: "organizer", ref, title: `${ref} wasn't taken to review`, body: reason, href: `/p/${ref}`, from: "ICDS 2027" });
  });
}

/* ── paper: author side ──────────────────────────────────── */

export function tickNote(ref: string, id: string, done: boolean) {
  if (updateReal(ref, (p) => (p.ask ? { ...p, ask: { ...p.ask, notes: p.ask.notes.map((n) => (n.id === id ? { ...n, done } : n)) } } : p))) return;
  update((s) => {
    const p = paper(s, ref);
    if (!p.ask) return s;
    return { ...s, papers: { ...s.papers, [ref]: { ...p, ask: { ...p.ask, notes: p.ask.notes.map((n) => (n.id === id ? { ...n, done } : n)) } } } };
  });
}

export function replyNote(ref: string, id: string, reply: string) {
  if (updateReal(ref, (p) => (p.ask ? { ...p, ask: { ...p.ask, notes: p.ask.notes.map((n) => (n.id === id ? { ...n, reply } : n)) } } : p))) return;
  update((s) => {
    const p = paper(s, ref);
    if (!p.ask) return s;
    return { ...s, papers: { ...s.papers, [ref]: { ...p, ask: { ...p.ask, notes: p.ask.notes.map((n) => (n.id === id ? { ...n, reply } : n)) } } } };
  });
}

export function sendRevision(ref: string, file: Omit<PaperFile, "v" | "at">, abstract?:string) {
  // A real paper: the file goes to the server as the next version of the same submission.
  if (realFlows?.[ref] && realIds[ref] && realSender) {
    const f = realFlows[ref];
    const answers = (f.ask?.notes ?? []).map((n, i) => `${i + 1}. ${n.done ? "Done" : "Not yet"}: ${n.text}${n.reply ? ` (Reply: ${n.reply})` : ""}`).join("\n");
    const response = [file.note, answers].filter(Boolean).join("\n\n") || "Revised version attached.";
    return (async () => {
      const blob = await fetch(file.url!).then((r) => r.blob());
      await realSender!(realIds[ref], new File([blob], file.name, { type: blob.type || "application/pdf" }), response.length >= 20 ? response : `${response} Revised version attached.`, abstract);
      updateReal(ref, (p) => ({ ...p, status: "revised", files: [...p.files, { ...file, v: p.files.length + 1, at: iso() }] }));
    })();
  }
  update((s) => {
    const p = paper(s, ref);
    const v = p.files.length + 1;
    const done = p.ask?.notes.filter((n) => n.done).length ?? 0;
    const total = p.ask?.notes.length ?? 0;
    const next: PaperFlow = {
      ...p,
      status: "revised",
      files: [...p.files, { ...file, v, at: iso() }],
      events: [...p.events, event({ kind: "revision", title: `Revised version sent (v${v})`, body: total ? `${done} of ${total} notes marked done.${file.note ? ` Note: ${file.note}` : ""}` : file.note })],
    };
    // What the author was asked is answered: its notice leaves "Needs you".
    const inbox = s.inbox.map((n) => (n.side === "author" && n.kind === "paper" && n.ref === ref && n.action ? { ...n, action: false, archived: true, read: true } : n));
    return notice({ ...s, inbox, papers: { ...s.papers, [ref]: next } }, { side: "organizer", title: `Revised paper: ${ref} (v${v})`, body: total ? `${done} of ${total} notes addressed. It's back in Screening.` : "It's back in Screening.", href: "/organize/screening", from: "Shyam R" });
  });
}

/* ── certificates ────────────────────────────────────────── */

export function requestCorrection(c: Omit<Correction, "id" | "at" | "status">) {
  update((s) => {
    const id = `c${Date.now()}`;
    const next = { ...s, corrections: [{ ...c, id, at: iso(), status: "open" as const }, ...s.corrections] };
    return notice(next, { side: "organizer", title: `Correction asked on ${c.number}`, body: c.items.map((i) => `${FIELD_LABEL[i.field]}: ${i.should}`).join(" · "), href: "/organize/corrections", from: c.recipient });
  });
}

export function withdrawCorrection(id: string) {
  update((s) => ({ ...s, corrections: s.corrections.map((c) => (c.id === id ? { ...c, status: "withdrawn" as const, decidedAt: iso() } : c)) }));
}

/** Re-issues with the corrections applied. Returns the new number. */
export function approveCorrection(id: string, old: Credential, via: "template" | "upload"): string {
  let number = "";
  update((s) => {
    const c = s.corrections.find((x) => x.id === id);
    if (!c) return s;
    // The next number after the sample's last certificate (000203), counting re-issues made here.
    number = `SVC-ICDS26-${String(204 + s.issued.length).padStart(6, "0")}`;
    const set = (f: CorrectionField) => c.items.find((i) => i.field === f)?.should;
    const fresh: Credential = {
      ...old,
      number,
      status: "issued",
      recipient: set("recipient") ?? old.recipient,
      kind: set("kind") ?? old.kind,
      for: set("for") ?? old.for,
      edition: { ...old.edition, dates: set("dates") ?? old.edition.dates },
      issuedAt: iso().slice(0, 10),
      revokedAt: undefined,
      reason: undefined,
      supersededBy: undefined,
    };
    const reason = `Replaced to correct: ${c.items.map((i) => FIELD_LABEL[i.field].toLowerCase()).join(", ")}.`;
    const next: State = {
      ...s,
      issued: [...s.issued, fresh],
      replaced: { ...s.replaced, [old.number]: { by: number, reason, at: iso() } },
      corrections: s.corrections.map((x) => (x.id === id ? { ...x, status: "approved" as const, decidedAt: iso(), replacement: number, via } : x)),
    };
    return notice(next, { side: "author", kind: "certificate", source: "organizer", ref: number, title: "Your corrected certificate is ready", body: `${number} replaces ${old.number}. The old number now points to the new one.`, href: "/research/certificates", from: old.edition.organizer });
  });
  return number;
}

export function declineCorrection(id: string, answer: string) {
  update((s) => {
    const c = s.corrections.find((x) => x.id === id);
    if (!c) return s;
    const next = { ...s, corrections: s.corrections.map((x) => (x.id === id ? { ...x, status: "declined" as const, decidedAt: iso(), answer } : x)) };
    return notice(next, { side: "author", kind: "certificate", source: "organizer", ref: c.number, title: `Correction on ${c.number} not made`, body: answer, href: "/research/certificates", from: "ICDS organizers" });
  });
}

export function celebrate(number: string) {
  update((s) => (s.celebrated.includes(number) ? s : { ...s, celebrated: [...s.celebrated, number] }));
}

/* ── writing to a conference's organizers about a paper ─── */

export type PaperTopic = "question" | "authors" | "withdraw";
export const TOPIC_LABEL: Record<PaperTopic, string> = { question: "A question", authors: "Change the author list", withdraw: "Withdraw this paper" };

/**
 * The author writes to the organizers about one paper. The organizers get it
 * in their inbox, needing an answer; the paper's history records it; the
 * author gets a receipt. In production: a row in conference_notifications for
 * each organizer of the edition, and an email from Resend.
 */
export function writeToOrganizers(ref: string, topic: PaperTopic, text: string, edition: string) {
  update((s) => {
    const p = paper(s, ref);
    const next: PaperFlow = { ...p, events: [...p.events, event({ kind: "screening", title: `You wrote to the organizers: ${TOPIC_LABEL[topic].toLowerCase()}`, body: text })] };
    const withOrganizers = notice({ ...s, papers: { ...s.papers, [ref]: next } }, { side: "organizer", kind: "paper", source: "organizer", action: true, ref, title: `${TOPIC_LABEL[topic]}: ${ref}`, body: text, href: "/organize/inbox", from: "An author", shown: true });
    return notice(withOrganizers, { side: "author", kind: "paper", source: "system", ref, title: `Sent to the ${edition} organizers`, body: `${TOPIC_LABEL[topic]} about ${ref}. Their answer comes back here.`, href: `/p/${ref}`, from: "ScholarVault", read: true });
  });
}

/* ── asking the ScholarVault team ─────────────────────────── */

export type TeamTopic = "expert_review" | "evidence" | "help" | "bug" | "idea";
export const TEAM_TOPIC: Record<TeamTopic, string> = { expert_review: "Expert review of a conference", evidence: "Check my evidence", help: "Help with something", bug: "Something's broken", idea: "An idea" };
/**
 * One request to us. In production: a row in a team_requests table (and
 * production's /api/submit-doubt for expert reviews), with a notice to the
 * team's console and an email; the team's answer is a notice back to you.
 */
export type TeamRequest = { id: string; topic: TeamTopic; subject: string; body: string; ref?: string; at: string; status: "open" | "answered"; answer?: string; answeredAt?: string };

/** One answered request, so the round trip has something to show from the start. */
const SEED_REQUESTS: TeamRequest[] = [
  {
    id: "req-seed-1",
    topic: "expert_review",
    subject: "Global Summit on Engineering",
    body: "The automated check said caution. The organizers say they're indexed in Scopus. Can someone look?",
    ref: "globalsummit-eng.example",
    at: "2026-11-20T10:00:00+05:30",
    status: "answered",
    answer: "We checked their Scopus claim against the Scopus source list: they're not in it. Their 2025 proceedings went to a publisher that has since been delisted. We'd avoid it.",
    answeredAt: "2026-11-21T15:30:00+05:30",
  },
];

export const teamRequests = (s: State) => s.requests ?? SEED_REQUESTS;

/** Ask us something. The team sees it in their queue; you get a receipt now and their answer later, in your inbox. */
export function askTeam(r: { topic: TeamTopic; subject: string; body: string; ref?: string }) {
  update((s) => {
    const req: TeamRequest = { ...r, id: `req${Date.now()}`, at: iso(), status: "open" };
    const withTeam = notice({ ...s, requests: [req, ...teamRequests(s)] }, { side: "platform", kind: "platform", source: "scholarvault", action: true, ref: req.id, title: `${TEAM_TOPIC[r.topic]}: ${r.subject}`, body: r.body, from: YOU, shown: true });
    return notice(withTeam, { side: "author", kind: "platform", source: "scholarvault", ref: req.id, title: "The ScholarVault team has your request", body: `${TEAM_TOPIC[r.topic]}: ${r.subject}. We answer within two working days, here and by email.`, href: "/research/help", from: "ScholarVault team", read: true });
  });
}

/**
 * The team answers a request (the Team console). The request closes, its
 * notice leaves the team's queue, and the answer reaches the person who
 * asked, in their inbox. In production: an update to team_requests and an
 * email through the Worker.
 */
export function answerTeam(id: string, answer: string) {
  update((s) => {
    const list = teamRequests(s);
    const req = list.find((r) => r.id === id);
    if (!req || req.status === "answered") return s;
    const requests = list.map((r) => (r.id === id ? { ...r, status: "answered" as const, answer, answeredAt: iso() } : r));
    const inbox = s.inbox.map((n) => (n.side === "platform" && n.ref === id && n.action ? { ...n, action: false, read: true } : n));
    return notice({ ...s, requests, inbox }, { side: "author", kind: "platform", source: "scholarvault", action: false, ref: id, title: `The ScholarVault team answered: ${req.subject}`, body: answer, href: "/research/help", from: "ScholarVault team", shown: true });
  });
}

/* ── tools that finish later ─────────────────────────────── */

/** A check you ran has finished: the system tells you, so you can leave the page while it runs. */
export function checkFinished(title: string, body: string, href: string, ref?: string) {
  update((s) => notice(s, { side: "author", kind: "check", source: "system", ref, title, body, href, from: "ScholarVault" }));
}

/** A note from the system to you (a watch set, an alert): one notice, already read. */
export function systemNote(kind: NoticeKind, title: string, body: string, href?: string) {
  update((s) => notice(s, { side: "author", kind, source: "system", title, body, href, from: "ScholarVault", read: true }));
}

/* ── calls you saved ─────────────────────────────────────── */

export const savedCalls = (s: State) => s.saved ?? ["ncra-2027"];

/** Save a call: it joins My conferences, and the system will remind you three days before it closes. */
export function saveCall(id: string, name: string, closes: string) {
  update((s) => {
    if (savedCalls(s).includes(id)) return s;
    const when = new Date(closes).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
    return notice({ ...s, saved: [...savedCalls(s), id] }, { side: "author", kind: "deadline", source: "system", title: `Saved ${name}`, body: `Its call closes ${when}. You'll get a reminder here three days before.`, href: "/research/conferences", from: "ScholarVault", read: true });
  });
}
export function unsaveCall(id: string) {
  update((s) => ({ ...s, saved: savedCalls(s).filter((x) => x !== id) }));
}

/* ── inbox ───────────────────────────────────────────────── */

export function setRead(ids: string[], read: boolean) {
  update((s) => ({ ...s, inbox: s.inbox.map((n) => (ids.includes(n.id) ? { ...n, read } : n)) }));
}
export function archive(ids: string[]) {
  update((s) => ({ ...s, inbox: s.inbox.map((n) => (ids.includes(n.id) ? { ...n, archived: true, read: true } : n)) }));
}
export function snooze(ids: string[], until: string) {
  update((s) => ({ ...s, inbox: s.inbox.map((n) => (ids.includes(n.id) ? { ...n, snoozed: until, read: true } : n)) }));
}
export function restore(ids: string[]) {
  update((s) => ({ ...s, inbox: s.inbox.map((n) => (ids.includes(n.id) ? { ...n, archived: false, snoozed: undefined } : n)) }));
}
/** Done with it: what it asked is handled, so it leaves "Needs you" and the inbox. */
export function markDone(ids: string[]) {
  update((s) => ({ ...s, inbox: s.inbox.map((n) => (ids.includes(n.id) ? { ...n, action: false, archived: true, read: true } : n)) }));
}

export function markShown(ids: string[]) {
  update((s) => ({ ...s, inbox: s.inbox.map((n) => (ids.includes(n.id) ? { ...n, shown: true } : n)) }));
}

export function resetFlow() {
  save(seed());
}

/* ── how records look with the sample's steps applied ───── */

export const flowFor = (ref: string): PaperFlow | undefined => load().papers[ref];
export const issuedHere = (): Credential[] => load().issued;
export const replacedBy = (number: string) => load().replaced[number];
export const YOUR_EMAIL = YOU;
