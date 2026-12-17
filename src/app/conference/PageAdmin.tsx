/**
 * The organizer's side of a hosted conference page. The page is made with the
 * edition (it reads the edition's tracks, dates and fees), so there is nothing
 * to "create"; the organizer finishes it, sets who can see it, and decides who
 * else runs the edition. Roles are production's conference_members roles.
 *
 * Demo data on: the sample edition; nothing is saved or sent. Demo data off:
 * the open conference's own page (GET /api/public/conference/:slug through
 * toEdition), its announcements (conference_banners), the site-connect line,
 * a checklist that ticks itself from the record, and the real team. Page
 * settings and team changes have no route here yet, so they say so.
 */
import { createContext, useContext, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useEditionDetail } from "@/app/api";
import { toEdition, usePublicConference } from "./real-edition";
import { useOrgApi, useRealMode, useRealSlug } from "@/app/real/organizer";
import type { Edition } from "./edition";
import { Link, useNavigate } from "@tanstack/react-router";
import { Check, Copy, ExternalLink, Globe, Lightbulb, ListChecks, Inbox, Settings2, ShieldCheck, UsersRound } from "lucide-react";
import { OnboardingChecklist, type OnboardingTask } from "@/components/hairline/onboarding-checklist";
import { SudoGate } from "@/components/hairline/sudo-gate";
import { TeamMembers, type TeamMember } from "@/components/hairline/team-members";
import { SettingsForm, SettingsFormError, type SettingsSection } from "@/components/hairline/settings-form";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { OutlineFrame, SectionHead } from "@/preview/organizer/OutlineFrame";
import { Tag } from "@/widgets/kit";
import { day, SAMPLE_EDITION } from "./edition";
import { GuestIntake } from "./GuestIntake";
import { useViewer } from "./viewer";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Production's conference_members roles, in plain words. */
export const ROLES = [
  { id: "chair", label: "Chair", line: "Everything, including team and money" },
  { id: "organizer", label: "Organizer", line: "Abstracts, people, messages and the page" },
  { id: "reviewer", label: "Reviewer", line: "Only the papers assigned to them" },
  { id: "finance", label: "Finance", line: "Registrations, payments and refunds" },
  { id: "certificate_manager", label: "Certificates", line: "Issues and corrects certificates" },
  { id: "viewer", label: "Viewer", line: "Can look, can't change anything" },
] as const;

const SECTIONS = [
  { id: "cp-page", title: "Your page" },
  { id: "cp-finish", title: "Finish it" },
  { id: "cp-settings", title: "Page settings" },
  { id: "cp-intake", title: "Guest submissions" },
  { id: "cp-team", title: "Team" },
];

/** The edition the page admin shows: the sample, or the open conference's real one. */
const EdCtx = createContext<{ e: Edition; real: boolean; slug: string | null }>({ e: SAMPLE_EDITION, real: false, slug: null });
const useEd = () => useContext(EdCtx);

export function ConferencePageAdmin() {
  const real = useRealMode();
  const slug = useRealSlug();
  const pub = usePublicConference(real && slug ? slug : undefined);
  if (!real) return <AdminBody />;
  if (!slug) return <p className="mx-auto mt-10 max-w-md rounded-2xl border border-dashed border-line-strong p-8 text-center text-[13px] text-ink-3">A local draft has no public page yet. Open a saved conference.</p>;
  if (pub.isLoading) return <div className="h-64 animate-pulse rounded-2xl border border-line bg-surface" aria-busy="true" />;
  if (pub.error || !pub.data) return <p className="rounded-xl bg-bad-wash p-4 text-[13px] text-bad">{pub.error ? (pub.error as Error).message : "This conference has no public page yet: drafts and archived editions aren't public."}</p>;
  return (
    <EdCtx.Provider value={{ e: toEdition(pub.data), real: true, slug }}>
      <AdminBody />
    </EdCtx.Provider>
  );
}

