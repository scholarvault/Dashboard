/**
 * What the dashboard adds around production's workflow (12 Dec 2026):
 * - abstract drafts saved on the server, with a "finish your abstract" notification;
 * - the signed-in person's notifications, across conferences, and marking them read;
 * - organizers notified when an abstract arrives, a registration starts or a payment fails.
 */
import type { Context, Hono } from "hono";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createWhatsAppAdapter } from "../whatsapp";
import { resolveWhatsAppConfig } from "../connectors";
import { profileOrcid } from "../orcid";
import {myPaperRows} from "../paper-access";
import { generateAcceptanceLetterPdf } from "./src/features/conferences/acceptanceLetterEngine";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type C = Context<any>;
const ORGANIZING = ["chair", "organizer"];

async function editionBySlug(db: SupabaseClient, slug: string) {
  const r = await db.from("conference_editions").select("id,name,short_name,slug,submission_closes_at,organization_id").eq("slug", slug).maybeSingle();
  return r.data as { id: string; name: string; short_name: string | null; slug: string; submission_closes_at: string | null; organization_id: string } | null;
}

/** One notification to every chair and organizer of the edition. `dedupe` keeps a repeat from doubling up. */
export async function notifyOrganizers(db: SupabaseClient, editionId: string, n: { type: string; title: string; body: string; url: string; dedupe: string; severity?: string; except?: string }) {
  const m = await db.from("conference_members").select("user_id").eq("conference_edition_id", editionId).eq("status", "active").in("role", ORGANIZING);
  const ids = [...new Set((m.data ?? []).map((x) => String(x.user_id)))].filter((id) => id && id !== n.except);
  for (const uid of ids) {
    const key = `${n.dedupe}:${uid}`;
    const had = await db.from("conference_notifications").select("id").eq("dedupe_key", key).limit(1);
    if (had.data?.length) continue;
    await db.from("conference_notifications").insert({ user_id: uid, conference_edition_id: editionId, notification_type: n.type, title: n.title, body: n.body, action_url: n.url, audience: "user", severity: n.severity ?? "info", dedupe_key: key, created_by: "dashboard" });
  }
}

