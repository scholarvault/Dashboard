import {StageEntry,useConfirmation} from "@/app/conferences/StageEntry";
/**
 * The public page of a hosted conference (a ScholarVault series edition), at
 * /c/:slug. It is made the moment an organizer creates the edition, from what
 * they already entered (dates, tracks, fees); they only polish it. Anyone can
 * read it; submitting and registering open their own short flows, and a
 * signed-in researcher is recognised so nothing is typed twice.
 */
import { EditionAnnouncement } from "@/app/announce/Announcement";
import { createContext, useContext, useState, type ReactNode } from "react";
import { Link, useParams } from "@tanstack/react-router";
import type { PublicConference } from "./real-edition";
import { ArrowRight, BadgeCheck, CalendarDays, Check, CircleDashed, Clock3, Globe2, HandHeart, IndianRupee, Layers, MessageCircleQuestion, MapPin, ShieldCheck, Ticket, Upload, UsersRound, Video } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { FaqAccordion, type FaqItem } from "@/components/hairline/faq-accordion";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { OutlineFrame, SectionHead } from "@/preview/organizer/OutlineFrame";
import { Tag } from "@/widgets/kit";
import { day, inr, SAMPLE_EDITION, usd, type Edition } from "./edition";
import { APPLY_ROLES } from "./ApplyFlow";
import { useViewer, ViewerChip } from "./viewer";
import { conferenceSearch, useConferenceOrigin, WorkspaceReturn } from "./navigation";

/** The real edition, when a page sits inside <RealEdition> (Demo data off). Otherwise the sample. */
export const EditionContext = createContext<(Edition & { live?: PublicConference }) | null>(null);

export function useEdition(): Edition & { live?: PublicConference } {
  useParams({ strict: false });
  return useContext(EditionContext) ?? SAMPLE_EDITION;
}

function daysTo(iso: string) {
  return Math.ceil((new Date(iso + "T23:59:59").getTime() - Date.now()) / 86_400_000);
}

const SECTIONS = [
  { id: "about", title: "About", icon: <Layers /> },
  { id: "tracks", title: "Tracks", icon: <BadgeCheck /> },
  { id: "dates", title: "Important dates", icon: <CalendarDays /> },
  { id: "fees", title: "Fees", icon: <IndianRupee /> },
  { id: "format", title: "Format and venue", icon: <Video /> },
  { id: "trust", title: "Conference setup", icon: <ShieldCheck /> },
  { id: "help", title: "Help run it", icon: <HandHeart /> },
  { id: "faq", title: "Questions", icon: <MessageCircleQuestion /> },
];

