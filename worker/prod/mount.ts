/**
 * Production's conference workflow, mounted on the Worker under the same /api/conferences paths (12 Dec 2026).
 * Ported from ScholarVault Web App v2: submission, drafts and drop-off funnel, screening, reviewers, AI review,
 * decisions, acceptance letters, registrations and the email outbox. Each request runs in its own scope
 * (shim/context.ts) so production's auth(), supabaseAdmin and process.env resolve to this request.
 */
import type { Hono } from "hono";
import { createClient } from "@supabase/supabase-js";
import { runInRequest } from "./shim/context";
import { afterWorkflow } from "./extras";
import * as cc1 from "./src/app/api/credentials/[number]/correction-request/route";
import * as cc2 from "./src/app/api/credentials/[number]/engagement/route";
import * as cc3 from "./src/app/api/conferences/organizer/[slug]/credential-corrections/route";
import * as cc4 from "./src/app/api/conferences/organizer/[slug]/credentials/[id]/reissue/route";
import * as cc5 from "./src/app/api/conferences/organizer/[slug]/credentials/route";
import * as rf1 from "./src/app/api/referral/program/route";
import * as pt1 from "./src/app/api/conferences/organizer/[slug]/participants/route";
import * as co1 from "./src/app/api/conferences/registrations/[id]/checkout/route";
import * as pf1 from "./src/app/api/payments/federal/return/route";
import * as rf2 from "./src/app/api/referral/apply/route";
import * as r0 from "./src/app/api/conferences/organizer/[slug]/acceptance-letter/route";
import * as r1 from "./src/app/api/conferences/organizer/[slug]/acceptance-letter/sample/route";
import * as r2 from "./src/app/api/conferences/organizer/[slug]/ai-review/route";
import * as r3 from "./src/app/api/conferences/organizer/[slug]/checklist/route";
import * as r4 from "./src/app/api/conferences/organizer/[slug]/reviewers/invite/route";
import * as r5 from "./src/app/api/conferences/organizer/[slug]/reviewers/route";
import * as r6 from "./src/app/api/conferences/organizer/[slug]/submissions/route";
import * as r7 from "./src/app/api/conferences/organizer/[slug]/submissions/[id]/document/route";
import * as r8 from "./src/app/api/conferences/organizer/[slug]/suggest-comment/route";
import * as r9 from "./src/app/api/conferences/reviewer/assignments/[id]/document/route";
import * as r10 from "./src/app/api/conferences/reviewer/assignments/[id]/route";
import * as r11 from "./src/app/api/conferences/reviewer/invitations/[token]/route";
import * as r12 from "./src/app/api/conferences/submissions/[id]/document/route";
import * as r13 from "./src/app/api/conferences/submissions/[id]/feedback/route";
import * as r14 from "./src/app/api/conferences/[slug]/abstracts/route";
import * as r15 from "./src/app/api/conferences/[slug]/funnel/route";
import * as r16 from "./src/app/api/conferences/[slug]/notifications/route";
import * as r17 from "./src/app/api/conferences/[slug]/payment-status/route";
import * as r18 from "./src/app/api/conferences/[slug]/registration-options/route";
import * as r19 from "./src/app/api/conferences/[slug]/registrations/route";
import * as r20 from "./src/app/api/conferences/[slug]/submissions/route";
import * as r21 from "./src/app/api/conferences/[slug]/submissions/[reference]/acceptance-letter/route";

import { guestOptions, guestSubmissions, guestConfirm, guestSubmissionRecord, guestRevision, guestRegistrations, guestRegistrationRecord } from "./src/features/conferences/native-guest/routes";