export function mountExtras(app: Hono<any>, access?: { isPlatformAdmin: (c: C) => Promise<boolean> }) { // eslint-disable-line @typescript-eslint/no-explicit-any
  /* ── drafts ─────────────────────────────────────────────── */
  app.get("/conferences/:slug/abstracts/draft", async (c: C) => {
    const db = c.get("db") as SupabaseClient;
    const ed = await editionBySlug(db, c.req.param("slug") ?? "");
    if (!ed) return c.json({ error: "Conference not found" }, 404);
    const r = await db.from("conference_submission_drafts").select("*").eq("conference_edition_id", ed.id).eq("user_id", c.get("userId")).is("submitted_submission_id", null).maybeSingle();
    if (r.error) return c.json({ error: r.error.message }, 502);
    return c.json({ draft: r.data ?? null });
  });

  app.put("/conferences/:slug/abstracts/draft", async (c: C) => {
    const db = c.get("db") as SupabaseClient;
    const userId = c.get("userId") as string;
    const ed = await editionBySlug(db, c.req.param("slug") ?? "");
    if (!ed) return c.json({ error: "Conference not found" }, 404);
    const b = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const row = {
      conference_edition_id: ed.id,
      user_id: userId,
      attempt_id: /^[0-9a-f-]{36}$/i.test(String(b.attempt_id ?? "")) ? String(b.attempt_id) : null,
      title: String(b.title ?? "").slice(0, 500) || null,
      abstract: String(b.abstract ?? "").slice(0, 10000) || null,
      track_id: /^[0-9a-f-]{36}$/i.test(String(b.track_id ?? "")) ? String(b.track_id) : null,
      submission_type: String(b.submission_type ?? "") || null,
      keywords: Array.isArray(b.keywords) ? (b.keywords as unknown[]).map(String).slice(0, 8) : [],
      coauthors: Array.isArray(b.coauthors) ? (b.coauthors as unknown[]).slice(0, 20) : [],
      custom_answers: b.custom_answers && typeof b.custom_answers === "object" ? b.custom_answers : {},
      step: String(b.step ?? "") || null,
      submitted_submission_id: null,
      updated_at: new Date().toISOString(),
    };
    const up = await db.from("conference_submission_drafts").upsert(row, { onConflict: "conference_edition_id,user_id" }).select("id,updated_at").single();
    if (up.error) return c.json({ error: up.error.message }, 502);
    // The reminder to come back: one per author per edition, until they submit.
    const key = `abstract_draft:${ed.id}:${userId}`;
    const had = await db.from("conference_notifications").select("id").eq("dedupe_key", key).is("read_at", null).limit(1);
    if (!had.data?.length)
      await db.from("conference_notifications").insert({
        user_id: userId,
        conference_edition_id: ed.id,
        notification_type: "abstract_draft_saved",
        title: `Finish your abstract for ${ed.short_name ?? ed.name}`,
        body: row.title ? `“${row.title}” is saved as a draft. Submit it before the deadline.` : "Your abstract is saved as a draft. Submit it before the deadline.",
        action_url: `/c/${ed.slug}/submit`,
        action_label: "Continue",
        audience: "user",
        severity: "info",
        expires_at: ed.submission_closes_at,
        dedupe_key: key,
        created_by: "dashboard",
      });
    return c.json({ ok: true, id: up.data.id, savedAt: up.data.updated_at });
  });

  /* ── organizer: send the decision again on WhatsApp ────── */
  app.post("/conferences/organizer/:slug/submissions/:id/whatsapp", async (c: C) => {
    const db = c.get("db") as SupabaseClient;
    const userId = c.get("userId") as string;
    const slug = c.req.param("slug") ?? "";
    const ed = await editionBySlug(db, slug);
    if (!ed) return c.json({ error: "Conference not found" }, 404);
    const mem = await db.from("conference_members").select("role").eq("conference_edition_id", ed.id).eq("user_id", userId).eq("status", "active").in("role", ["chair", "organizer"]);
    if (!mem.data?.length && userId !== c.env.LOCAL_USER_ID) return c.json({ error: "Organizer permission required" }, 403);
    const sub = await db.from("conference_submissions").select("id,decision_status,screening_status,owner_user_id").eq("id", c.req.param("id") ?? "").eq("conference_edition_id", ed.id).maybeSingle();
    if (!sub.data) return c.json({ error: "Submission not found" }, 404);
    if (!(await mobileFor(db, sub.data.owner_user_id as string))) return c.json({ error: "The author has no mobile on their profile, or turned WhatsApp off." }, 409);
    const body = sub.data.decision_status !== "pending" ? { submission_id: sub.data.id, action: "decision", decision: sub.data.decision_status } : sub.data.screening_status === "revision_required" ? { submission_id: sub.data.id, action: "screening", status: "revision_required" } : null;
    if (!body) return c.json({ error: "There's no decision to send yet." }, 409);
    await whatsappAfterDecision(c.env as Record<string, unknown>, db, new URL(c.req.url).origin, userId, slug, body as never);
    const last = await db.from("conference_submission_events").select("event_type,new_state").eq("submission_id", sub.data.id).in("event_type", ["whatsapp_sent", "whatsapp_failed"]).order("created_at", { ascending: false }).limit(1).maybeSingle();
    return last.data?.event_type === "whatsapp_sent" ? c.json({ ok: true }) : c.json({ error: `WhatsApp didn't send: ${(last.data?.new_state as { detail?: string } | null)?.detail ?? "no answer from the engine"}` }, 502);
  });

  /* ── the emails one submission produced (organizers) ────── */
  app.get("/conferences/organizer/:slug/outbox", async (c: C) => {
    const db = c.get("db") as SupabaseClient;
    const userId = c.get("userId") as string;
    const ed = await editionBySlug(db, c.req.param("slug") ?? "");
    if (!ed) return c.json({ error: "Conference not found" }, 404);
    const mem = await db.from("conference_members").select("role").eq("conference_edition_id", ed.id).eq("user_id", userId).eq("status", "active").in("role", ["chair", "organizer", "finance", "certificate_manager"]);
    const admins = String(c.env.PLATFORM_ADMIN_IDS ?? "").split(",").map((x: string) => x.trim());
    if (!mem.data?.length && !admins.includes(userId) && userId !== c.env.LOCAL_USER_ID) return c.json({ error: "Organizer permission required" }, 403);
    const sub = c.req.query("submission");
    let q = db.from("conference_email_outbox").select("id,template_key,recipient_email,status,attempts,last_error,sent_at,created_at,idempotency_key").eq("conference_edition_id", ed.id).order("created_at", { ascending: false }).limit(100);
    if (sub && /^[0-9a-f-]{36}$/i.test(sub)) q = q.like("idempotency_key", `%${sub}%`);
    const r = await q;
    if (r.error) return c.json({ error: r.error.message }, 502);
    return c.json({ items: r.data ?? [] });
  });

  /* ── an author sends a revised version: same paper, next version ── */
  app.post("/conferences/submissions/:id/revision", async (c: C) => {
    const db = c.get("db") as SupabaseClient;
    const userId = c.get("userId") as string;
    const id = c.req.param("id") ?? "";
    const sub = await db
      .from("conference_submissions")
      .select("id,conference_edition_id,owner_user_id,submission_number,title,abstract,screening_status,review_status,decision_status,edition:conference_editions(id,name,short_name,slug,organization_id),versions:conference_submission_versions(version_number),assignments:conference_review_assignments(id,reviewer_user_id)")
      .eq("id", id)
      .maybeSingle();
    if (sub.error) return c.json({ error: sub.error.message }, 502);
    const s = sub.data as unknown as { id: string; conference_edition_id: string; owner_user_id: string; submission_number: string; title: string; abstract: string; screening_status: string; review_status: string; decision_status: string; edition: { id: string; name: string; short_name: string | null; slug: string; organization_id: string }; versions: { version_number: number }[]; assignments: { id: string; reviewer_user_id: string }[] } | null;
    if (!s || s.owner_user_id !== userId) return c.json({ error: "This paper isn't yours." }, 404);
    const screeningAsked = s.screening_status === "revision_required";
    const reviewAsked = s.decision_status === "minor_revision" || s.decision_status === "major_revision";
    if (!screeningAsked && !reviewAsked) return c.json({ error: "No revision was asked for this paper." }, 409);

    const form = await c.req.formData();
    const file = form.get("paper");
    const response = String(form.get("response") ?? "").trim().slice(0, 10000);
    const title = String(form.get("title") ?? "").trim();
    const abstract = String(form.get("abstract") ?? "").trim();
    if (!(file instanceof File) || file.size < 5 || file.size > 20 * 1024 * 1024) return c.json({ error: "Attach the revised PDF (up to 20 MB)." }, 400);
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (String.fromCharCode(...bytes.subarray(0, 5)) !== "%PDF-") return c.json({ error: "The file isn't a PDF." }, 415);
    if (response.length < 20) return c.json({ error: "Say what you changed (a short response to the committee)." }, 400);
    if (title && (title.length < 5 || title.length > 500)) return c.json({ error: "Enter a valid title." }, 400);
    if (abstract && (abstract.length < 50 || abstract.length > 10000)) return c.json({ error: "The abstract must be 50 to 10,000 characters." }, 400);

    const next = Math.max(0, ...(s.versions ?? []).map((v) => v.version_number)) + 1;
    const name = (file.name.replace(/[^A-Za-z0-9._-]/g, "_").slice(-140) || "revision.pdf");
    const path = `${s.conference_edition_id}/${userId}/${s.id}/v${next}-${name}`;
    const up = await db.storage.from("conference-submissions").upload(path, bytes, { contentType: "application/pdf", upsert: false });
    if (up.error) return c.json({ error: up.error.message }, 502);
    const sum = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");
    const ver = await db.from("conference_submission_versions").insert({ submission_id: s.id, version_number: next, version_type: "revision", storage_bucket: "conference-submissions", storage_path: path, original_filename: file.name, mime_type: "application/pdf", file_size: file.size, checksum: sum, uploaded_by: userId }).select("id").single();
    if (ver.error) {
      await db.storage.from("conference-submissions").remove([path]);
      return c.json({ error: ver.error.message }, 502);
    }
    const now = new Date().toISOString();
    // Back to whoever asked: screening, or the reviewers (re-review) with the decision open again.
    const patch: Record<string, unknown> = { updated_at: now, revision_due_at: null, ...(title ? { title } : {}), ...(abstract ? { abstract } : {}) };
    if (screeningAsked) patch.screening_status = "pending";
    if (reviewAsked) Object.assign(patch, { decision_status: "pending", review_status: s.assignments?.length ? "assigned" : "unassigned" });
    const upd = await db.from("conference_submissions").update(patch).eq("id", s.id);
    if (upd.error) return c.json({ error: upd.error.message }, 502);
    const name2 = s.edition.short_name ?? s.edition.name;
    await Promise.all([
      db.from("conference_submission_events").insert({ submission_id: s.id, event_type: "revision_submitted", previous_state: { screening_status: s.screening_status, decision_status: s.decision_status }, new_state: { version: next, ...patch }, reason: response, actor_user_id: userId, visible_to_author: true }),
      db.from("conference_audit_log").insert({ organization_id: s.edition.organization_id, conference_edition_id: s.conference_edition_id, actor_user_id: userId, action: "revision.submitted", entity_type: "submission", entity_id: s.id, new_data: { version: next } }),
      db.from("conference_notifications").insert({ user_id: userId, conference_edition_id: s.conference_edition_id, notification_type: "revision_received", title: "Revision received", body: `${s.submission_number}: version ${next} is with the ${name2} committee.`, action_url: "/research/papers", audience: "user", severity: "info", dedupe_key: `revision_received:${ver.data.id}`, created_by: "dashboard" }),
    ]);
    // The reviewers who asked for changes see the new version.
    if (reviewAsked)
      for (const r of s.assignments ?? [])
        await db.from("conference_notifications").insert({ user_id: r.reviewer_user_id, conference_edition_id: s.conference_edition_id, notification_type: "review_revision_ready", title: "A revised version to check", body: `${s.submission_number}: version ${next}`, action_url: `/review/assignments/${r.id}`, audience: "user", severity: "info", dedupe_key: `review_revision:${ver.data.id}:${r.id}`, created_by: "dashboard" });
    await notifyOrganizers(db, s.conference_edition_id, { type: "organizer_revision_received", title: `Revision received for ${name2}`, body: `${s.submission_number}: version ${next}. ${reviewAsked ? "Back with the reviewers." : "Back in screening."}`, url: "/organize/abstracts", dedupe: `revision_received:${ver.data.id}` });
    return c.json({ ok: true, version: next, back_to: screeningAsked ? "screening" : "review" }, 201);
  });

  /* ── the author's papers, in the designed pages' shape (records.ts Paper + store PaperFlow) ── */
  app.get("/me/papers", async (c: C) => {
    c.header("Cache-Control","private, no-store");
    const db = c.get("db") as SupabaseClient;
    const userId = c.get("userId") as string;
    const subs = await myPaperRows(db,userId,c.env,new URL(c.req.url).origin,"id,conference_edition_id,submission_number,title,abstract,keywords,submission_type,screening_status,review_status,decision_status,submitted_at,revision_due_at,custom_answers,guest_author_id,edition:conference_editions(slug,name,short_name,starts_at,ends_at,delivery_mode,series:conference_series(acronym)),track:conference_tracks(name),authors:conference_submission_authors(name,email,institution,author_order,is_corresponding,is_presenting),events:conference_submission_events(id,event_type,new_state,reason,created_at,visible_to_author),decisions:conference_decisions(decision,public_comments,decided_at),versions:conference_submission_versions(version_number,version_type,original_filename,file_size,checksum,storage_bucket,storage_path,created_at),registration:conference_registrations(registration_number,payment_status,amount_due,currency,category:conference_registration_categories(name))");
    if (subs.error) return c.json({ error: subs.error.message }, 502);
    const rows = (subs.data ?? []) as any[]; // eslint-disable-line @typescript-eslint/no-explicit-any
    const editions=[...new Set(rows.map(row=>String(row.conference_edition_id)))];
    // An attendee seat is not proof of payment for a specific paper.
    const seats=editions.length?await db.from("conference_registrations").select("conference_edition_id")
      .eq("user_id",userId).eq("registration_status","confirmed").eq("payment_status","paid")
      .in("conference_edition_id",editions):null;
    const paidEditions=new Set(seats?.data?.map(seat=>seat.conference_edition_id));
    const ids = rows.map((r) => r.id as string);
    const mail = ids.length ? await db.from("conference_email_outbox").select("id,template_key,recipient_email,status,idempotency_key,created_at").or(ids.map((id) => `idempotency_key.like.%${id}%`).join(",")) : { data: [] };
    const outIds = (mail.data ?? []).map((m) => m.id as string);
    const prov = outIds.length ? await db.from("conference_email_provider_events").select("outbox_id,event_type").in("outbox_id", outIds) : { data: [] };
    const delivery = (m: { id: string; status: string }) => {
      const ev = (prov.data ?? []).filter((p) => p.outbox_id === m.id).map((p) => String(p.event_type));
      if (ev.some((e) => /bounce|complain/.test(e))) return "bounced";
      if (ev.includes("email.delivered")) return "delivered";
      return m.status === "sent" ? "sent" : "queued";
    };
    const TEMPLATE: Record<string, string> = { submission_received: "Abstract received", guest_submission_confirmation: "Confirm your email", submission_screening: "Screening result", revision_requested: "Changes requested", submission_accepted: "Accepted", submission_rejected: "Decision", registration_confirmed: "Registration confirmed", payment_required: "Payment reminder" };
    const dates = (a?: string | null, b?: string | null) => {
      if (!a) return "";
      const f = (x: string, o: Intl.DateTimeFormatOptions) => new Date(x).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", ...o });
      return !b || a.slice(0, 10) === b.slice(0, 10) ? f(a, { day: "numeric", month: "short", year: "numeric" }) : `${f(a, { day: "numeric", month: "short" })} – ${f(b, { day: "numeric", month: "short", year: "numeric" })}`;
    };
    const papers: unknown[] = [];
    const flows: Record<string, unknown> = {};
    const idOf: Record<string, string> = {};
    for (const r of rows) {
      const ed = r.edition ?? {};
      const myMail = (mail.data ?? []).filter((m) => String(m.idempotency_key).includes(r.id));
      const emailFor = (templates: string[], after: string) => {
        const m = myMail.filter((x) => templates.includes(String(x.template_key))).sort((a, b) => Math.abs(Date.parse(a.created_at) - Date.parse(after)) - Math.abs(Date.parse(b.created_at) - Date.parse(after)))[0];
        return m ? { template: TEMPLATE[m.template_key] ?? m.template_key, to: m.recipient_email, status: delivery(m) } : undefined;
      };
      const events = ((r.events ?? []) as any[]) // eslint-disable-line @typescript-eslint/no-explicit-any
        .filter((e) => e.visible_to_author)
        .sort((a, b) => a.created_at.localeCompare(b.created_at))
        .map((e) => {
          const t = String(e.event_type);
          const st = (e.new_state ?? {}) as Record<string, unknown>;
          if (t === "abstract_received") return { id: e.id, at: e.created_at, kind: "submitted", title: "Abstract received", body: "Submitted from your ScholarVault account.", email: emailFor(["submission_received", "guest_submission_confirmation"], e.created_at) };
          if (t.startsWith("screening")) return { id: e.id, at: e.created_at, kind: "screening", title: st.screening_status === "passed" ? "Passed the first check" : st.screening_status === "revision_required" ? "Changes asked at the first check" : st.screening_status === "failed" ? "Not taken to review" : "First check updated", body: e.reason ?? undefined, email: emailFor(["submission_screening", "revision_requested"], e.created_at) };
          if (t.startsWith("decision")) return { id: e.id, at: e.created_at, kind: "decision", title: `Decision: ${String(st.decision_status ?? "").replace(/_/g, " ")}`, body: e.reason ?? undefined, email: emailFor(["submission_accepted", "submission_rejected", "revision_requested"], e.created_at) };
          if (t === "revision_submitted") return { id: e.id, at: e.created_at, kind: "revision", title: `Revision sent (version ${st.version ?? ""})`, body: e.reason ?? undefined };
          if (t === "acceptance_letter_downloaded") return { id: e.id, at: e.created_at, kind: "letter", title: "Acceptance letter downloaded" };
          return { id: e.id, at: e.created_at, kind: "registration", title: t.replace(/[._]/g, " ").replace(/^./, (x: string) => x.toUpperCase()) };
        });
      const decision = [...(r.decisions ?? [])].sort((a: any, b: any) => b.decided_at.localeCompare(a.decided_at))[0]; // eslint-disable-line @typescript-eslint/no-explicit-any
      const askReason = [...((r.events ?? []) as any[])].filter((e) => String(e.event_type).startsWith("screening") && e.reason).sort((a, b) => b.created_at.localeCompare(a.created_at))[0]?.reason; // eslint-disable-line @typescript-eslint/no-explicit-any
      const waiver = (r.custom_answers ?? {}).waiver as { status?: string; concession_code?: string; is_redeemed?: boolean } | undefined;
      const reg = (r.registration ?? [])[0];
      const pay = reg ? (["paid", "waived"].includes(reg.payment_status) ? "paid" : reg.payment_status === "failed" ? "failed" : "pending") : null;
      const files = await Promise.all(
        ((r.versions ?? []) as any[]).map(async (v) => { // eslint-disable-line @typescript-eslint/no-explicit-any
          const signed = v.storage_bucket && v.storage_path ? await db.storage.from(v.storage_bucket).createSignedUrl(v.storage_path, 3600, { download: v.original_filename }) : { data: null };
          return { v: v.version_number, name: v.original_filename, size: Number(v.file_size || 0), at: v.created_at, sha: String(v.checksum ?? ""), url: signed.data?.signedUrl ?? undefined };
        }),
      );
      const ref = String(r.submission_number);
      idOf[ref] = r.id;
      papers.push({
        ...(!reg && paidEditions.has(r.conference_edition_id) ? {paidEditionSeat:true}:{}),
        reference: ref,
        ...(r.custom_answers?.duplicate_link?.canonical_reference?{linkedReference:r.custom_answers.duplicate_link.canonical_reference}:{}),
        edition: { slug: ed.slug, name: ed.short_name ?? ed.name, mark: ed.series?.acronym ?? (ed.short_name ?? "").split(" ")[0], dates: dates(ed.starts_at, ed.ends_at), mode: ed.delivery_mode === "virtual" ? "Virtual" : ed.delivery_mode === "hybrid" ? "Hybrid" : "In person" },
        title: r.title,
        track: r.track?.name ?? "",
        type: r.submission_type === "poster" ? "Poster" : r.submission_type === "proposal" ? "Proposal" : "Abstract",
        abstract: r.abstract ?? "",
        keywords: r.keywords ?? [],
        authors: [...(r.authors ?? [])].sort((a: any, b: any) => a.author_order - b.author_order).map((a: any) => ({ name: a.name, institution: a.institution ?? "", country: "", email: a.email, corresponding: a.is_corresponding, presenting: r.custom_answers?.duplicate_link?false:a.is_presenting })), // eslint-disable-line @typescript-eslint/no-explicit-any
        submittedAt: r.submitted_at,
        origin: r.guest_author_id ? "guest" : "account",
        screening: r.screening_status,
        decision: r.decision_status,
        ...(waiver && ["full_waiver", "concession_50"].includes(String(waiver.status)) ? { grant: { kind: waiver.status === "full_waiver" ? "full" : "half", code: waiver.concession_code ?? "", redeemed: Boolean(waiver.is_redeemed) } } : {}),
        ...(reg ? { registration: { number: reg.registration_number, category: String(reg.category?.name ?? "").replace(/\s*\((INR|USD)\)\s*$/, ""), amount: Number(reg.amount_due || 0), currency: reg.currency === "USD" ? "USD" : "INR", payment: pay, method: "" } } : {}),
        ...(r.revision_due_at ? { revisionDue: r.revision_due_at } : {}),
        ...(decision?.public_comments || askReason ? { feedback: decision?.public_comments ?? askReason } : {}),
        events,
      });
      const changes = r.screening_status === "revision_required" || r.decision_status === "minor_revision" || r.decision_status === "major_revision";
      flows[ref] = { status: changes ? "changes" : r.decision_status === "accepted" ? "passed" : r.decision_status === "rejected" || r.screening_status === "failed" ? "declined" : "with_us", files, events: [] };
    }
    return c.json({ papers, flows, ids: idOf });
  });

  /* ── the author's papers and drafts, every conference ────── */
  app.get("/me/submissions", async (c: C) => {
    c.header("Cache-Control","private, no-store");
    const db = c.get("db") as SupabaseClient;
    const userId = c.get("userId") as string;
    const [subs, drafts] = await Promise.all([
      myPaperRows(db,userId,c.env,new URL(c.req.url).origin,"id,submission_number,title,submission_type,screening_status,review_status,decision_status,linked_reference:custom_answers->duplicate_link->>canonical_reference,submitted_at,updated_at,edition:conference_editions(name,short_name,slug,status),track:conference_tracks(name),events:conference_submission_events(event_type,created_at,reason,visible_to_author),decisions:conference_decisions(decision,public_comments,decided_at),registration:conference_registrations(id,registration_number,payment_status,registration_status),versions:conference_submission_versions(version_number,version_type,original_filename,created_at)"),
      db.from("conference_submission_drafts").select("id,title,updated_at,step,edition:conference_editions(name,short_name,slug)").eq("user_id", userId).is("submitted_submission_id", null).order("updated_at", { ascending: false }),
    ]);
    if (subs.error) return c.json({ error: subs.error.message }, 502);
    const items = (subs.data ?? []).map((s) => ({
      ...s,
      // Only what the author is meant to see: no reviewer names, no confidential notes, no internal comments.
      events: ((s.events as { visible_to_author: boolean }[] | null) ?? []).filter((e) => e.visible_to_author),
    }));
    return c.json({ items, drafts: drafts.data ?? [] });
  });

  /* ── the person's own profile (user_profiles) ────────────── */
  app.get("/me/profile", async (c: C) => {
    const db = c.get("db") as SupabaseClient;
    const r = await db.from("user_profiles").select("name,designation,institution,location,orcid_id,research_domains,phone,onboarding_state,notification_preferences").eq("clerk_id", c.get("userId")).maybeSingle();
    if (r.error) return c.json({ error: r.error.message }, 502);
    const d = r.data;
    const cv = ((d?.onboarding_state as Record<string, unknown> | null)?.cv ?? {}) as Record<string, unknown>;
    return c.json({
      profile: d
        ? { printName: d.name ?? "", title: d.designation ?? "", institution: d.institution ?? "", department: String(cv.department ?? ""), country: d.location ?? "", orcid: d.orcid_id ?? "", areas: d.research_domains ?? [], phone: d.phone ?? "", positions: cv.positions ?? [], education: cv.education ?? [] }
        : null,
      whatsapp: ((d?.notification_preferences ?? {}) as Record<string, unknown>).whatsapp !== false,
    });
  });

  app.put("/me/profile", async (c: C) => {
    const db = c.get("db") as SupabaseClient;
    const userId = c.get("userId") as string;
    const b = (await c.req.json().catch(() => ({}))) as { profile?: Record<string, any>; whatsapp?: boolean }; // eslint-disable-line @typescript-eslint/no-explicit-any
    const cur = await db.from("user_profiles").select("onboarding_state,notification_preferences").eq("clerk_id", userId).maybeSingle();
    if (!cur.data) return c.json({ error: "Your account has no profile yet. Finish onboarding first." }, 409);
    const p = b.profile ?? {};
    const str = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);
    const phone = str(p.phone, 20).replace(/[^\d+ ]/g, "");
    if (phone && phone.replace(/\D/g, "").length < 10) return c.json({ error: "Enter a mobile number with at least 10 digits." }, 400);
    const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (b.profile) {
      Object.assign(update, {
        name: str(p.printName, 200) || null,
        designation: str(p.title, 200) || null,
        institution: str(p.institution, 300) || null,
        location: str(p.country, 100) || null,
        orcid_id: profileOrcid(str(p.orcid, 40)), // never ORCID's documentation examples (13 Dec 2026)
        research_domains: Array.isArray(p.areas) ? p.areas.map((x: unknown) => str(x, 80)).filter(Boolean).slice(0, 12) : [],
        phone: phone || null,
        onboarding_state: { ...((cur.data.onboarding_state as Record<string, unknown>) ?? {}), cv: { department: str(p.department, 200), positions: Array.isArray(p.positions) ? p.positions.slice(0, 30) : [], education: Array.isArray(p.education) ? p.education.slice(0, 30) : [] } },
      });
    }
    if (typeof b.whatsapp === "boolean") update.notification_preferences = { ...((cur.data.notification_preferences as Record<string, unknown>) ?? {}), whatsapp: b.whatsapp };
    const r = await db.from("user_profiles").update(update).eq("clerk_id", userId);
    if (r.error) return c.json({ error: r.error.message }, 502);
    return c.json({ ok: true });
  });

  /* ── the signed-in person's notifications ────────────────── */
  app.get("/me/notifications", async (c: C) => {
    const db = c.get("db") as SupabaseClient;
    const admin = access ? await access.isPlatformAdmin(c) : false;
    let query = db
      .from("conference_notifications")
      .select("id,notification_type,title,body,action_url,action_label,severity,read_at,created_at,expires_at,edition:conference_editions(name,short_name,slug)")
      .eq("user_id", c.get("userId"));
    if (!admin) query = query.neq("notification_type", "organizer_billing_checkout");
    const r = await query.order("created_at", { ascending: false }).limit(60);
    if (r.error) return c.json({ error: r.error.message }, 502);
    const now = Date.now();
    const items = (r.data ?? []).filter((n) => !n.expires_at || Date.parse(n.expires_at as string) > now);
    return c.json({ items, unread: items.filter((n) => !n.read_at).length });
  });

  app.post("/me/notifications/read", async (c: C) => {
    const db = c.get("db") as SupabaseClient;
    const b = (await c.req.json().catch(() => ({}))) as { ids?: string[]; all?: boolean };
    let q = db.from("conference_notifications").update({ read_at: new Date().toISOString() }).eq("user_id", c.get("userId")).is("read_at", null);
    if (!access || !(await access.isPlatformAdmin(c))) q = q.neq("notification_type", "organizer_billing_checkout");
    if (!b.all) q = q.in("id", (b.ids ?? []).slice(0, 100));
    const r = await q;
    if (r.error) return c.json({ error: r.error.message }, 502);
    return c.json({ ok: true });
  });
}

