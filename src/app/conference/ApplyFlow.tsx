/**
 * Offer to help run a conference (/c/:slug/apply/:role): speak, review, or
 * join the committee. Production has the same three at
 * /conferences/:slug/apply/:role; this one works without an account, asks
 * reviewers for expertise and a weekly window in their own time zone, and
 * tells applicants what happens next.
 *
 * Sample only: nothing is sent to the organizers from this preview.
 */
import { useState } from "react";
import { Link, useParams } from "@tanstack/react-router";
import { BadgeCheck, Lock } from "lucide-react";
import type { ComboboxOption } from "@/components/hairline/combobox";
import { StepsForm, type FormStep } from "@/components/hairline/steps-form";
import { TagInput, type TagInputTag } from "@/components/hairline/tag-input";
import { TimezonePicker } from "@/components/hairline/timezone-picker";
import { WeeklyHours, type WeeklySchedule } from "@/components/hairline/weekly-hours";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { EmailWithCode, InstitutionField } from "@/app/public/fields";
import { useEdition } from "./ConferencePage";
import { Choice, Field, FlowFrame, Summary } from "./SubmitFlow";
import { useViewer } from "./viewer";

export type ApplyRole = "speaker" | "reviewer" | "committee";
export const APPLY_ROLES: { id: ApplyRole; title: string; line: string }[] = [
  { id: "speaker", title: "Speak", line: "Propose a keynote, an invited talk, a panel or a workshop." },
  { id: "reviewer", title: "Review", line: "Read a few papers in your field, on your own schedule." },
  { id: "committee", title: "Join the committee", line: "Help with the programme, sessions and outreach." },
];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EXPERTISE = ["Information retrieval", "Databases", "Distributed systems", "Machine learning", "Natural language processing", "Data engineering", "Research software", "Digital libraries", "Indic languages", "Privacy"];
const EMPTY_WEEK: WeeklySchedule = { mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] };
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

