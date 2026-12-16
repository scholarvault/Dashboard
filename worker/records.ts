/**
 * Public records (16 Dec 2026): the facts a university needs to check, read from Supabase, never typed into a page.
 *
 *   publicRecordOf(edition)     the record block for an edition: what kind of event it was ("International Virtual
 *                               Conference"), the participant countries, the proceedings (ISBN, DOI), its site.
 *                               From conference_editions.settings.public_record; until an edition has one, the
 *                               descriptor falls back to the acceptance letter's venue line when that line names the
 *                               kind of event (SVRIAS 2026: "International Virtual Conference"), else the delivery mode.
 *   GET /public/paper/:reference  the public paper record behind every acceptance QR (production:
 *                               /conference/:slug/submission/:reference). Title, track, authors and institutions,
 *                               the decision, its certificates, the edition's record block. Never emails, payments,
 *                               feedback or the abstract file.
 *
 * Change the wording or add countries in Supabase and every record page and app shows it on the next visit.
 */
import type { Hono } from "hono";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type PublicRecord = {
  descriptor: string;
  countries: string[];
  proceedings: { title?: string; isbn?: string; doi?: string; publisher?: string } | null;
  site: string | null;
  /** The line shown once the conference is over; the default says the record stays valid. */
  afterNote: string | null;
};

export type RecordSource = {
  delivery_mode?: string | null;
  public_record?: Partial<{ descriptor: string; countries: string[]; proceedings: PublicRecord["proceedings"]; site: string; after_note: string }> | null;
  venue_details?: string | null;
};

const MODE: Record<string, string> = { virtual: "Virtual conference", hybrid: "Hybrid conference", physical: "In-person conference", in_person: "In-person conference" };

export function publicRecordOf(e: RecordSource | null | undefined): PublicRecord {
  const pr = e?.public_record ?? {};
  const venue = (e?.venue_details ?? "").trim();
  // The venue line is the event's kind only when it says so; "Hall A, Chennai" is a place, not a kind.
  const venueIsKind = /\b(conference|summit|symposium|workshop|congress)\b/i.test(venue) && venue.length <= 60;
  return {
    descriptor: String(pr.descriptor ?? "").trim() || (venueIsKind ? venue : MODE[String(e?.delivery_mode ?? "")] ?? "Conference"),
    countries: Array.isArray(pr.countries) ? pr.countries.map(String).filter(Boolean).slice(0, 40) : [],
    proceedings: pr.proceedings && (pr.proceedings.isbn || pr.proceedings.doi) ? pr.proceedings : null,
    site: typeof pr.site === "string" && /^https:\/\//.test(pr.site) ? pr.site : null,
    afterNote: typeof pr.after_note === "string" && pr.after_note.trim() ? pr.after_note.trim() : null,
  };
}

/** The columns an embedded edition needs for publicRecordOf (PostgREST JSON paths, so the rest of settings stays put). */
export const RECORD_COLS = "public_record:settings->public_record,venue_details:settings->acceptance_letter->>venue_details";

type Env = { SUPABASE_URL?: string; NEXT_PUBLIC_SUPABASE_URL?: string; SUPABASE_SERVICE_ROLE_KEY?: string };

/** "Name (VIT Pune), Other (VIT pune)" → [{ name, institution }]. Co-authors as the submit form stores them. */
export function parseCoauthors(raw: unknown): { name: string; institution: string }[] {
  if (typeof raw !== "string") return [];
  return raw
    .split(/[,;\n]+(?![^(]*\))/)
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, 20)
    .map((x) => {
      const m = x.match(/^(.*?)\s*\(([^)]*)\)\s*$/);
      return { name: (m ? m[1] : x).trim(), institution: (m ? m[2] : "").trim() };
    })
    .filter((a) => a.name.length > 1 && a.name.length < 120);
}

function day(a: string | null | undefined) {
  return a ? a.slice(0, 10) : null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mountRecords(app: Hono<any>) {
  app.get("/public/paper/:reference", async (c) => {
    c.header("Access-Control-Allow-Origin", "*");
    const env = c.env as Env;
    const url = env.SUPABASE_URL ?? env.NEXT_PUBLIC_SUPABASE_URL;
    if (!url || !env.SUPABASE_SERVICE_ROLE_KEY) return c.json({ error: "Not configured" }, 503);
    const db: SupabaseClient = createClient(url, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    const ref = c.req.param("reference").trim();
    if (!/^[A-Za-z0-9-]{6,60}$/.test(ref)) return c.json({ error: "That isn't a paper reference." }, 400);
    const s = await db
      .from("conference_submissions")
      .select(
        `id,submission_number,title,submission_type,keywords,decision_status,screening_status,submitted_at,withdrawn_at,coauthors:custom_answers->>coauthors,track:conference_tracks(name),authors:conference_submission_authors(name,institution,country,author_order,is_presenting,is_corresponding),edition:conference_editions(id,slug,name,short_name,starts_at,ends_at,delivery_mode,city,country,organization:conference_organizations(name),${RECORD_COLS})`,
      )
      .ilike("submission_number", ref)
      .maybeSingle();
    if (s.error) return c.json({ error: s.error.message }, 502);
    if (!s.data || s.data.withdrawn_at) return c.json({ error: "No paper has this reference." }, 404);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const row = s.data as any;
    const e = row.edition ?? {};
    const listed = [...(row.authors ?? [])].sort((a, b) => (a.author_order ?? 0) - (b.author_order ?? 0));
    const names = new Set(listed.map((a) => String(a.name).toLowerCase()));
    const extra = parseCoauthors(row.coauthors).filter((a) => !names.has(a.name.toLowerCase()));

    // Its certificates: issued for this edition with this paper's title (that's how the certificate suite links them).
    const creds = await db
      .from("conference_credentials")
      .select("credential_number,title,credential_type,recipient_name,status,superseded_by_id,issued_at,paper:metadata->>paper_title")
      .eq("conference_edition_id", e.id)
      .in("status", ["issued"])
      .limit(200);
    const title = String(row.title ?? "").trim().toLowerCase();
    const certificates = (creds.data ?? [])
      .filter((x) => !x.superseded_by_id && String(x.paper ?? "").trim().toLowerCase() === title)
      .map((x) => ({ number: x.credential_number, kind: x.title ?? x.credential_type, recipient: x.recipient_name ?? "", issuedAt: day(x.issued_at) }));

    const over = e.ends_at ? Date.now() > Date.parse(e.ends_at) : false;
    c.header("Cache-Control", "public, max-age=60");
    return c.json({
      reference: row.submission_number,
      title: row.title,
      type: row.submission_type ?? "abstract",
      track: row.track?.name ?? null,
      keywords: Array.isArray(row.keywords) ? row.keywords.slice(0, 8) : [],
      decision: row.decision_status ?? "pending",
      screening: row.screening_status ?? "pending",
      submittedAt: day(row.submitted_at),
      authors: [
        ...listed.map((a) => ({ name: a.name, institution: a.institution ?? "", country: a.country ?? "", presenting: Boolean(a.is_presenting), corresponding: Boolean(a.is_corresponding) })),
        ...extra.map((a) => ({ name: a.name, institution: a.institution, country: "", presenting: false, corresponding: false })),
      ],
      certificates,
      edition: {
        slug: e.slug,
        name: e.name,
        short: e.short_name ?? e.name,
        startsAt: day(e.starts_at),
        endsAt: day(e.ends_at),
        over,
        place: [e.city, e.country].filter(Boolean).join(", "),
        organizer: e.organization?.name ?? "",
        record: publicRecordOf(e),
      },
    });
  });
}
