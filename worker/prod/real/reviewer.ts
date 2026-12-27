/**
 * Real-data routes for the reviewer area (designed UI on real data, 12 Dec 2026). Owned by the reviewer rework.
 * Mounted from worker/index.ts. Read docs/13-real-data-rework-brief.md first.
 *
 *   GET  /real/reviewer/overview                 everything the reviewer widgets read, in one answer
 *   GET  /real/reviewer/assignments/:id/checks   the fairness gate's checks for one assignment (no author names out)
 *   POST /real/reviewer/invitations/:id          accept or decline an invitation from the dashboard (no email token)
 *   POST /real/reviewer/availability             taking reviews, monthly cap, away dates (user_profiles.notification_preferences)
 *   POST /real/reviewer/expertise                add a topic to the profile's research_domains
 *
 * Double-blind: nothing here returns an author's name, email or affiliation. The checks say only whether something
 * matched. Reviews themselves go through production's ported /conferences/reviewer/assignments/:id routes.
 */
import type { Context, Hono } from "hono";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClerkClient } from "@clerk/backend";
import { activeReviewEdition } from "../../workspace-access";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type C = Context<any>;

type Edition = { name?: string | null; short_name?: string | null; year?: number | null } | null;
const label = (e: Edition) => (e ? e.short_name || e.name || "Conference" : "Conference");
const one = <T,>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null));
const norm = (s: unknown) =>
  String(s ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Verified Clerk addresses. The local-only dev bypass keeps existing read-only sample access. */
async function emailsOf(c: C, db: SupabaseClient, userId: string): Promise<string[]> {
  const out = new Set<string>();
  const env = (c.env ?? {}) as Record<string, string | undefined>;
  if (["localhost", "127.0.0.1", "[::1]"].includes(new URL(c.req.url).hostname) && env.LOCAL_USER_ID === userId) {
    const prof = await db.from("user_profiles").select("email").eq("clerk_id", userId).maybeSingle();
    if (prof.data?.email) out.add(String(prof.data.email).trim().toLowerCase());
  }
  if (env.CLERK_SECRET_KEY && userId.startsWith("user_")) {
    try {
      const u = await createClerkClient({ secretKey: env.CLERK_SECRET_KEY, publishableKey: env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY }).users.getUser(userId);
      for (const e of u.emailAddresses) if (e.verification?.status === "verified") out.add(e.emailAddress.toLowerCase());
    } catch {
      /* A failed Clerk read never authorizes an editable profile email in production. */
    }
  }
  return [...out];
}

/** Person records that are theirs (as production resolves certificates): linked, or their email and unclaimed. */
async function personIds(db: SupabaseClient, userId: string, emails: string[]): Promise<string[]> {
  const [links, people] = await Promise.all([
    db.from("conference_identity_links").select("person_id").eq("user_id", userId),
    emails.length ? db.from("conference_people").select("id").in("email_normalized", emails).or(`user_id.is.null,user_id.eq.${userId}`) : Promise.resolve({ data: [] as { id: string }[] }),
  ]);
  return [...new Set([...(links.data ?? []).map((x) => String(x.person_id)), ...(people.data ?? []).map((x) => String(x.id))])].filter(Boolean);
}

type Availability = { taking: boolean; cap: number; away: { from: string; to: string }[] };

export function mountReviewerReal(app: Hono<any>) { // eslint-disable-line @typescript-eslint/no-explicit-any
  /* ── one read for the widgets ─────────────────────────────── */
  app.get("/real/reviewer/overview", async (c: C) => {
    const db = c.get("db") as SupabaseClient;
    const userId = c.get("userId") as string;
    const emails = await emailsOf(c, db, userId);

    const asg = await db
      .from("conference_review_assignments")
      .select("id,status,conflict_status,due_at,assigned_at,completed_at,manuscript_downloaded_at,submission:conference_submissions(id,submission_number,title,keywords,conference_edition_id,track:conference_tracks(name),edition:conference_editions(id,name,short_name,year))")
      .eq("reviewer_user_id", userId)
      .order("assigned_at", { ascending: false });
    if (asg.error) return c.json({ error: asg.error.message }, 502);
    const A = asg.data ?? [];
    const reviews = A.length ? await db.from("conference_reviews").select("assignment_id,status,recommendation,scores,submitted_at,updated_at").in("assignment_id", A.map((a) => a.id as string)) : { data: [], error: null };
    if(reviews.error)return c.json({error:"Unable to load your review history."},503);
    const byAsg = new Map((reviews.data ?? []).map((r) => [r.assignment_id as string, r]));

    // Invitations to them: by account, or by one of their verified emails.
    const invCols = "id,status,due_at,expires_at,created_at,responded_at,invitation_message,edition:conference_editions(name,short_name,year),track:conference_tracks(name),submission:conference_submissions(submission_number,title)";
    const [byAccount, byEmail] = await Promise.all([
      db.from("conference_reviewer_invitations").select(invCols).or(`user_id.eq.${userId},accepted_by_user_id.eq.${userId}`).order("created_at", { ascending: false }),
      emails.length ? db.from("conference_reviewer_invitations").select(invCols).in("email", emails).order("created_at", { ascending: false }) : Promise.resolve({ data: [], error: null }),
    ]);
    if (byAccount.error || byEmail.error) return c.json({ error: "Reviewer invitations could not be verified." }, 502);
    const inv = { data: [...new Map([...(byAccount.data ?? []), ...(byEmail.data ?? [])].map(row => [row.id, row])).values()].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))) };

    const editionIds = [...new Set(A.map((a) => one(a.submission as unknown as { conference_edition_id?: string })?.conference_edition_id).filter(Boolean) as string[])];
    const [forms, profile, persons] = await Promise.all([
      editionIds.length ? db.from("conference_form_schemas").select("conference_edition_id,schema,version,edition:conference_editions(name,short_name,year)").eq("form_type", "review").eq("is_active", true).in("conference_edition_id", editionIds) : Promise.resolve({ data: [] as Record<string, unknown>[] }),
      db.from("user_profiles").select("research_domains,notification_preferences,orcid_id,institution").eq("clerk_id", userId).maybeSingle(),
      personIds(db, userId, emails),
    ]);
    const credFilter = persons.length ? `user_id.eq.${userId},person_id.in.(${persons.join(",")})` : `user_id.eq.${userId}`;
    const creds = await db
      .from("conference_credentials")
      .select("credential_number,title,status,issued_at,superseded_by_id,storage_path,edition:conference_editions(name,short_name,year)")
      .eq("credential_type", "reviewer")
      .or(credFilter)
      .order("issued_at", { ascending: false });

    const now = Date.now();
    const items = A.map((a) => {
      const sub = one(a.submission as unknown as { id: string; submission_number?: string; title?: string; keywords?: string[] | null; track?: { name?: string } | null; edition?: Edition & { id?: string } });
      const r = byAsg.get(a.id as string);
      const done = a.status === "completed" || r?.status === "submitted";
      return {
        id: a.id as string,
        number: sub?.submission_number ?? null,
        title: sub?.title || "Untitled paper",
        conference: label(sub?.edition ?? null),
        editionId: sub?.edition?.id ?? null,
        track: one(sub?.track)?.name ?? null,
        keywords: sub?.keywords ?? [],
        status: a.status as string,
        review: done ? "done" : r ? "draft" : "open",
        conflict: (a.conflict_status as string) ?? "none",
        scored: r?.scores && typeof r.scores === "object" ? Object.values(r.scores as Record<string, unknown>).filter((v) => typeof v === "number").length : 0,
        recommendation: (r?.recommendation as string | null) ?? null,
        opened: (a.manuscript_downloaded_at as string | null) ?? null,
        dueAt: (a.due_at as string | null) ?? null,
        assignedAt: (a.assigned_at as string | null) ?? null,
        completedAt: done ? ((a.completed_at as string | null) ?? (r?.submitted_at as string | null) ?? null) : null,
        overdue: !done && a.status !== "declined" && a.status !== "cancelled" && Boolean(a.due_at) && Date.parse(a.due_at as string) <= now,
      };
    });

    const done = items.filter((i) => i.review === "done");
    const timed = done.filter((i) => i.dueAt && i.completedAt);
    const spans = done.filter((i) => i.assignedAt && i.completedAt).map((i) => (Date.parse(i.completedAt!) - Date.parse(i.assignedAt!)) / 86_400_000);
    const month = new Date();
    const inMonth = (iso: string | null) => {
      if (!iso) return false;
      const d = new Date(iso);
      return d.getFullYear() === month.getFullYear() && d.getMonth() === month.getMonth();
    };

    // Topics they review, from the keywords of papers assigned to them (counted), beside the profile's fields.
    const topicCount = new Map<string, { k: string; n: number }>();
    for (const i of items.filter((x) => x.status !== "declined" && x.status !== "cancelled"))
      for (const k of i.keywords ?? []) {
        const key = norm(k);
        if (!key) continue;
        const cur = topicCount.get(key);
        topicCount.set(key, { k: cur?.k ?? String(k), n: (cur?.n ?? 0) + 1 });
      }

    const prefs = (profile.data?.notification_preferences ?? {}) as { reviewer_availability?: Availability };
    const invitations = (inv.data ?? []).map((x) => {
      const expired = x.status === "invited" && x.expires_at && Date.parse(x.expires_at as string) <= now;
      const sub = one(x.submission as unknown as { submission_number?: string; title?: string });
      return {
        id: x.id as string,
        status: (expired ? "expired" : x.status) as string,
        conference: label(one(x.edition as unknown as Edition)),
        track: one(x.track as unknown as { name?: string })?.name ?? null,
        paper: sub ? { number: sub.submission_number ?? null, title: sub.title ?? "Untitled paper" } : null,
        dueAt: (x.due_at as string | null) ?? null,
        expiresAt: (x.expires_at as string | null) ?? null,
        at: x.created_at as string,
        message: (x.invitation_message as string | null) ?? null,
      };
    });

    return c.json({
      items: items.map(({ keywords: _k, assignedAt: _a, editionId: _e, ...i }) => i),
      invitations,
      record: {
        assigned: items.length,
        completed: done.length,
        editions: new Set(done.map((i) => i.conference)).size,
        onTime: timed.length ? Math.round((100 * timed.filter((i) => Date.parse(i.completedAt!) <= Date.parse(i.dueAt!) + 86_400_000).length) / timed.length) : null,
        avgDays: spans.length ? Math.round((10 * spans.reduce((a, b) => a + b, 0)) / spans.length) / 10 : null,
        dueThisMonth: items.filter((i) => i.review !== "done" && i.status !== "declined" && i.status !== "cancelled" && (inMonth(i.dueAt) || i.overdue)).length,
        accepted: invitations.filter((x) => x.status === "accepted").length,
      },
      certificates: (creds.data ?? [])
        .filter((x) => !x.superseded_by_id)
        .map((x) => ({ number: x.credential_number as string, title: (x.title as string | null) ?? null, status: x.status as string, issuedAt: (x.issued_at as string | null) ?? null, conference: label(one(x.edition as unknown as Edition)), hasPdf: Boolean(x.storage_path) })),
      rubrics: (forms.data ?? []).map((f) => ({
        conference: label(one((f as { edition?: unknown }).edition as Edition)),
        criteria: ((((f as { schema?: { criteria?: unknown[] } }).schema?.criteria ?? []) as { id?: string; label?: string; scale?: number }[]).filter((x) => x && x.label)).map((x) => ({ id: String(x.id ?? x.label), label: String(x.label), scale: Number(x.scale ?? 5) })),
      })),
      expertise: { profile: (profile.data?.research_domains as string[] | null) ?? [], reviewed: [...topicCount.values()].sort((a, b) => b.n - a.n).slice(0, 12) },
      availability: prefs.reviewer_availability ?? null,
      orcid: (profile.data?.orcid_id as string | null) ?? null,
    });
  });

  /* ── the fairness gate's checks ───────────────────────────── */
  app.get("/real/reviewer/assignments/:id/checks", async (c: C) => {
    const db = c.get("db") as SupabaseClient;
    const userId = c.get("userId") as string;
    const a = await db.from("conference_review_assignments").select("id,submission_id").eq("id", c.req.param("id")).eq("reviewer_user_id", userId).maybeSingle();
    if (a.error) return c.json({ error: a.error.message }, 502);
    if (!a.data) return c.json({ error: "Review assignment not found" }, 404);
    const emails = await emailsOf(c, db, userId);
    const [sub, authors, prof] = await Promise.all([
      db.from("conference_submissions").select("owner_user_id").eq("id", a.data.submission_id).maybeSingle(),
      db.from("conference_submission_authors").select("email,user_id,institution").eq("submission_id", a.data.submission_id),
      db.from("user_profiles").select("institution").eq("clerk_id", userId).maybeSingle(),
    ]);
    const list = authors.data ?? [];
    const authorEmails = list.map((x) => String(x.email ?? "").toLowerCase()).filter(Boolean);
    const isAuthor = sub.data?.owner_user_id === userId || list.some((x) => x.user_id === userId || emails.includes(String(x.email ?? "").toLowerCase()));

    // Co-authored with any of them on another ScholarVault paper.
    let coauthored = false;
    if (authorEmails.length && emails.length) {
      const mine = await db.from("conference_submission_authors").select("submission_id").in("email", emails).neq("submission_id", a.data.submission_id);
      const ids = [...new Set((mine.data ?? []).map((x) => x.submission_id as string))];
      if (ids.length) {
        const theirs = await db.from("conference_submission_authors").select("submission_id").in("submission_id", ids).in("email", authorEmails).limit(1);
        coauthored = Boolean(theirs.data?.length);
      }
    }
    const myInst = norm(prof.data?.institution);
    const sameInst = myInst.length > 3 && list.some((x) => {
      const t = norm(x.institution);
      return t.length > 3 && (t === myInst || t.includes(myInst) || myInst.includes(t));
    });
    const checks = [
      { label: isAuthor ? "You are listed as an author of this paper" : "You are not an author of this paper", ok: !isAuthor },
      { label: coauthored ? "You and an author share another paper on ScholarVault" : "You have no other paper on ScholarVault with its authors", ok: !coauthored },
      myInst
        ? { label: sameInst ? "Your institution matches an author's affiliation" : "Your institution and the authors' do not overlap", ok: !sameInst }
        : { label: "Add your institution to your profile so we can compare affiliations", ok: true },
    ];
    const overlap = isAuthor
      ? "Authors cannot review their own paper. Say no below and the chair will reassign it."
      : coauthored
        ? "You have written with one of the authors before."
        : sameInst
          ? "One author lists the same institution as your profile."
          : null;
    return c.json({ checks, overlap });
  });

  /* ── invitations from the dashboard ───────────────────────── */
  // Production accepts by the emailed token (/conferences/reviewer/invitations/:token). The dashboard has no token,
  // so this does the same by id, with the same rules: still open, not expired, their email, not an author.
  app.post("/real/reviewer/invitations/:id", async (c: C) => {
    const db = c.get("db") as SupabaseClient;
    const userId = c.get("userId") as string;
    const body = (await c.req.json().catch(() => ({}))) as { action?: string };
    const action = body.action === "accept" || body.action === "decline" ? body.action : null;
    if (!action) return c.json({ error: "Accept or decline." }, 400);
    const inv = await db
      .from("conference_reviewer_invitations")
      .select("*, edition:conference_editions(name,slug,organization_id,status,lifecycle_status,ends_at), submission:conference_submissions(id,title,submission_number,owner_user_id,authors:conference_submission_authors(email,user_id))")
      .eq("id", c.req.param("id"))
      .maybeSingle();
    if (inv.error) return c.json({ error: inv.error.message }, 502);
    const x = inv.data as Record<string, unknown> | null;
    if (!x) return c.json({ error: "Invitation not found" }, 404);
    const emails = await emailsOf(c, db, userId);
    if (x.user_id !== userId && !emails.includes(String(x.email ?? "").toLowerCase())) return c.json({ error: "This invitation was sent to another email address." }, 403);
    if (x.status !== "invited") return c.json({ error: `This invitation is already ${x.status}.` }, 409);
    const now = new Date().toISOString();
    if (x.expires_at && Date.parse(x.expires_at as string) <= Date.now()) {
      await db.from("conference_reviewer_invitations").update({ status: "expired" }).eq("id", x.id).eq("status", "invited");
      return c.json({ error: "This invitation has expired." }, 410);
    }
    const edition = one(x.edition as { organization_id?: string; status?: string; lifecycle_status?: string; ends_at?: string } | null);
    if (action === "accept" && !activeReviewEdition(edition)) return c.json({ error: "This conference is no longer accepting reviewer invitations." }, 409);
    if (action === "decline") {
      const u = await db.from("conference_reviewer_invitations").update({ status: "declined", user_id: userId, responded_at: now, token_hash: null }).eq("id", x.id).eq("status", "invited");
      if (u.error) return c.json({ error: u.error.message }, 500);
      await db.from("conference_audit_log").insert({ organization_id: edition?.organization_id ?? null, conference_edition_id: x.conference_edition_id, actor_user_id: userId, action: "reviewer.invitation_declined", entity_type: "reviewer_invitation", entity_id: x.id, new_data: { user_id: userId } });
      return c.json({ outcome: "declined" });
    }
    const sub = one(x.submission as { id: string; title: string; submission_number: string; owner_user_id: string | null; authors?: { email: string | null; user_id: string | null }[] } | null);
    if (sub && (sub.owner_user_id === userId || (sub.authors ?? []).some((au) => au.user_id === userId || emails.includes(String(au.email ?? "").toLowerCase())))) return c.json({ error: "Authors and co-authors cannot accept this review." }, 409);
    let assignmentId: string | null = null;
    if (sub) {
      const r = await db.from("conference_review_assignments").upsert({ submission_id: sub.id, reviewer_user_id: userId, assigned_by: x.invited_by, status: "assigned", conflict_status: "none", due_at: x.due_at }, { onConflict: "submission_id,reviewer_user_id" }).select("id").single();
      if (r.error) return c.json({ error: r.error.message }, 500);
      assignmentId = r.data.id as string;
      await db.from("conference_submissions").update({ review_status: "assigned", updated_at: now }).eq("id", sub.id);
    }
    await Promise.all([
      db.from("conference_reviewer_invitations").update({ status: "accepted", user_id: userId, accepted_by_user_id: userId, responded_at: now, token_hash: null }).eq("id", x.id).eq("status", "invited"),
      db.from("conference_members").upsert({ conference_edition_id: x.conference_edition_id, user_id: userId, role: "reviewer", status: "active" }, { onConflict: "conference_edition_id,user_id,role" }),
      sub && assignmentId ? db.from("conference_notifications").insert({ user_id: userId, conference_edition_id: x.conference_edition_id, notification_type: "review_assigned", title: "Peer-review assignment ready", body: `${sub.submission_number}: ${sub.title}`, action_url: `/review/assignments/${assignmentId}` }) : Promise.resolve(null),
      db.from("conference_audit_log").insert({ organization_id: edition?.organization_id ?? null, conference_edition_id: x.conference_edition_id, actor_user_id: userId, action: "reviewer.invitation_accepted", entity_type: "reviewer_invitation", entity_id: x.id, new_data: { assignment_id: assignmentId, user_id: userId } }),
    ]);
    return c.json({ outcome: "accepted", assignmentId });
  });

  /* ── availability and expertise, on their own profile ─────── */
  app.post("/real/reviewer/availability", async (c: C) => {
    const db = c.get("db") as SupabaseClient;
    const userId = c.get("userId") as string;
    const b = (await c.req.json().catch(() => ({}))) as Partial<Availability>;
    const day = /^\d{4}-\d{2}-\d{2}$/;
    const next: Availability = {
      taking: b.taking !== false,
      cap: [1, 2, 3, 5].includes(Number(b.cap)) ? Number(b.cap) : 2,
      away: (Array.isArray(b.away) ? b.away : []).filter((r) => r && day.test(String(r.from)) && day.test(String(r.to)) && r.from <= r.to).slice(0, 6),
    };
    const cur = await db.from("user_profiles").select("notification_preferences").eq("clerk_id", userId).maybeSingle();
    if (cur.error) return c.json({ error: cur.error.message }, 502);
    if (!cur.data) return c.json({ error: "Your profile isn't set up yet." }, 404);
    const prefs = { ...(cur.data.notification_preferences as Record<string, unknown> | null), reviewer_availability: next };
    const u = await db.from("user_profiles").update({ notification_preferences: prefs }).eq("clerk_id", userId);
    if (u.error) return c.json({ error: u.error.message }, 500);
    return c.json({ availability: next });
  });

  app.post("/real/reviewer/expertise", async (c: C) => {
    const db = c.get("db") as SupabaseClient;
    const userId = c.get("userId") as string;
    const b = (await c.req.json().catch(() => ({}))) as { topic?: string };
    const topic = String(b.topic ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
    if (topic.length < 2) return c.json({ error: "Type a topic first." }, 400);
    const cur = await db.from("user_profiles").select("research_domains").eq("clerk_id", userId).maybeSingle();
    if (cur.error) return c.json({ error: cur.error.message }, 502);
    if (!cur.data) return c.json({ error: "Your profile isn't set up yet." }, 404);
    const list = ((cur.data.research_domains as string[] | null) ?? []).slice();
    if (list.some((x) => norm(x) === norm(topic))) return c.json({ topics: list });
    if (list.length >= 12) return c.json({ error: "You have 12 topics already. Remove one in your profile first." }, 409);
    list.push(topic);
    const u = await db.from("user_profiles").update({ research_domains: list, updated_at: new Date().toISOString() }).eq("clerk_id", userId);
    if (u.error) return c.json({ error: u.error.message }, 500);
    return c.json({ topics: list });
  });
}