type Handler = (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;
import * as banners from "./compat/banners";
import * as credentials_preview from "./compat/credentials-preview";
import * as credentials_download from "./compat/credentials-download";
import * as credentials_feedback from "./compat/credentials-feedback";
import * as conferences_public_people from "./compat/conferences-public-people";
import * as conferences_public_registration_options from "./compat/conferences-public-registration-options";
import * as conference_local_price from "./compat/conference-local-price";
import * as conferences_trust_badge from "./compat/conferences-trust-badge";
import * as conferences_leads from "./compat/conferences-leads";
import * as conferences_applications from "./compat/conferences-applications";
import * as conferences_banners from "./compat/conferences-banners";
import * as website from "./compat/site-submissions";
import * as checkout from "./compat/site-checkout";
const METHODS = ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"] as const;

/** The Worker env as process.env, with production's names for the settings this app calls differently. */
function syncEnv(env: Record<string, unknown>) {
  const pe = (globalThis as unknown as { process?: { env: Record<string, string> } }).process?.env;
  if (!pe) return;
  for (const [k, v] of Object.entries(env)) if (typeof v === "string") pe[k] = v;
  if (!pe.SCHOLARVAULT_PLATFORM_ADMIN_EMAILS && pe.PLATFORM_ADMIN_EMAILS) pe.SCHOLARVAULT_PLATFORM_ADMIN_EMAILS = pe.PLATFORM_ADMIN_EMAILS;
  if (!pe.SCHOLARVAULT_PLATFORM_ADMIN_IDS && pe.PLATFORM_ADMIN_IDS) pe.SCHOLARVAULT_PLATFORM_ADMIN_IDS = pe.PLATFORM_ADMIN_IDS;
  if (!pe.NEXT_PUBLIC_SUPABASE_URL && pe.SUPABASE_URL) pe.NEXT_PUBLIC_SUPABASE_URL = pe.SUPABASE_URL;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mount(app: Hono<any>, path: string, mod: Record<string, unknown>) {
  for (const m of METHODS) {
    const h = mod[m] as Handler | undefined;
    if (!h) continue;
    app.on(m, path, async (c) => {
      const env = c.env as Record<string, unknown>;
      syncEnv(env);
      const url = (env.SUPABASE_URL ?? env.NEXT_PUBLIC_SUPABASE_URL) as string;
      const db = (c.get("db") as ReturnType<typeof createClient> | undefined) ?? createClient(url, env.SUPABASE_SERVICE_ROLE_KEY as string, { auth: { persistSession: false, autoRefreshToken: false } });
      const req = c.req.raw as Request & { nextUrl?: URL };
      Object.defineProperty(req, "nextUrl", { value: new URL(req.url), configurable: true });
      const cookies = new Map<string, string>();
      const userId = (c.get("userId") as string | undefined) ?? null;
      const funnelBody = (m === "POST" && path.endsWith("/funnel")) || (m === "PATCH" && path.endsWith("/submissions")) ? await req.clone().json().catch(() => null) : null;
      const background: Promise<unknown>[] = [];
      const res = await runInRequest({ userId, env, db, request: req, cookies, background }, () => h(req, { params: Promise.resolve(c.req.param() as Record<string, string>) }));
      // Emails production sends after answering: kept alive until they finish.
      if (background.length) {
        const all = Promise.allSettled(background);
        try {
          c.executionCtx.waitUntil(all);
        } catch {
          await all; // no execution context (tests): just wait
        }
      }
      // The dashboard's own side effects (organizer notifications, drafts closed); they never change the answer.
      // In the background: notifications to organizers, WhatsApp (with the letter PDF), drafts closed.
      const after = afterWorkflow(db as never, new URL(req.url).pathname, m, userId, res.clone(), funnelBody, env, new URL(req.url).origin).catch((e) => console.warn("afterWorkflow", e));
      try {
        c.executionCtx.waitUntil(after);
      } catch {
        await after;
      }
      if (!cookies.size) return res;
      const out = new Response(res.body, res);
      for (const [k, v] of cookies) out.headers.append("Set-Cookie", `${k}=${encodeURIComponent(v)}; Path=/; HttpOnly; Secure; SameSite=Lax${v ? "" : "; Max-Age=0"}`);
      return out;
    });
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mountConferenceWorkflow(app: Hono<any>) {
  mount(app, "/banners", banners);
  mount(app, "/credentials/:number/preview", credentials_preview);
  mount(app, "/credentials/:number/download", credentials_download);
  mount(app, "/credentials/:number/feedback", credentials_feedback);
  mount(app, "/conferences/:slug/public-people", conferences_public_people);
  mount(app, "/conferences/:slug/public-registration-options", conferences_public_registration_options);
  mount(app, "/conferences/:slug/local-price", conference_local_price);
  mount(app, "/conferences/:slug/trust-badge", conferences_trust_badge);
  mount(app, "/conferences/:slug/leads", conferences_leads);
  mount(app, "/conferences/:slug/applications", conferences_applications);
  mount(app, "/conferences/:slug/banners", conferences_banners);

  // Certificates: a holder asks for a correction; organizers answer it (ported 12 Dec 2026).
  mount(app, "/credentials/:number/correction-request", cc1);
  mount(app, "/credentials/:number/engagement", cc2);
  mount(app, "/conferences/organizer/:slug/credential-corrections", cc3);
  mount(app, "/conferences/organizer/:slug/credentials/:id/reissue", cc4);
  mount(app, "/conferences/organizer/:slug/credentials", cc5);
  // Attendance and bank wires (ported): attended/presented unlocks certificates.
  mount(app, "/conferences/organizer/:slug/participants", pt1);
  // Payment: the gateway's page for a registration, and the gateway's return (ported).
  mount(app, "/conferences/registrations/:id/checkout", co1);
  mount(app, "/payments/federal/return", pf1);
  // Referrals: your code, who joined, credits earned; apply a code (ported).
  mount(app, "/referral/program", rf1);
  mount(app, "/referral/apply", rf2);
  mount(app, "/conferences/organizer/:slug/acceptance-letter", r0);
  mount(app, "/conferences/organizer/:slug/acceptance-letter/sample", r1);
  mount(app, "/conferences/organizer/:slug/ai-review", r2);
  mount(app, "/conferences/organizer/:slug/checklist", r3);
  mount(app, "/conferences/organizer/:slug/reviewers/invite", r4);
  mount(app, "/conferences/organizer/:slug/reviewers", r5);
  mount(app, "/conferences/organizer/:slug/submissions", r6);
  mount(app, "/conferences/organizer/:slug/submissions/:id/document", r7);
  mount(app, "/conferences/organizer/:slug/suggest-comment", r8);
  mount(app, "/conferences/reviewer/assignments/:id/document", r9);
  mount(app, "/conferences/reviewer/assignments/:id", r10);
  mount(app, "/conferences/reviewer/invitations/:token", r11);
  mount(app, "/conferences/submissions/:id/document", r12);
  mount(app, "/conferences/submissions/:id/feedback", r13);
  mount(app, "/conferences/:slug/abstracts", r14);
  mount(app, "/conferences/:slug/guest/options", guestOptions);
  mount(app, "/conferences/:slug/guest-checkout", checkout);
  mount(app, "/conferences/:slug/guest/submissions", {
    ...guestSubmissions, OPTIONS:website.OPTIONS,
    POST:(req:Request,args:Parameters<typeof website.POST>[1])=>{
      const origin=req.headers.get("Origin");
      if(origin && origin!==new URL(req.url).origin) return website.POST(req as Parameters<typeof website.POST>[0],args);
      return guestSubmissions.POST(req,args);
    }
  });
  mount(app, "/conferences/:slug/guest/access/confirm", guestConfirm);
  mount(app, "/conferences/:slug/guest/submissions/:reference", guestSubmissionRecord);
  mount(app, "/conferences/:slug/guest/submissions/:reference/revision", guestRevision);
  mount(app, "/conferences/:slug/guest/registrations", guestRegistrations);
  mount(app, "/conferences/:slug/guest/registrations/:reference", guestRegistrationRecord);
  mount(app, "/conferences/:slug/funnel", r15);
  mount(app, "/conferences/:slug/notifications", r16);
  mount(app, "/conferences/:slug/payment-status", r17);
  mount(app, "/conferences/:slug/registration-options", r18);
  mount(app, "/conferences/:slug/registrations", r19);
  mount(app, "/conferences/:slug/submissions", r20);
  mount(app, "/conferences/:slug/submissions/:reference/acceptance-letter", r21);
}