export function ApplyFlow() {
  const e = useEdition();
  const v = useViewer();
  const { role: raw } = useParams({ strict: false }) as { role?: string };
  const role = APPLY_ROLES.find((r) => r.id === raw);

  // You
  const [email, setEmail] = useState("");
  const [emailOk, setEmailOk] = useState(false);
  const [name, setName] = useState("");
  const [institution, setInstitution] = useState<ComboboxOption | null>(null);
  const [profile, setProfile] = useState("");
  // Role
  const [expertise, setExpertise] = useState<TagInputTag[]>([]);
  const [tracks, setTracks] = useState<string[]>([]);
  const [load, setLoad] = useState("4");
  const [conflicts, setConflicts] = useState("");
  const [talk, setTalk] = useState("");
  const [format, setFormat] = useState("Invited talk");
  const [pitch, setPitch] = useState("");
  const [help, setHelp] = useState<string[]>([]);
  // When
  const [tz, setTz] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  const [week, setWeek] = useState<WeeklySchedule>({ ...EMPTY_WEEK, mon: [{ start: "18:00", end: "20:00" }], thu: [{ start: "18:00", end: "20:00" }] });

  if (!role)
    return (
      <FlowFrame edition={e} title="Help run it">
        <div className="flex flex-col gap-2">
          {APPLY_ROLES.map((r) => (
            <Link key={r.id} to="/c/$slug/apply/$role" params={{ slug: e.slug, role: r.id }} className="rounded-xl border border-line bg-surface px-4 py-3 hover:bg-sunken/60">
              <span className="block text-[14px] font-semibold text-ink">{r.title}</span>
              <span className="block text-xs text-ink-3">{r.line}</span>
            </Link>
          ))}
        </div>
      </FlowFrame>
    );

  const toggle = (list: string[], set: (v: string[]) => void, id: string) => set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const hours = Object.values(week).reduce((n, slots) => n + slots.reduce((m, s) => m + (toMin(s.end) - toMin(s.start)) / 60, 0), 0);

  const you: FormStep = {
    id: "you",
    label: "You",
    title: v.signedIn ? `Applying as ${v.first}` : "About you",
    description: v.signedIn ? "From your account." : "No account needed. The organizers reply to this email.",
    content: (
      <div className="flex flex-col gap-3">
        {v.signedIn ? (
          <>
            <Summary edition={e} rows={[["Name", v.name || "-"], ["Email", v.email || "-"]]} />
            <p className="-mt-1 flex items-center gap-1 text-[11px] text-ink-3">
              <Lock className="size-3" /> The organizers reply to your account email.
            </p>
          </>
        ) : (
          <>
            <Field label="Your email">
              <EmailWithCode email={email} onEmail={setEmail} verified={emailOk} onVerified={setEmailOk} />
            </Field>
            <Field label="Full name">
              <Input value={name} onChange={(x) => setName(x.target.value)} autoComplete="name" />
            </Field>
          </>
        )}
        <Field label="Institution">
          <InstitutionField value={institution} onChange={setInstitution} />
        </Field>
        <Field label="A page about your work" hint="ORCID, Google Scholar, a lab page. Optional, but it helps.">
          <Input value={profile} onChange={(x) => setProfile(x.target.value)} placeholder="https://orcid.org/…" inputMode="url" />
        </Field>
      </div>
    ),
    validate: () => {
      if (!v.signedIn) {
        if (!EMAIL.test(email)) return "Add your email, then confirm it with the code.";
        if (!emailOk) return "Confirm your email with the 6-digit code first.";
        if (name.trim().length < 2) return "Add your full name.";
      }
      if (!institution) return "Add your institution.";
      if (profile && !/^https?:\/\/\S+\.\S+/.test(profile)) return "That link doesn't look complete. Start it with https://";
    },
  };

  const expertiseField = (
    <Field label="Your fields" hint="At least three, so papers are matched to you.">
      <TagInput value={expertise} onValueChange={setExpertise} max={10} placeholder="Type a field and press Enter" suggestions={EXPERTISE.map((x) => ({ value: x }))} />
    </Field>
  );

  const work: FormStep =
    role.id === "speaker"
      ? {
          id: "talk",
          label: "Talk",
          title: "What you'd speak about",
          description: "A short pitch is enough. The programme chair follows up.",
          content: (
            <div className="flex flex-col gap-3">
              <Field label="Format">
                <Choice value={format} options={["Keynote", "Invited talk", "Panel", "Workshop"]} onChange={setFormat} />
              </Field>
              <Field label="Working title">
                <Input value={talk} onChange={(x) => setTalk(x.target.value)} />
              </Field>
              <Field label="The pitch" hint={`${words(pitch)} of 40 to 200 words. Who it's for and what they leave with.`}>
                <Textarea rows={5} value={pitch} onChange={(x) => setPitch(x.target.value)} />
              </Field>
              {expertiseField}
            </div>
          ),
          validate: () => {
            if (talk.trim().length < 6) return "Add a working title.";
            if (words(pitch) < 40) return "Say a little more in the pitch: at least 40 words.";
            if (words(pitch) > 200) return "Keep the pitch to 200 words.";
            if (expertise.length < 3) return "Add at least three fields.";
          },
        }
      : role.id === "reviewer"
        ? {
            id: "review",
            label: "Fields",
            title: "What you can review",
            description: "Papers are matched on these. You can decline any paper.",
            content: (
              <div className="flex flex-col gap-3">
                {expertiseField}
                <Field label="Tracks">
                  <Chips options={e.tracks.map((t) => [t.id, t.name])} value={tracks} onToggle={(id) => toggle(tracks, setTracks, id)} />
                </Field>
                <Field label="Papers per round" hint="Each takes about two hours.">
                  <Choice value={load} options={["2", "4", "6", "8"]} onChange={setLoad} />
                </Field>
                <Field label="Conflicts" hint="Institutions or people whose papers you shouldn't get. Optional.">
                  <Textarea rows={2} value={conflicts} onChange={(x) => setConflicts(x.target.value)} placeholder="e.g. My own institution; my PhD supervisor's group" />
                </Field>
              </div>
            ),
            validate: () => {
              if (expertise.length < 3) return "Add at least three fields.";
              if (!tracks.length) return "Choose at least one track.";
            },
          }
        : {
            id: "committee",
            label: "Help",
            title: "Where you'd help",
            description: "Pick what suits you. Committee work runs from the call to the conference days.",
            content: (
              <div className="flex flex-col gap-3">
                <Field label="I can help with">
                  <Chips options={[["programme", "Programme and sessions"], ["review", "Running the review"], ["outreach", "Outreach and calls"], ["day", "Conference-day hosting"], ["sponsor", "Sponsors and grants"]]} value={help} onToggle={(id) => toggle(help, setHelp, id)} />
                </Field>
                {expertiseField}
              </div>
            ),
            validate: () => {
              if (!help.length) return "Choose at least one thing you can help with.";
              if (expertise.length < 3) return "Add at least three fields.";
            },
          };

  const when: FormStep = {
    id: "when",
    label: "When",
    title: role.id === "speaker" ? "When you could speak" : "When you're free",
    description: "In your own time zone. Organizers see it in theirs.",
    content: (
      <div className="flex flex-col gap-3">
        <TimezonePicker label="Your time zone" value={tz} onChange={(iana) => setTz(iana)} showDiff allowDetect />
        <WeeklyHours title="Weekly window" value={week} onChange={setWeek} stepMinutes={30} timezone={tz} showPresets />
        <p className="text-[11px] text-ink-3">{hours > 0 ? `About ${Math.round(hours)} hours a week.` : "No hours chosen yet."}</p>
      </div>
    ),
    validate: () => (hours < 1 ? "Add at least an hour in the week." : undefined),
  };

  return (
    <FlowFrame edition={e} title={`${role.title} at ${e.name}`}>
      <StepsForm
        steps={[you, work, when]}
        submitLabels={{ idle: "Send to the organizers", pending: "Sending", success: "Sent" }}
        onSubmit={() => wait(800)}
        done={
          <div className="flex flex-col items-center gap-2 p-4 text-center">
            <span className="grid size-12 place-items-center rounded-2xl bg-ok-wash text-ok">
              <BadgeCheck className="size-5" />
            </span>
            <p className="text-[15px] font-semibold">Sent to the {e.name} organizers</p>
            <p className="max-w-sm text-xs leading-relaxed text-ink-2">They reply to {v.signedIn ? v.email : email || "your email"}, usually within a week. If they accept, an invitation arrives with a link that adds the role to your ScholarVault account. Sample: nothing was sent.</p>
            <Link to="/c/$slug" params={{ slug: e.slug }} className="mt-2 text-xs text-ink-3 hover:text-ink">
              Back to {e.name}
            </Link>
          </div>
        }
      />
    </FlowFrame>
  );
}

function Chips({ options, value, onToggle }: { options: string[][]; value: string[]; onToggle: (id: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map(([id, label]) => (
        <button key={id} type="button" aria-pressed={value.includes(id)} onClick={() => onToggle(id)} className={cn("rounded-full border px-3 py-1 text-xs", value.includes(id) ? "border-brand bg-brand-wash/60 text-ink" : "border-line text-ink-2 hover:bg-sunken")}>
          {label}
        </button>
      ))}
    </div>
  );
}

function toMin(t: string) {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}