function AdminBody() {
  const { e, real } = useEd();
  const sections = real ? SECTIONS.map((x) => (x.id === "cp-intake" ? { id: "cp-intake", title: "Your website" } : x)) : SECTIONS;
  return (
    <OutlineFrame title="Conference page" items={sections.map((s) => ({ ...s, level: 2 }))}>
      <div className="flex flex-col gap-10">
        <section id="cp-page" className="scroll-mt-4">
          <PageCard />
        </section>
        <section id="cp-finish" className="scroll-mt-4">
          <SectionHead icon={<ListChecks />} title="Finish it" line="Tracks, dates and fees come from the edition. A few things only you can add." />
          <Finish />
        </section>
        <section id="cp-settings" className="scroll-mt-4">
          <SectionHead icon={<Settings2 />} title="Page settings" line={`Who can see ${e.name}'s page, and what it takes.`} />
          <PageSettings />
        </section>
        <section id="cp-intake" className="scroll-mt-4">
          {real ? (
            <>
              <SectionHead icon={<Globe />} title="Your website" line="One line on your own conference site shows the live announcement, fills deadlines and closes the buttons when the call closes." />
              <SiteConnect />
            </>
          ) : (
            <>
              <SectionHead icon={<Inbox />} title="Guest submissions" line="Papers from people without an account, from this page or your own site." />
              <GuestIntake />
            </>
          )}
        </section>
        <section id="cp-team" className="scroll-mt-4">
          <SectionHead icon={<UsersRound />} title="Team" line="Everyone who runs this edition, and what each of them can do." />
          <Team />
        </section>
      </div>
    </OutlineFrame>
  );
}

/* ── the page itself ─────────────────────────────────────── */