/**
 * After a ported route has written: the side effects the dashboard adds. Runs only on success, and never changes
 * the route's answer.
 */
export async function afterWorkflow(db: SupabaseClient, path: string, method: string, userId: string | null, res: Response, body: unknown, env: Record<string, unknown> = {}, origin = "") {
  if (!res.ok) return;
  const org = path.match(/^\/api\/conferences\/organizer\/([^/]+)\/submissions$/);
  if (org && method === "PATCH" && userId) return whatsappAfterDecision(env, db, origin, userId, org[1], body as never);
  if (method !== "POST") return;
  const m = path.match(/^\/api\/conferences\/([^/]+)\/(abstracts|registrations|funnel)$/);
  if (!m) return;
  const ed = await editionBySlug(db, m[1]);
  if (!ed) return;
  const out = (await res.clone().json().catch(() => ({}))) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const name = ed.short_name ?? ed.name;
  if (m[2] === "abstracts") {
    const s = out.submission as { id: string; submission_number: string; title: string } | undefined;
    if (!s) return;
    if (userId) {
      await db.from("conference_submission_drafts").update({ submitted_submission_id: s.id, updated_at: new Date().toISOString() }).eq("conference_edition_id", ed.id).eq("user_id", userId).is("submitted_submission_id", null);
      await db.from("conference_notifications").update({ read_at: new Date().toISOString() }).eq("dedupe_key", `abstract_draft:${ed.id}:${userId}`).is("read_at", null);
    }
    await notifyOrganizers(db, ed.id, { type: "organizer_abstract_received", title: `New abstract for ${name}`, body: `${s.submission_number}: ${s.title}`, url: "/organize/abstracts", dedupe: `abstract_received:${s.id}` });
    await whatsappAfterAuthorAction(env, db, userId, "abstract", out);
  }
  if (m[2] === "registrations") {
    const r = (out.registration ?? out) as { id?: string; registration_number?: string; payment_status?: string };
    if (!r?.id) return;
    await notifyOrganizers(db, ed.id, { type: "organizer_registration_started", title: `Registration started for ${name}`, body: `${r.registration_number ?? "A delegate"} · payment ${r.payment_status ?? "pending"}`, url: "/organize/registrations", dedupe: `registration_started:${r.id}` });
    await whatsappAfterAuthorAction(env, db, userId, "registration", out);
  }
  if (m[2] === "funnel") {
    const b = body as { event_type?: string; attempt_id?: string; email?: string } | null;
    if (b?.event_type === "payment_failed")
      await notifyOrganizers(db, ed.id, { type: "organizer_payment_failed", title: `A payment failed for ${name}`, body: "Someone tried to pay for registration and it didn't go through. It's in Unpaid registrations.", url: "/organize/registrations", dedupe: `payment_failed:${b.attempt_id}`, severity: "warning" });
  }
}

