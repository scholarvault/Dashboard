/**
 * Public conference pages on real data (12 Dec 2026).
 *
 * With Demo data off, /c/:slug and its submit, register and apply pages read GET /api/public/conference/:slug (the
 * same answer the edition's own HTML site gets from site-connect.js) and fill the existing page design through
 * EditionContext. Submitting and registering hand over to the edition's live forms, which write through production
 * today: nothing here writes, so no test record can reach the real tables.
 */
import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation, useParams } from "@tanstack/react-router";
import { ArrowRight, ArrowUpRight, Megaphone, Ticket, Upload, UserPlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EditionContext } from "./ConferencePage";
import type { Edition, KeyDate } from "./edition";

export type PublicConference = {
  slug: string;
  name: string;
  short: string | null;
  year: number | null;
  description: string | null;
  website: string | null;
  venue: string | null;
  city: string | null;
  country: string | null;
  mode: string | null;
  starts: string | null;
  ends: string | null;
  submissionOpens: string | null;
  submissionCloses: string | null;
  registrationOpens: string | null;
  registrationCloses: string | null;
  status: string;
  currency: string;
  series: { name: string | null; acronym: string | null } | null;
  organization: string | null;
  open: { abstracts: boolean; registration: boolean };
  tracks: { id: string; name: string; code: string | null; description: string | null }[];
  fees: { id: string; name: string; code: string | null; type: string; amount: number; currency: string }[];
  people: { role: string; name: string; institution: string | null }[];
  announcement: { title: string; body: string | null; tone: string; action_label: string | null; action_url: string | null } | null;
  trust: { score: number; checks: { label: string; ok: boolean }[] };
};

/** Production still serves the dashboard paths a banner may link to. */
const PRODUCTION = "https://app.scholarvault.in";
export const absolute = (u: string | null) => (!u ? null : u.startsWith("/") ? PRODUCTION + u : u);

const iso = (x: string | null) => (x ? x.slice(0, 10) : "");

/** The page's Edition shape from the public record. Fields the record doesn't hold stay empty, never invented. */
export function toEdition(p: PublicConference): Edition & { live: PublicConference } {
  const today = new Date().toISOString().slice(0, 10);
  const raw: { id: string; label: string; date: string }[] = [
    { id: "cfp", label: "Call for abstracts opens", date: iso(p.submissionOpens) },
    { id: "abs", label: "Abstracts close", date: iso(p.submissionCloses) },
    { id: "reg", label: "Registration closes", date: iso(p.registrationCloses) },
    { id: "conf", label: "Conference day", date: iso(p.starts) },
  ].filter((d) => d.date);
  const next = raw.find((d) => d.date >= today)?.id;
  const dates: KeyDate[] = raw.map((d) => ({ ...d, state: d.date < today ? "done" : d.id === next ? "next" : "later" }));
  // "Faculty / Researcher (INR)" and "(USD)" are one fee in two currencies.
  const byName = new Map<string, { label: string; who: string; inr: number; usd: number; id: string; ids: { INR?: string; USD?: string } }>();
  for (const f of p.fees) {
    const label = f.name.replace(/\s*\((INR|USD)\)\s*$/i, "").trim();
    // The fee id drops the currency ("student_scholar_inr" -> "student_scholar"): one fee in two currencies, and the
    // register flow knows presenting categories by that id (it offers the accepted-paper picker for them).
    const cur = byName.get(label) ?? { id: (f.code ?? label).replace(/_(inr|usd)$/i, ""), label, who: f.type.replace(/_/g, " "), inr: 0, usd: 0, ids: {} };
    cur.ids[f.currency === "USD" ? "USD" : "INR"] = f.id;
    if (f.currency === "USD") cur.usd = f.amount;
    else cur.inr = f.amount;
    byName.set(label, cur);
  }
  const about = (p.description ?? "").split(/\n+/).filter(Boolean);
  return {
    slug: p.slug,
    series: p.series?.name ?? p.name,
    mark: (p.series?.acronym ?? p.short ?? p.name).slice(0, 4),
    name: p.short ?? p.name,
    edition: 0,
    tagline: about[0]?.split(/(?<=\.)\s/)[0] ?? "",
    starts: iso(p.starts),
    ends: iso(p.ends) || iso(p.starts),
    mode: p.mode === "virtual" || p.mode === "online" ? "Virtual" : p.mode === "hybrid" ? "Hybrid" : "In person",
    venue: [p.venue, p.city && p.city !== "Online" ? p.city : null].filter(Boolean).join(", ") || "Virtual",
    host: "Hosted on ScholarVault",
    organizers: p.organization ? [{ role: "Organized by", name: p.organization }] : [],
    about,
    tracks: p.tracks.map((t) => ({ id: t.code ?? t.name, name: t.name, line: t.description ?? "" })),
    dates,
    fees: [...byName.values()],
    gstRate: 0,
    abstractWords: { min: 150, max: 300 },
    keywordsMin: 3,
    keywordsMax: 8,
    types: [{ id: "abstract", label: "Abstract", line: "As set in the call for papers" }],
    health: p.trust,
    open: p.open,
    live: p,
  };
}