/** The site-connect line (public/site-connect.js) for this conference. */
function SiteConnect() {
  const { slug } = useEd();
  const [copied, setCopied] = useState(false);
  const snippet = `<script src="${typeof window === "undefined" ? "" : window.location.origin}/site-connect.js" data-conference="${slug}" defer></script>`;
  return (
    <div className="flex max-w-2xl flex-col gap-2 rounded-xl border border-line bg-surface p-3">
      <pre className="overflow-x-auto rounded-lg bg-sunken px-2.5 py-2 font-mono text-[11px] leading-relaxed text-ink-2">{snippet}</pre>
      <Button
        size="sm"
        variant="outline"
        className="self-start"
        onClick={() => {
          void navigator.clipboard?.writeText(snippet).catch(() => {});
          setCopied(true);
          setTimeout(() => setCopied(false), 1400);
        }}
      >
        {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy the line"}
      </Button>
      <p className="text-[11px] text-ink-3">Add it before &lt;/head&gt; on every page of the conference site. Mark a date with data-sv to have it filled.</p>
    </div>
  );
}

/** The conference's announcements (conference_banners), as the page and the site show them. */
function Announcements() {
  const { slug } = useEd();
  const q = useEditionDetail(slug);
  const banners = q.data?.banners ?? [];
  if (!banners.length) return null;
  return (
    <ul className="divide-y divide-line border-t border-line">
      {banners.map((b) => (
        <li key={b.id} className="flex items-center gap-3 px-4 py-2.5 text-[12px]">
          <span className={cn("size-1.5 shrink-0 rounded-full", b.active ? "bg-ok" : "bg-line-strong")} />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium text-ink">{b.title}</span>
            <span className="block truncate text-ink-3">{[b.body, b.ends ? `until ${day(b.ends.slice(0, 10), { day: "numeric", month: "short" })}` : null, b.audience === "edition_registrants" ? "registrants only" : b.audience === "edition_paid" ? "paid delegates only" : "everyone"].filter(Boolean).join(" · ")}</span>
          </span>
          <Tag className={b.active ? "bg-ok-wash text-ok" : ""}>{b.active ? "Live" : "Off"}</Tag>
        </li>
      ))}
    </ul>
  );
}

function PageCard() {
  const { e, real } = useEd();
  const path = `/c/${e.slug}`;
  const url = typeof window === "undefined" ? path : `${window.location.origin}${path}`;
  const [copied, setCopied] = useState(false);
  const close = e.dates.find((d) => d.state === "next");
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
      <div className="grid gap-0 md:grid-cols-[minmax(0,1fr)_220px]">
        <div className="flex flex-col gap-3 p-4 sm:p-5">
          <div className="flex flex-wrap items-center gap-1.5">
            <Tag className="bg-ok-wash text-ok">
              <span className="size-1.5 rounded-full bg-ok" /> Public
            </Tag>
            <Tag>Made with the edition</Tag>
            {!real && <Tag>Sample</Tag>}
          </div>
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-ink">{e.name} has a public page</h2>
            <p className="mt-0.5 text-[13px] leading-relaxed text-ink-2">It was made when the edition was set up and follows the edition: change a date or a fee there and the page changes too. Authors submit and register on it.</p>
          </div>
          <div className="flex min-w-0 items-center gap-2 rounded-xl border border-line bg-paper py-1.5 pr-1.5 pl-3">
            <Globe className="size-3.5 shrink-0 text-ink-3" />
            <span className="num min-w-0 flex-1 truncate text-[13px] text-ink">{url.replace(/^https?:\/\//, "")}</span>
            <Button
              size="xs"
              variant="ghost"
              aria-label="Copy link"
              onClick={() => {
                void navigator.clipboard?.writeText(url).catch(() => {});
                setCopied(true);
                setTimeout(() => setCopied(false), 1400);
              }}
            >
              {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy"}
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
            <Button size="sm" render={<Link to="/c/$slug" params={{ slug: e.slug }} target="_blank" />}>
              <ExternalLink /> Open page
            </Button>
            <Button size="sm" variant="outline" render={<Link to="/c/$slug/submit" params={{ slug: e.slug }} target="_blank" />}>
              Try submitting
            </Button>
          </div>
        </div>
        <MiniPage close={close ? day(close.date, { day: "numeric", month: "short" }) : ""} />
      </div>
      <dl className="grid grid-cols-2 border-t border-line text-[12px] sm:grid-cols-4">
        {[
          ["Tracks", String(e.tracks.length)],
          ["Fee categories", String(e.fees.length)],
          ["Abstracts", e.open.abstracts ? "Open" : "Closed"],
          ["Registration", e.open.registration ? "Open" : "Closed"],
        ].map(([k, v], i) => (
          <div key={k} className={cn("px-4 py-2.5", i > 0 && "border-l border-line", i === 2 && "max-sm:border-l-0 max-sm:border-t", i === 3 && "max-sm:border-t")}>
            <dt className="text-ink-3">{k}</dt>
            <dd className="num font-semibold text-ink">{v}</dd>
          </div>
        ))}
      </dl>
      {real && <Announcements />}
    </div>
  );
}

/** A drawn thumbnail of the public page, so the card shows what people see. */
function MiniPage({ close }: { close: string }) {
  const { e } = useEd();
  return (
    <div aria-hidden className="hidden border-l border-line bg-gradient-to-b from-brand-wash/50 to-paper p-4 md:block">
      <div className="h-full rounded-xl border border-line bg-surface p-3 shadow-card">
        <div className="flex items-center gap-1.5">
          <span className="grid size-5 place-items-center rounded bg-ink text-[6px] font-bold text-paper">{e.mark}</span>
          <span className="text-[9px] font-semibold text-ink">{e.name}</span>
        </div>
        <p className="mt-3 text-[11px] leading-tight font-semibold text-ink">{e.series}</p>
        <p className="mt-1 line-clamp-2 text-[8px] text-ink-3">{e.tagline}</p>
        <div className="mt-2.5 flex gap-1">
          <span className="rounded bg-ink px-1.5 py-0.5 text-[7px] text-paper">Submit</span>
          <span className="rounded border border-line px-1.5 py-0.5 text-[7px] text-ink">Register</span>
        </div>
        {close && <p className="mt-2 text-[7px] text-brand-ink">Abstracts close {close}</p>}
        <div className="mt-3 flex flex-col gap-1">
          {e.tracks.slice(0, 3).map((t) => (
            <span key={t.id} className="h-1.5 rounded-full bg-sunken" style={{ width: `${60 + t.name.length}%` }} />
          ))}
        </div>
      </div>
    </div>
  );
}

/* ── finish it ───────────────────────────────────────────── */

function Finish() {
  const { e, real, slug } = useEd();
  const navigate = useNavigate();
  const go = (page: string) => () => navigate({ to: "/$space/$page", params: { space: "organize", page } });
  const live = (e as Edition & { live?: { website: string | null; people: unknown[] } }).live;
  if (real) {
    const snippet = `<script src="${typeof window === "undefined" ? "" : window.location.origin}/site-connect.js" data-conference="${slug}" defer></script>`;
    const realTasks: OnboardingTask[] = [
      { id: "basics", title: "Tracks, dates and fees", description: e.tracks.length && e.fees.length ? "Read from the edition. Edit them in Edition settings." : "Add tracks and fee categories in Edition settings.", done: e.tracks.length > 0 && e.fees.length > 0, action: { label: "Edition settings", onClick: async () => void go("edition-settings")() } },
      { id: "about", title: "Write the about text", description: "Two short paragraphs: who it's for and what happens there.", done: e.about.length > 0, action: { label: "Edition settings", onClick: async () => void go("edition-settings")() } },
      { id: "chairs", title: "Name the chairs", description: "People trust a call more when they can see who is behind it.", done: (live?.people.length ?? 0) > 0, action: { label: "People", onClick: async () => void go("people")() } },
      { id: "kit", title: "Put the kit on your own website", description: `One line of code adds the live announcement and deadlines to ${e.mark}'s own site.`, done: Boolean(live?.website), action: { label: "Copy the code", pendingLabel: "Copying", onClick: async () => void (await navigator.clipboard?.writeText(snippet).catch(() => {})) } },
    ];
    return <OnboardingChecklist tasks={realTasks} title={`Finish ${e.name}'s page`} doneTitle="The page is complete" doneDescription="Everything a visitor looks for is on it." className="max-w-xl" />;
  }
  const tasks: OnboardingTask[] = [
    { id: "basics", title: "Tracks, dates and fees", description: "Read from the edition. Edit them in Edition settings.", done: true },
    { id: "about", title: "Write the about text", description: "Two short paragraphs: who it's for and what happens there.", done: true },
    {
      id: "logo",
      title: "Add your conference logo",
      description: "A square PNG. Until then the page shows the series mark.",
      action: { label: "Upload logo", pendingLabel: "Uploading", onClick: () => wait(1200) },
    },
    {
      id: "chairs",
      title: "Name the chairs",
      description: "People trust a call more when they can see who is behind it.",
      action: { label: "Add chairs", pendingLabel: "Saving", onClick: () => wait(900) },
    },
    {
      id: "kit",
      title: "Put the kit on your own website",
      description: `One line of code adds Submit and Register to ${e.mark}'s own site. It is the one open item in the trust checks.`,
      action: { label: "Copy the code", pendingLabel: "Copying", onClick: () => wait(600) },
    },
  ];
  return <OnboardingChecklist tasks={tasks} title={`Finish ${e.name}'s page`} doneTitle="The page is complete" doneDescription="Everything a visitor looks for is on it." className="max-w-xl" />;
}

/* ── settings ────────────────────────────────────────────── */

const TAKEN = new Set(["icds", "icds-2026", "scholarvault", "admin", "c"]);

const SETTINGS: SettingsSection[] = [
  {
    title: "Address and visibility",
    description: "The link you share. Changing it later breaks links already sent.",
    fields: [
      {
        type: "text",
        name: "slug",
        label: "Page address",
        prefix: "/c/",
        maxLength: 40,
        validate: (v) => (/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v) ? null : "Lowercase letters, numbers and single dashes only."),
        check: async (v, { signal }) => {
          await wait(500);
          if (signal.aborted) return null;
          return TAKEN.has(v) ? "Another page uses this address." : null;
        },
        checkPassed: "Available",
      },
      {
        type: "choice",
        name: "visibility",
        label: "Who can see it",
        options: [
          { value: "public", label: "Public" },
          { value: "unlisted", label: "Link only" },
          { value: "draft", label: "Only the team" },
        ],
      },
      { type: "toggle", name: "listed", label: "Show it in ScholarVault conferences", description: "Listed with the other conferences hosted on ScholarVault, so researchers can find it." },
    ],
  },
  {
    title: "What it takes",
    description: "Turn these off to keep the page up while a form is closed.",
    fields: [
      { type: "toggle", name: "abstracts", label: "Accept abstracts", description: "Closes on its own when the abstract deadline passes." },
      { type: "toggle", name: "registration", label: "Open registration" },
      {
        type: "choice",
        name: "currency",
        label: "Fees shown in",
        description: "Rupees for India, dollars for everyone else.",
        options: [
          { value: "both", label: "₹ and $" },
          { value: "inr", label: "₹ only" },
          { value: "usd", label: "$ only" },
        ],
      },
      { type: "toggle", name: "gst", label: "Offer GST invoices", description: "Indian registrants can add a GSTIN for a tax invoice." },
    ],
  },
  {
    title: "Contact",
    fields: [
      {
        type: "text",
        name: "contact",
        label: "Questions go to",
        placeholder: "team@your-conference.org",
        inputMode: "email",
        autoComplete: "off",
        validate: (v) => (!v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? null : "That doesn't look like an email address."),
      },
    ],
  },
];

function PageSettings() {
  const { e, real } = useEd();
  const live = (e as Edition & { live?: { status: string; currency: string } }).live;
  return (
    <div className="flex max-w-2xl flex-col gap-2">
      <SettingsForm
        sections={real ? SETTINGS.map((x) => ({ ...x, fields: x.fields.map((f) => (f.name === "slug" ? { ...f, check: undefined } : f)) })) : SETTINGS}
        autosave
        defaultValue={
          real
            ? { slug: e.slug, visibility: live?.status === "draft" ? "draft" : "public", listed: live?.status !== "draft", abstracts: e.open.abstracts, registration: e.open.registration, currency: live?.currency === "USD" ? "usd" : "both", gst: true, contact: "" }
            : { slug: SAMPLE_EDITION.slug, visibility: "public", listed: true, abstracts: true, registration: true, currency: "both", gst: true, contact: "" }
        }
        onSave={async (patch) => {
          if (real) throw new SettingsFormError("Not saved: page settings follow the edition. Change dates and status in Edition settings.", {});
          await wait(700);
          if (typeof patch.slug === "string" && TAKEN.has(patch.slug)) throw new SettingsFormError("Not saved.", { slug: "Another page uses this address." });
        }}
      />
      <p className="text-[11px] text-ink-3">{real ? "Read from the edition: the page opens and closes its forms with the edition's dates." : "This preview saves settings in the page only. Nothing reaches the live conference."}</p>
    </div>
  );
}

/* ── team ────────────────────────────────────────────────── */


type RealTeam = { team: { id: string; role: string; name: string | null; email: string | null }[] };

function Team() {
  const { real, slug, e } = useEd();
  const api = useOrgApi();
  const q = useQuery({ queryKey: ["org-settings", slug], enabled: real && Boolean(slug), queryFn: () => api<RealTeam>(`/real/organizer/${slug}/settings`) });
  if (real) {
    if (q.isLoading) return <div className="h-40 animate-pulse rounded-2xl border border-line bg-surface" aria-busy="true" />;
    return <RealTeamList key={q.dataUpdatedAt} name={e.name} rows={q.data?.team ?? []} />;
  }
  return <SampleTeam />;
}

/** The real team (conference_members): shown as they are; changes say plainly that they aren't connected here yet. */
function RealTeamList({ name, rows }: { name: string; rows: RealTeam["team"] }) {
  const v = useViewer();
  const notHere = async () => {
    throw new Error("Team changes aren't connected in this app yet.");
  };
  const [members, setMembers] = useState<TeamMember[]>(
    rows.map((m) => ({ id: m.id, name: m.name ?? m.email ?? "Member", email: m.email ?? "", role: m.role === "chair" ? "Chair" : m.role, status: "active" as const, you: !!v.email && m.email === v.email, locked: m.role === "chair" })),
  );
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_280px]">
      <TeamMembers
        title={`People on ${name}`}
        description="Everyone with an active role on this edition."
        roles={ROLES.filter((r) => r.id !== "chair").map((r) => ({ value: r.id, label: r.label, description: r.line }))}
        inviteRole="organizer"
        value={members}
        onValueChange={setMembers}
        onInvite={notHere}
        onRoleChange={notHere}
        onRemove={notHere}
        onResend={notHere}
        resendAfter={30}
      />
      <aside className="rounded-xl border border-line bg-surface p-3">
        <p className="text-[12px] font-semibold text-ink">What each role can do</p>
        <ul className="mt-2 flex flex-col gap-2">
          {ROLES.map((r) => (
            <li key={r.id} className="text-[12px] leading-snug">
              <span className="font-medium text-ink">{r.label}</span>
              <span className="block text-ink-3">{r.line}</span>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}

function SampleTeam() {
  const v = useViewer();
  const [members, setMembers] = useState<TeamMember[]>([
    { id: "me", name: v.name || "You", email: v.email || "you@example.edu", role: "Chair", status: "active", lastActiveAt: Date.now(), you: true, locked: true },
    { id: "s1", name: "Kavya Nair", email: "kavya@example.edu", role: "organizer", status: "active", lastActiveAt: Date.now() - 3 * 3600_000 },
    { id: "s2", name: "Arjun Das", email: "arjun@example.org", role: "finance", status: "invited", invitedAt: Date.now() - 40_000 },
  ]);
  const [handedTo, setHandedTo] = useState("");
  const others = members.filter((m) => m.id !== "me" && m.status === "active");
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_280px]">
      <div className="flex flex-col gap-3">
        <TeamMembers
          title="People on ICDS 2027"
          description="Sample team. Invites are shown here, never emailed from this preview."
          roles={ROLES.filter((r) => r.id !== "chair").map((r) => ({ value: r.id, label: r.label, description: r.line }))}
          inviteRole="organizer"
          value={members}
          onValueChange={setMembers}
          onInvite={async (emails, role) => {
            await wait(700);
            return emails.map((email) => ({ id: email, email, role, status: "invited" as const, invitedAt: Date.now() }));
          }}
          onRoleChange={async (_m, role) => {
            await wait(500);
            if (role === "finance" && !others.length) throw new Error("Finance needs a signed-in member first.");
          }}
          onRemove={async () => {
            await wait(500);
          }}
          onResend={async () => {
            await wait(500);
          }}
          resendAfter={30}
        />
        <div className="flex flex-col gap-2 rounded-xl border border-line bg-surface p-3 sm:flex-row sm:items-center">
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 text-[13px] font-medium text-ink">
              <ShieldCheck className="size-4 text-ink-3" /> Hand over the chair
            </span>
            <span className="block text-[11px] text-ink-3">{handedTo ? `Handed to ${handedTo} (sample). You're now an organizer.` : "The chair controls the team and the money. Handing it over asks you to confirm it's you."}</span>
          </span>
          {!handedTo && (
            <div className="flex items-center gap-2">
              <select id="chair-to" aria-label="New chair" className="h-8 rounded-md border border-input bg-background px-2 text-xs text-ink" defaultValue={others[0]?.name ?? ""}>
                {others.map((m) => (
                  <option key={m.id}>{m.name}</option>
                ))}
              </select>
              <SudoGate
                scope="team"
                reason="Handing over the chair gives them the team and the money."
                methods={["code", "passkey"]}
                codeHint={v.email || "your email"}
                sendCode={() => wait(400)}
                verify={async (proof) => {
                  await wait(600);
                  if (proof.method === "code" && proof.code.length < 6) throw new Error("Enter all 6 digits.");
                  return 5 * 60_000;
                }}
              >
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!others.length}
                  onClick={() => setHandedTo((document.getElementById("chair-to") as HTMLSelectElement | null)?.value || others[0]?.name || "")}
                >
                  Hand over
                </Button>
              </SudoGate>
            </div>
          )}
        </div>
      </div>
      <aside className="rounded-xl border border-line bg-surface p-3">
        <p className="text-[12px] font-semibold text-ink">What each role can do</p>
        <ul className="mt-2 flex flex-col gap-2">
          {ROLES.map((r) => (
            <li key={r.id} className="text-[12px] leading-snug">
              <span className="font-medium text-ink">{r.label}</span>
              <span className="block text-ink-3">{r.line}</span>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}

/* ── the nudge on the Editions page ──────────────────────── */

const NUDGE = "sv:page-nudge";

/** Shown above the edition until the organizer opens or hides it. */
export function PageNudge() {
  const navigate = useNavigate();
  const real = useRealMode();
  const [hidden, setHidden] = useState(() => typeof localStorage !== "undefined" && localStorage.getItem(NUDGE) === "off");
  if (hidden || real) return null;
  const hide = () => {
    localStorage.setItem(NUDGE, "off");
    setHidden(true);
  };
  return (
    <div className="mb-4 flex flex-col gap-3 rounded-2xl border border-brand/25 bg-brand-wash/40 p-3 sm:flex-row sm:items-center">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-surface text-brand-ink">
        <Lightbulb className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold text-ink">{SAMPLE_EDITION.name} has a public page. Finish it before you share the call.</p>
        <p className="text-[12px] text-ink-2">Three things left: your logo, the chairs, and the kit on your website.</p>
      </div>
      <div className="flex gap-2">
        <Button
          size="sm"
          onClick={() => {
            hide();
            void navigate({ to: "/$space/$page", params: { space: "organize", page: "conference-page" } });
          }}
        >
          Review the page
        </Button>
        <Button size="sm" variant="ghost" onClick={hide}>
          Later
        </Button>
      </div>
    </div>
  );
}