/* ── WhatsApp for the moments that matter (12 Dec 2026) ─────── */

/** The person's mobile: their profile first. Nothing is sent if they turned WhatsApp off in their preferences. */
async function mobileFor(db: SupabaseClient, userId: string | null): Promise<string | null> {
  if (!userId) return null;
  const p = await db.from("user_profiles").select("phone,notification_preferences").eq("clerk_id", userId).maybeSingle();
  const prefs = (p.data?.notification_preferences ?? {}) as Record<string, unknown>;
  if (prefs.whatsapp === false) return null;
  const phone = String(p.data?.phone ?? "").replace(/[^\d+]/g, "");
  return phone.replace(/\D/g, "").length >= 10 ? phone : null;
}

/** Text, or a PDF with a caption, through the platform's WhatsApp engine. Logged on the paper; never throws. */
async function whatsapp(env: Record<string, unknown>, db: SupabaseClient, to: string, text: string, log: { submissionId?: string; actor: string }, pdf?: { bytes: ArrayBuffer; name: string }) {
  try {
    const cfg = resolveWhatsAppConfig(env as never);
    if (!cfg.baseUrl) return;
    const adapter = createWhatsAppAdapter(cfg);
    const r = pdf
      ? await adapter.sendMedia(to, btoaBytes(pdf.bytes), { mediaType: "document", caption: text, fileName: pdf.name, mimeType: "application/pdf" })
      : await adapter.sendText(to, text);
    if (log.submissionId)
      await db.from("conference_submission_events").insert({ submission_id: log.submissionId, event_type: r.ok ? "whatsapp_sent" : "whatsapp_failed", new_state: { channel: "whatsapp", document: pdf?.name ?? null, detail: r.ok ? null : r.detail ?? null }, actor_user_id: log.actor, visible_to_author: false });
  } catch (e) {
    console.warn("whatsapp", e);
  }
}