export function usePublicConference(slug: string | undefined) {
  return useQuery({
    queryKey: ["public-conference", slug],
    enabled: Boolean(slug),
    queryFn: async () => {
      const r = await fetch(`/api/public/conference/${encodeURIComponent(slug ?? "")}`);
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`The conference couldn't be loaded (${r.status}).`);
      return (await r.json()) as PublicConference;
    },
  });
}

function Shell({ children }: { children: ReactNode }) {
  return <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-3 px-6 text-center">{children}</div>;
}

/** Wraps a public page: loads the edition, shows its announcement, and provides it to the page. */
export function RealEdition({ children, slug: forced }: { children: ReactNode; slug?: string }) {
  const params = useParams({ strict: false }) as { slug?: string };
  const slug = forced ?? params.slug;
  const q = usePublicConference(slug);
  if (q.isLoading) return <Shell><div className="h-24 w-full animate-pulse rounded-2xl bg-sunken" /></Shell>;
  if (q.error) return <Shell><p className="text-[13px] text-ink-2">{(q.error as Error).message}</p></Shell>;
  if (!q.data)
    return (
      <Shell>
        <p className="text-[15px] font-semibold text-ink">No published conference at this address</p>
        <p className="text-[13px] text-ink-2">Check the link with the organizers. Drafts aren't public until they open their call.</p>
      </Shell>
    );
  const e = toEdition(q.data);
  const a = q.data.announcement;
  const href = absolute(a?.action_url ?? null);
  return (
    <EditionContext.Provider value={e}>
      {a && <Announcement a={a} href={href} slug={slug ?? ""} />}
      {children}
    </EditionContext.Provider>
  );
}

/**
 * The organizers' announcement (17 Dec 2026): on the conference's main page only, not inside the submission,
 * registration or application forms (it pointed back at the form you were already in), and it can be closed. Closed
 * stays closed on this device until the organizers post a different announcement.
 */
function Announcement({ a, href, slug }: { a: NonNullable<PublicConference["announcement"]>; href: string | null; slug: string }) {
  const path = useLocation({ select: (l) => l.pathname.replace(/\/+$/, "") });
  const key = `sv:announcement-closed:${slug}:${a.title}`;
  const [closed, setClosed] = useState(() => {
    try {
      return localStorage.getItem(key) === "1";
    } catch {
      return false;
    }
  });
  if (closed || path !== `/c/${slug}`) return null;
  const close = () => {
    try {
      localStorage.setItem(key, "1");
    } catch {
      /* private mode: closed for this visit */
    }
    setClosed(true);
  };
  return (
    <div className="relative">
      {(
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-[#e8d5ad] bg-[#fbf3e2] px-10 py-2 dark:border-[#4a3b20] dark:bg-[#2a2317] text-center text-[13px] text-ink">
          <Megaphone className="size-4 shrink-0 text-brand" />
          <b className="font-semibold">{a.title}</b>
          {a.body && <span className="text-ink-2">{a.body}</span>}
          {href && a.action_label && (
            <a href={href} className="inline-flex items-center gap-1 font-medium underline underline-offset-2">
              {a.action_label} <ArrowRight className="size-3.5" />
            </a>
          )}
        </div>
      )}
      <button type="button" aria-label="Close the announcement" onClick={close} className="absolute right-1.5 top-1.5 grid size-8 place-items-center rounded-full text-ink-3 hover:bg-black/5 hover:text-ink dark:hover:bg-white/10">
        <X className="size-4" />
      </button>
    </div>
  );
}

const FORMS = {
  submit: { icon: Upload, title: "Submit your abstract", page: "submit-paper", line: "Abstracts go through the conference's official form, which confirms your email and gives you a reference starting SV-." },
  register: { icon: Ticket, title: "Register for the conference", page: "register", line: "Registration and payment run on the conference's official form, with Federal Bank (UPI, cards, net banking) and international cards." },
  apply: { icon: UserPlus, title: "Apply to speak or join the committee", page: "speaker-form", line: "Applications go through the conference's official form; the organizers reply by email." },
} as const;

/** Submit, register and apply on real data: the real dates and fees, then the official live form. */
export function OfficialForm({ kind }: { kind: keyof typeof FORMS }) {
  const { slug } = useParams({ strict: false }) as { slug?: string };
  const q = usePublicConference(slug);
  const f = FORMS[kind];
  const p = q.data;
  const site = p?.website?.replace(/\/$/, "");
  const closed = p && ((kind === "submit" && !p.open.abstracts) || (kind === "register" && !p.open.registration));
  return (
    <Shell>
      <f.icon className="size-6 text-brand" />
      <p className="text-[17px] font-semibold text-ink">{f.title}</p>
      {p && <p className="text-[13px] font-medium text-ink-2">{p.short ?? p.name}</p>}
      <p className="text-[13px] leading-relaxed text-ink-2">{closed ? "This is closed for the edition. The organizers can reopen it." : f.line}</p>
      {p && kind === "submit" && p.submissionCloses && <p className="text-xs text-ink-3">Closes {new Date(p.submissionCloses).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}</p>}
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        {site && !closed && (
          <Button render={<a href={`${site}/${f.page}`} />}>
            Open the official form <ArrowUpRight />
          </Button>
        )}
        {slug && (
          <Button variant="outline" render={<Link to="/c/$slug" params={{ slug }} />}>
            Back to the conference
          </Button>
        )}
      </div>
    </Shell>
  );
}