export function ConferencePage() {
  const e = useEdition();
  const from = useConferenceOrigin();
  const viewer = useViewer();
  const ended = e.ends && new Date(e.ends+"T23:59:59.999").getTime() < Date.now();
  const stageAvailable=e.live && e.mode!=="In person" && e.starts && !/^(cancelled|canceled|completed|draft|archived)$/i.test(e.live.status)
    && new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"})<=new Date(e.live.ends||e.live.starts||"").toLocaleDateString("en-CA",{timeZone:"Asia/Kolkata"});
  const canSubmit = !ended && e.open.abstracts;
  const {registration,pending}=useConfirmation(viewer.signedIn&&e.live?e.slug:undefined);
  const canRegister = !ended && e.open.registration && !registration && !pending;
  const close = e.dates.find((d) => d.id === "abs");
  const left = close ? daysTo(close.date) : null;
  return (
    <div className="min-h-dvh bg-paper text-ink">
      <PublicBar edition={e} />
      {/* The organizers' announcement, when one is live (src/app/announce/Announcement.tsx). */}
      <EditionAnnouncement a={e.live?.announcement} slug={e.slug} />

      {/* Hero */}
      <header className="border-b border-line bg-gradient-to-b from-brand-wash/50 to-paper">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 pb-8 pt-8 sm:px-6 md:pt-12 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-10">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="grid size-9 place-items-center rounded-lg bg-ink text-[11px] font-bold tracking-wide text-paper">{e.mark}</span>
              <span className="text-xs text-ink-3">
                {e.series}
                {e.edition ? ` · edition ${e.edition}` : ""}
              </span>
              {!e.live && <Tag className="bg-sunken text-ink-3">Sample</Tag>}
            </div>
            <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">{e.name}</h1>
            <p className="mt-2 max-w-xl text-[15px] text-ink-2">{e.tagline}</p>
            <div className="mt-4 flex flex-wrap gap-2 text-xs">
              <Meta icon={<CalendarDays />}>
                {e.starts===e.ends?day(e.starts):day(e.starts, { day: "numeric", month: "short" })+" to "+day(e.ends)}
              </Meta>
              <Meta icon={<Video />}>{e.mode}</Meta>
              {e.venue !== e.mode && <Meta icon={<MapPin />}>{e.venue}</Meta>}
            </div>
            {registration&&<p className="mt-4 break-words text-sm font-medium text-ok">Registered · {registration.payment==="waived"?"Fee waived":"Paid"} · {registration.number}</p>}
            {stageAvailable && registration?.mode!=="physical" && (viewer.signedIn?<StageEntry slug={e.slug} publicPage/>:
              <div className="mt-4 rounded-xl border border-line bg-surface p-4 text-ink">
                <h2 className="flex items-center gap-2 text-sm font-semibold"><Video className="size-4 text-brand-ink"/>Virtual Stage</h2>
                <p className="my-2 text-xs leading-relaxed text-ink-2">Use the email you registered with. Confirmed attendees can join here on conference days.</p>
                <a className="inline-flex min-h-11 items-center rounded-xl bg-ink px-4 text-sm font-medium text-paper" href={"/sign-in?conference="+encodeURIComponent(e.slug)}>Sign in or create an account</a>
              </div>)}
            <div className="mt-6 flex flex-wrap items-center gap-2">
              {ended && <Tag>Conference concluded</Tag>}
              {canSubmit && (
                <Button render={<Link to="/c/$slug/submit" params={{ slug: e.slug }} search={conferenceSearch(from) as never} />} size="lg">
                  <Upload /> Submit an abstract
                </Button>
              )}
              {canRegister && (
                <Button render={<Link to="/c/$slug/register" params={{ slug: e.slug }} search={conferenceSearch(from) as never} />} size="lg" variant="outline">
                  <Ticket /> Register
                </Button>
              )}
              {canSubmit && left !== null && left >= 0 && (
                <span className="inline-flex items-center gap-1.5 text-xs text-ink-2">
                  <Clock3 className="size-3.5 text-brand" />
                  Abstracts close in <b className="font-semibold text-ink">{left === 0 ? "less than a day" : `${left} day${left === 1 ? "" : "s"}`}</b>
                </span>
              )}
            </div>
            {viewer.signedIn && (canSubmit || canRegister) && (
              <p className="mt-4 text-xs text-ink-3">
                Signed in as <b className="font-medium text-ink-2">{viewer.name}</b>. Your details are filled in for you when you submit or register.
              </p>
            )}
          </div>
          <TrustCard edition={e} />
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <OutlineFrame title={e.name} windowScroll items={SECTIONS.map((s) => ({ id: s.id, title: s.title, level: 2 }))}>
          <div className="flex flex-col gap-12">
            <Section id="about" icon={<Layers />} title="About" line={e.edition ? `${e.series}, edition ${e.edition}` : e.series}>
              <div className="flex max-w-2xl flex-col gap-3 text-[15px] leading-relaxed text-ink-2">
                {e.about.map((p) => (
                  <p key={p}>{p}</p>
                ))}
              </div>
            </Section>

            <Section id="tracks" icon={<BadgeCheck />} title="Tracks" line="Pick one when you submit. Reviewers are matched by track.">
              <ul className="grid gap-2 sm:grid-cols-2">
                {e.tracks.map((t, i) => (
                  <li key={t.id} className="flex gap-3 rounded-xl border border-line bg-surface p-3.5">
                    <span className="num grid size-6 shrink-0 place-items-center rounded-md bg-sunken text-[11px] font-semibold text-ink-2">{i + 1}</span>
                    <span className="min-w-0">
                      <span className="block text-[14px] font-medium">{t.name}</span>
                      <span className="block text-xs text-ink-3">{t.line}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </Section>

            <Section id="dates" icon={<CalendarDays />} title="Important dates" line="All dates are end of day, India time.">
              <ol className="relative flex flex-col">
                {e.dates.map((d, i) => (
                  <li key={d.id} className="relative flex gap-4 pb-5 last:pb-0">
                    {i < e.dates.length - 1 && <span aria-hidden className="absolute left-[9px] top-5 h-full w-px bg-line-strong" />}
                    <span className={cn("relative z-10 mt-0.5 grid size-[19px] shrink-0 place-items-center rounded-full border", d.state === "done" ? "border-ink-3 bg-ink-3 text-paper" : d.state === "next" ? "border-brand bg-brand text-paper ring-4 ring-brand-wash" : "border-line-strong bg-paper")}>
                      {d.state === "done" && <Check className="size-3" />}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3">
                      <span className={cn("text-[14px]", d.state === "next" ? "font-semibold" : "text-ink-2")}>{d.label}</span>
                      <span className="num text-xs text-ink-3">{day(d.date)}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </Section>

            <Section id="fees" icon={<IndianRupee />} title="Fees" line={ended ? "Fees for this edition." : "Check the registration category that applies to you."}>
              <Fees edition={e} />
            </Section>

            <Section id="format" icon={<Video />} title="Format and venue" line={`${e.mode} · ${e.venue}`}>
              <ul className="grid gap-2 text-[14px] text-ink-2 sm:grid-cols-3">
                {[
                  [Video, "Live sessions", "Every paper is presented live on the ScholarVault stage."],
                  [BadgeCheck, "Verifiable certificates", "Each certificate carries a QR anyone can check."],
                  [UsersRound, "Recordings", "Sessions are recorded for registered delegates."],
                ].map(([I, t, d]) => {
                  const Icon = I as typeof Video;
                  return (
                    <li key={t as string} className="rounded-xl border border-line bg-surface p-3.5">
                      <Icon className="size-4 text-ink-3" />
                      <p className="mt-2 font-medium text-ink">{t as string}</p>
                      <p className="text-xs text-ink-3">{d as string}</p>
                    </li>
                  );
                })}
              </ul>
            </Section>

            <Section id="trust" icon={<ShieldCheck />} title="Conference setup" line="Details recorded for this edition.">
              <div className="grid gap-3 sm:grid-cols-2">
                <ul className="flex flex-col gap-2">
                  {e.health.checks.map((c) => (
                    <li key={c.label} className="flex items-center gap-2 text-[14px] text-ink-2">
                      {c.ok ? <Check className="size-4 text-ok" /> : <CircleDashed className="size-4 text-ink-3" />}
                      {c.label}
                    </li>
                  ))}
                </ul>
                <div className="rounded-xl border border-line bg-surface p-3.5 text-xs text-ink-3">
                  Run by {e.organizers.map((o) => o.name).join(" with ")}. Questions go to the organizers through the conference inbox, never to a personal address.
                </div>
              </div>
            </Section>

            <Section id="help" icon={<HandHeart />} title="Help run it" line="Speak, review or join the committee. No account needed to offer.">
              <div className="grid gap-2 sm:grid-cols-3">
                {APPLY_ROLES.map((r) => (
                  <Link key={r.id} to="/c/$slug/apply/$role" params={{ slug: e.slug, role: r.id }} search={conferenceSearch(from) as never} className="group flex flex-col gap-1 rounded-xl border border-line bg-surface p-3.5 hover:bg-sunken/60">
                    <span className="flex items-center justify-between text-[14px] font-semibold text-ink">
                      {r.title} <ArrowRight className="size-4 text-ink-3 transition-transform group-hover:translate-x-0.5" />
                    </span>
                    <span className="text-xs text-ink-3">{r.line}</span>
                  </Link>
                ))}
              </div>
            </Section>

            <Section id="faq" icon={<MessageCircleQuestion />} title="Questions" line="What authors ask most. Anything else goes to the organizers.">
              <FaqAccordion items={faq(e)} />
            </Section>
          </div>
        </OutlineFrame>
      </div>

      {/* Phones: the two actions stay in reach. */}
      {(canSubmit || canRegister) && <div className="fixed inset-x-0 bottom-0 z-20 flex gap-2 border-t border-line bg-paper/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur md:hidden">
        {canSubmit && <Button render={<Link to="/c/$slug/submit" params={{ slug: e.slug }} search={conferenceSearch(from) as never} />} className="flex-1">
          <Upload /> Submit
        </Button>}
        {canRegister && <Button render={<Link to="/c/$slug/register" params={{ slug: e.slug }} search={conferenceSearch(from) as never} />} variant="outline" className="flex-1">
          <Ticket /> Register
        </Button>}
      </div>}
      <footer className="border-t border-line px-4 pb-24 pt-6 text-center text-xs text-ink-3 md:pb-6">
        {e.name} · {e.host}
      </footer>
    </div>
  );
}

export function PublicBar({ edition, back }: { edition: Edition; back?: boolean }) {
  const from = useConferenceOrigin();
  return (
    <div className="sticky top-0 z-30 border-b border-line bg-paper/90 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 sm:px-6">
        {back ? (
          <Link to="/c/$slug" params={{ slug: edition.slug }} search={conferenceSearch(from) as never} className="flex min-w-0 items-center gap-2 text-sm font-medium text-ink">
            <span className="grid size-7 shrink-0 place-items-center rounded-md bg-ink text-[9px] font-bold text-paper">{edition.mark}</span>
            <span className="truncate">{edition.name}</span>
          </Link>
        ) : (
          <span className="flex items-center gap-2 text-xs text-ink-3">
            <Logo size={24} />
            <span className="hidden sm:inline">Hosted conference</span>
          </span>
        )}
        <span className="ml-auto" />
        <ViewerChip />
      </div>
      <WorkspaceReturn />
    </div>
  );
}

function Meta({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <span className="inline-flex h-7 items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 text-ink-2 [&_svg]:size-3.5 [&_svg]:text-ink-3">
      {icon}
      {children}
    </span>
  );
}

function Section({ id, icon, title, line, children }: { id: string; icon: ReactNode; title: string; line?: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20">
      <SectionHead icon={icon} title={title} line={line} />
      {children}
    </section>
  );
}

function TrustCard({ edition: e }: { edition: Edition }) {
  const { live } = useEdition();
  return (
    <aside className="self-start rounded-2xl border border-line bg-surface p-4 shadow-card">
      <div className="inline-flex items-center gap-2 rounded-full bg-brand-wash px-3 py-1.5 text-sm font-semibold text-brand-ink">
        <CalendarDays className="size-4" />{live ? e.host : "Sample conference"}
      </div>
      {e.organizers.length > 0 && <p className="mt-3 text-sm">Organized by {e.organizers.map(o=>o.name).join(" · ")}</p>}
      <p className="mt-2 text-xs leading-relaxed text-ink-2">Check the dates, fees and organizer details before registering.</p>
      <a href="#trust" className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-brand-ink">
        View conference details <ArrowRight className="size-3" />
      </a>
    </aside>
  );
}

function Fees({ edition: e }: { edition: Edition }) {
  const [where, setWhere] = useState<"in" | "intl">("in");
  return (
    <div className="flex flex-col gap-3">
      <div role="radiogroup" aria-label="Where you are" className="inline-flex self-start rounded-lg bg-sunken p-0.5 text-xs font-medium">
        {(
          [
            ["in", "In India", <IndianRupee key="i" className="size-3.5" />],
            ["intl", "Outside India", <Globe2 key="g" className="size-3.5" />],
          ] as const
        ).map(([id, label, icon]) => (
          <button key={id} type="button" role="radio" aria-checked={where === id} onClick={() => setWhere(id)} className={cn("inline-flex h-8 items-center gap-1.5 rounded-md px-3", where === id ? "bg-surface text-ink shadow-card" : "text-ink-3")}>
            {icon}
            {label}
          </button>
        ))}
      </div>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {e.fees.map((f) => (
          <li key={f.id} className="rounded-xl border border-line bg-surface p-3.5">
            <p className="text-[13px] font-medium">{f.label}</p>
            <p className="num mt-1 text-xl font-semibold">{where === "in" ? inr(f.inr) : usd(f.usd)}</p>
            <p className="mt-1 text-xs text-ink-3">{f.who}</p>
          </li>
        ))}
      </ul>
      <p className="text-xs text-ink-3">{where === "in" ? "Before disclosed taxes or payment charges. Need a GST invoice? Add your GSTIN when you register." : "Charged in US dollars."}</p>
    </div>
  );
}

/** Answers come from how ScholarVault works and the edition's own settings, not from made-up policy. */
function faq(e: Edition): FaqItem[] {
  return [
    { question: "Do I need an account to submit?", answer: "No. Confirm your email with a 6-digit code and submit. You get a link to your paper's page, where you follow it through review, and you can add it to a ScholarVault account later if you want." },
    { question: "How do I check where my paper stands?", answer: "Open the link in your confirmation email, or find the paper by its reference (it starts with SV-). The page shows the stage, and once you confirm your email it shows the reviewers' notes and what to do next." },
    { question: "When do I pay?", answer: `Only after your paper is accepted. Listeners can register any time. Fees are in rupees in India and in dollars elsewhere${e.gstRate ? `, with ${Math.round(e.gstRate * 100)}% GST on rupee payments` : ""}.` },
    { question: "Can I pay from my institution's account?", answer: "Yes. Choose bank transfer and enter the transfer's UTR. Your seat is held while the payment is checked, usually within two working days. Ask for a GST invoice in the same step." },
    { question: "How do I prove my certificate is real?", answer: "Every certificate has a number and a QR code. Anyone can check it at the certificate check page, and a PDF can be checked against the one that was issued." },
    { question: `Is ${e.name} indexed or published?`, answer: "Ask the organizers: publication and indexing are their arrangement, and this page only states what they have confirmed." },
  ];
}