function btoaBytes(buf: ArrayBuffer) {
  const b = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

/** After the organizer screens or decides: the author hears it on WhatsApp too; accepted papers get the letter. */
export async function whatsappAfterDecision(env: Record<string, unknown>, db: SupabaseClient, origin: string, actor: string, slug: string, body: { submission_id?: string; action?: string; status?: string; decision?: string; comments?: string; reason?: string }) {
  if (!body?.submission_id || (body.action !== "decision" && body.action !== "screening")) return;
  if (body.action === "screening" && body.status !== "revision_required") return;
  const r = await db
    .from("conference_submissions")
    .select("*, track:conference_tracks(id,name,code), authors:conference_submission_authors(*), registration:conference_registrations(id,participation_mode,payment_status,registration_status)")
    .eq("id", body.submission_id)
    .maybeSingle();
  const sub = r.data as Record<string, any> | null; // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!sub) return;
  const to = await mobileFor(db, sub.owner_user_id as string | null);
  if (!to) return;
  const ed = await db.from("conference_editions").select("*, series:conference_series(id,name,acronym,slug), organization:conference_organizations(id,name,slug)").eq("slug", slug).maybeSingle();
  const name = (ed.data?.short_name as string) ?? (ed.data?.name as string) ?? "the conference";
  const ref = String(sub.submission_number);
  if (body.action === "screening")
    return whatsapp(env, db, to, `${name}: the committee asked for a revision of ${ref}, "${sub.title}".${body.reason ? `\n\n${String(body.reason).slice(0, 600)}` : ""}\n\nSend the revised version from My papers in ScholarVault.`, { submissionId: sub.id, actor });
  if (body.decision === "accepted" && ed.data) {
    const doc = await generateAcceptanceLetterPdf(sub, ed.data, (ed.data.settings as Record<string, unknown> | null)?.acceptance_letter as never, origin);
    return whatsapp(env, db, to, `Congratulations! ${ref}, "${sub.title}", is accepted at ${name}. Your acceptance letter is attached. Register to present from My papers in ScholarVault.`, { submissionId: sub.id, actor }, { bytes: doc.output("arraybuffer") as ArrayBuffer, name: `Acceptance_Letter_${ref}.pdf` });
  }
  const what = body.decision === "rejected" ? "the committee's decision is ready" : "the committee asked for changes";
  return whatsapp(env, db, to, `${name}: ${what} for ${ref}, "${sub.title}". The details are in My papers in ScholarVault.`, { submissionId: sub.id, actor });
}

/** Abstract received and registration started: a short WhatsApp confirmation. */
export async function whatsappAfterAuthorAction(env: Record<string, unknown>, db: SupabaseClient, userId: string | null, kind: "abstract" | "registration", out: Record<string, any>) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const to = await mobileFor(db, userId);
  if (!to || !userId) return;
  if (kind === "abstract" && out.submission)
    return whatsapp(env, db, to, `ScholarVault: your abstract ${out.submission.submission_number}, "${out.submission.title}", is received. You'll hear here and by email at each step.`, { submissionId: out.submission.id, actor: userId });
  const reg = out.registration;
  if (kind === "registration" && reg)
    return whatsapp(env, db, to, `ScholarVault: registration ${reg.registration_number} is started. ${reg.payment_status === "waived" ? "Nothing to pay; you're confirmed." : `Amount due: ${reg.currency} ${Number(reg.amount_due).toLocaleString("en-IN")}. The payment link is in your email.`}`, { actor: userId });
}
