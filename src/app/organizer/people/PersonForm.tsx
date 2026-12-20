/**
 * Add or edit a speaker or a committee member: a Hairline StepsForm in a
 * dialog, with a live card of how the person will look on the conference site.
 *  1. Who: photo, ORCID iD (checked digit by digit, then "Fill from ORCID"),
 *     name, email, phone.
 *  2. Role: designation and institution; a speaker adds the talk topic and
 *     talk type, a committee member their expertise, years and country.
 *  3. Profile and site: biography or statement, LinkedIn, and the site status:
 *     Invited (on the site as a proposed session), Confirmed (on the site), or
 *     Hidden (kept off the site). These are production's three states.
 * Sample: the ORCID lookup fills sample details; nothing is fetched or saved.
 */
import { CountryNameField } from "@/app/public/fields";
import { useState } from "react";
import { BadgeCheck, Camera, Sparkles } from "lucide-react";
import { Input } from "@/components/hairline/input";
import { PillSelect } from "@/components/hairline/pill-select";
import { RadioGroup } from "@/components/hairline/radio-group";
import { StepperInput } from "@/components/hairline/stepper-input";
import { StepsForm } from "@/components/hairline/steps-form";
import { Textarea } from "@/components/hairline/textarea";
import { Button } from "@/components/ui/button";
import { Dialog, DialogDescription, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { SourceTile } from "@/widgets/sources";
import { readImage } from "../letter/model";
import { wait } from "../kit";

export type Status = "invited" | "confirmed" | "hidden";
export type Kind = "speaker" | "committee";
export type Person = {
  id: string;
  kind: Kind;
  name: string;
  email?: string;
  phone?: string;
  designation: string;
  institution: string;
  topic?: string;
  talkType?: string;
  expertise?: string;
  years?: number;
  country?: string;
  linkedin?: string;
  bio?: string;
  photo?: string;
  orcid?: string;
  status: Status;
  /** Real records: "site" rows are production's site lists (conf_speakers, conf_committee); "role" rows are conference roles. */
  source?: "site" | "role";
  roleCode?: string;
};

export const STATUS: Record<Status, { label: string; site: string; tone: string; description: string }> = {
  invited: { label: "Invited", site: "Proposed", tone: "bg-warn-wash text-warn", description: "On the site as a proposed session, awaiting their yes" },
  confirmed: { label: "Confirmed", site: "Confirmed", tone: "bg-ok-wash text-ok", description: "On the site as confirmed" },
  hidden: { label: "Hidden", site: "", tone: "bg-sunken text-ink-3", description: "Kept off the site" },
};

export const TALK_TYPES = ["Keynote address (45 min)", "Plenary session (45 min)", "Invited talk (30 min)", "Special address (30 min)", "Panel discussion", "Workshop facilitator"];

/** ORCID's own check: ISO 7064 11,2 over the first 15 digits. */
export function orcidValid(raw: string) {
  const id = normalizeOrcid(raw);
  if (!/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(id)) return false;
  const digits = id.replace(/-/g, "");
  let total = 0;
  for (const ch of digits.slice(0, 15)) total = (total + Number(ch)) * 2;
  const check = (12 - (total % 11)) % 11;
  return digits[15] === (check === 10 ? "X" : String(check));
}
export const normalizeOrcid = (raw: string) => raw.trim().replace(/^https?:\/\/(www\.)?orcid\.org\//i, "").toUpperCase();

const blank = (kind: Kind): Person => ({ id: "", kind, name: "", designation: "", institution: "", status: "invited", talkType: kind === "speaker" ? TALK_TYPES[0] : undefined });

export function PersonDialog({ open, onOpenChange, kind, editing, onSave, real }: { open: boolean; onOpenChange: (o: boolean) => void; kind: Kind; editing: Person | null; onSave: (p: Person) => void | Promise<void>; real?: boolean }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-3xl" bottomStickOnMobile>
        {open && <Body key={editing?.id ?? `new-${kind}`} kind={kind} editing={editing} real={real} onDone={async (p) => (await onSave(p), onOpenChange(false))} />}
      </DialogPopup>
    </Dialog>
  );
}

/** The public ORCID record (pub.orcid.org, no sign-in): name, biography, current employer and role. */
async function readOrcid(id: string): Promise<Partial<Person>> {
  const get = async (path: string) => {
    const r = await fetch(`https://pub.orcid.org/v3.0/${id}/${path}`, { headers: { Accept: "application/json" } });
    if (!r.ok) throw new Error(r.status === 404 ? "No public ORCID record with that iD." : "ORCID didn't answer. Try again.");
    return r.json();
  };
  const [person, jobs] = await Promise.all([get("person"), get("employments").catch(() => null)]);
  const given = person?.name?.["given-names"]?.value ?? "";
  const family = person?.name?.["family-name"]?.value ?? "";
  const job = jobs?.["affiliation-group"]?.[0]?.summaries?.[0]?.["employment-summary"];
  return { name: `${given} ${family}`.trim() || undefined, bio: person?.biography?.content || undefined, institution: job?.organization?.name || undefined, designation: job?.["role-title"] || undefined };
}

function Body({ kind, editing, onDone, real }: { kind: Kind; editing: Person | null; onDone: (p: Person) => void | Promise<void>; real?: boolean }) {
  const [p, setP] = useState<Person>(editing ?? blank(kind));
  const set = (patch: Partial<Person>) => setP((x) => ({ ...x, ...patch }));
  const [orcidState, setOrcidState] = useState<"idle" | "fetching" | "filled">("idle");
  const what = kind === "speaker" ? "speaker" : "committee member";
  const orcidBad = !!p.orcid && !orcidValid(p.orcid);

  const [orcidNote, setOrcidNote] = useState("");
  const fillFromOrcid = async () => {
    setOrcidState("fetching");
    if (real) {
      try {
        const got = await readOrcid(normalizeOrcid(p.orcid ?? ""));
        set({ orcid: normalizeOrcid(p.orcid ?? ""), name: p.name || got.name || "", designation: p.designation || got.designation || "", institution: p.institution || got.institution || "", bio: p.bio || got.bio });
        setOrcidNote(got.bio || got.institution ? "Filled from their public ORCID record. Check it before saving." : "Their ORCID record is public but has little in it; fill the rest by hand.");
        setOrcidState("filled");
      } catch (e) {
        setOrcidNote(e instanceof Error ? e.message : "ORCID didn't answer.");
        setOrcidState("idle");
      }
      return;
    }
    await wait(900);
    set({
      orcid: normalizeOrcid(p.orcid ?? ""),
      name: p.name || "Dr. A. Example",
      designation: p.designation || "Professor",
      institution: p.institution || "Sample University",
      bio: p.bio || "Works on trustworthy machine learning and research data infrastructure. (Sample text: in the live app this comes from the public ORCID record.)",
    });
    setOrcidState("filled");
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>{editing ? `Edit ${editing.name}` : `Add a ${what}`}</DialogTitle>
        <DialogDescription>Shown on the conference site by the status you pick.{real ? " Saving updates the lists your site reads." : " Sample: nothing is published."}</DialogDescription>
      </DialogHeader>
      <DialogPanel className="grid gap-5 md:grid-cols-[minmax(0,1fr)_220px]">
        <StepsForm
          className="min-w-0"
          submitLabels={{ idle: editing ? "Save changes" : `Add ${what}`, pending: "Saving", success: "Saved" }}
          onSubmit={async () => {
            if (!real) await wait(600);
            await onDone({ ...p, id: p.id || (real ? "" : `${kind}-${Date.now()}`), name: p.name.trim() });
          }}
          steps={[
            {
              id: "who",
              label: "Who",
              title: "Who they are",
              description: "Start with their ORCID iD to fill the rest.",
              validate: () => (!p.name.trim() ? "Add their name." : orcidBad ? "That ORCID iD doesn't check out. Look at the last character." : p.email && !/.+@.+\..+/.test(p.email) ? "That email doesn't look right." : null),
              content: (
                <div className="flex flex-col gap-3">
                  <div className="flex items-center gap-3">
                    <PhotoPick value={p.photo} name={p.name} onChange={(photo) => set({ photo })} />
                    <p className="text-xs text-ink-3">JPG, PNG or WebP. A square photo looks best on the site.</p>
                  </div>
                  <div className="rounded-xl border border-line bg-paper p-3">
                    <div className="flex items-end gap-2">
                      <Input
                        className="flex-1"
                        label={
                          <span className="inline-flex items-center gap-1.5">
                            <SourceTile id="orcid" size="sm" className="size-4" /> ORCID iD
                          </span>
                        }
                        placeholder="0000-0002-1825-0097"
                        value={p.orcid ?? ""}
                        onValueChange={(orcid) => (set({ orcid }), setOrcidState("idle"))}
                        error={orcidBad ? "Check digit doesn't match" : undefined}
                        trailing={p.orcid && !orcidBad ? <BadgeCheck className="size-4 text-ok" /> : undefined}
                      />
                      <Button type="button" size="sm" variant="outline" disabled={!p.orcid || orcidBad || orcidState === "fetching"} onClick={() => void fillFromOrcid()}>
                        <Sparkles /> {orcidState === "fetching" ? "Reading" : orcidState === "filled" ? "Filled" : "Fill from ORCID"}
                      </Button>
                    </div>
                    <p className="mt-1.5 text-[11px] text-ink-3">{orcidNote || (orcidState === "filled" ? "Name, role, institution and biography filled. Sample details." : "Fills name, institution and biography from their public record.")}</p>
                  </div>
                  <Input label="Full name" value={p.name} onValueChange={(name) => set({ name })} placeholder="Dr. A. Example" />
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Input label="Email" hint="Not shown on the site" value={p.email ?? ""} onValueChange={(email) => set({ email })} placeholder="name@university.edu" />
                    <Input label="Phone" hint="Optional, not shown" value={p.phone ?? ""} onValueChange={(phone) => set({ phone })} />
                  </div>
                </div>
              ),
            },
            {
              id: "role",
              label: "Role",
              title: kind === "speaker" ? "Their talk" : "Their role",
              validate: () => (!p.designation.trim() || !p.institution.trim() ? "Add their designation and institution." : kind === "speaker" && !p.topic?.trim() ? "Add the talk topic." : null),
              content: (
                <div className="flex flex-col gap-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Input label="Designation" value={p.designation} onValueChange={(designation) => set({ designation })} placeholder={kind === "speaker" ? "Professor and Dean" : "Track chair · Networks"} />
                    <Input label="Institution" value={p.institution} onValueChange={(institution) => set({ institution })} placeholder="Sample University" />
                  </div>
                  {kind === "speaker" ? (
                    <>
                      <Input label="Talk topic" value={p.topic ?? ""} onValueChange={(topic) => set({ topic })} placeholder="Trustworthy AI in public health" />
                      <div className="flex flex-col gap-1.5">
                        <span className="text-[13px] font-medium text-ink">Talk type</span>
                        <PillSelect label="Talk type" value={p.talkType} onValueChange={(talkType) => set({ talkType })} options={TALK_TYPES.map((t) => ({ value: t, label: t }))} block />
                      </div>
                    </>
                  ) : (
                    <>
                      <Input label="Expertise" value={p.expertise ?? ""} onValueChange={(expertise) => set({ expertise })} placeholder="Network security, applied cryptography" />
                      <div className="grid items-end gap-3 sm:grid-cols-2">
                        <div className="grid gap-1.5">
                          <span aria-hidden className="px-3 text-[13px] font-medium text-ink">Years of experience</span>
                          <StepperInput label="Years of experience" value={p.years ?? 10} onValueChange={(years) => set({ years })} min={0} max={60} variant="field" />
                        </div>
                        <CountryNameField value={p.country ?? ""} onChange={(country) => set({ country })} />
                      </div>
                    </>
                  )}
                </div>
              ),
            },
            {
              id: "site",
              label: "Site",
              title: "Profile and site status",
              content: (
                <div className="flex flex-col gap-3">
                  <Textarea label={kind === "speaker" ? "Biography or talk abstract" : "Statement"} minRows={3} maxRows={7} value={p.bio ?? ""} onValueChange={(bio) => set({ bio })} />
                  <Input label="LinkedIn" hint="Optional" value={p.linkedin ?? ""} onValueChange={(linkedin) => set({ linkedin })} placeholder="https://www.linkedin.com/in/…" />
                  <RadioGroup
                    label="On the site"
                    variant="cards"
                    value={p.status}
                    onValueChange={(v) => set({ status: v as Status })}
                    options={(["invited", "confirmed", "hidden"] as Status[]).map((s) => ({ value: s, label: STATUS[s].label, description: STATUS[s].description }))}
                  />
                </div>
              ),
            },
          ]}
        />
        <div className="hidden md:block">
          <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-ink-3">On the site</p>
          <SiteCard p={p} />
        </div>
      </DialogPanel>
    </>
  );
}

const initials = (n: string) =>
  n
    .replace(/^(Dr\.|Assoc\. Prof\.|Prof\.)\s*/, "")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .slice(-2)
    .join("") || "?";
const tone = (id: string) => (([...id].reduce((a, ch) => a + ch.charCodeAt(0), 0) % 5) + 1) as 1 | 2 | 3 | 4 | 5;

export function Avatar({ p, size = "md" }: { p: Pick<Person, "id" | "name" | "photo">; size?: "sm" | "md" | "lg" }) {
  const box = size === "sm" ? "size-8 text-[11px]" : size === "lg" ? "size-16 text-base" : "size-10 text-xs";
  if (p.photo) return <img src={p.photo} alt="" className={cn("shrink-0 rounded-full object-cover", box)} />;
  return (
    <span className={cn("grid shrink-0 place-items-center rounded-full font-semibold text-white", box)} style={{ background: `var(--chart-${tone(p.id || p.name)})` }}>
      {initials(p.name)}
    </span>
  );
}

/** How the person reads on the conference site, for the current status. */
export function SiteCard({ p }: { p: Person }) {
  if (p.status === "hidden")
    return <div className="grid h-40 place-items-center rounded-xl border border-dashed border-line-strong p-3 text-center text-xs text-ink-3">Hidden: not on the site.</div>;
  return (
    <div className="flex flex-col items-center gap-1.5 rounded-xl border border-line bg-paper p-3 text-center">
      <Avatar p={p} size="lg" />
      <p className="text-[13px] font-semibold text-ink">{p.name || "Their name"}</p>
      <p className="text-[11px] text-ink-3">{[p.designation, p.institution].filter(Boolean).join(", ") || "Designation, institution"}</p>
      {p.kind === "speaker" ? (
        <>
          <p className="text-[11px] text-ink-2">{p.topic || "Talk topic"}</p>
          <span className={cn("rounded-full px-2 py-px text-[10px] font-medium", STATUS[p.status].tone)}>{p.status === "invited" ? "Proposed session" : p.talkType}</span>
        </>
      ) : (
        p.expertise && <p className="line-clamp-2 text-[11px] text-ink-2">{p.expertise}</p>
      )}
      {p.orcid && orcidValid(p.orcid) && (
        <span className="inline-flex items-center gap-1 text-[10px] text-ink-3">
          <SourceTile id="orcid" size="sm" className="size-3.5" /> {normalizeOrcid(p.orcid)}
        </span>
      )}
    </div>
  );
}

function PhotoPick({ value, name, onChange }: { value?: string; name: string; onChange: (v?: string) => void }) {
  return (
    <label className="group relative grid size-16 shrink-0 cursor-pointer place-items-center overflow-hidden rounded-full border border-dashed border-line-strong bg-paper text-ink-3 hover:bg-sunken">
      {value ? <img src={value} alt={`Photo of ${name || "the person"}`} className="size-full object-cover" /> : <Camera className="size-5" />}
      <input
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) onChange(await readImage(f));
        }}
      />
      {value && (
        <button type="button" aria-label="Remove photo" onClick={(e) => (e.preventDefault(), onChange(undefined))} className="absolute inset-x-0 bottom-0 bg-ink/70 py-0.5 text-[9px] text-white opacity-0 group-hover:opacity-100">
          Remove
        </button>
      )}
    </label>
  );
}
