/**
 * Profile (/<space>/profile): you, and only you. App preferences live in Settings.
 * The profile card (ProfileCard.tsx) sits on top; Profile strength says what's missing.
 * One profile, used everywhere. Every field
 * says who sees it, and the right column shows the three places it lands
 * as you type: the name line on a certificate, the author line an
 * organizer sees, and your Showcase header.
 *
 *   save      edits stay a draft until you save; a bar says so
 *   name      changing the name on certificates applies to new ones;
 *             issued ones need a correction from their organizer, so the
 *             page says that and links to Certificates
 *   ORCID     checked with ORCID's own checksum before it's saved
 *   feeds     Academic CV (positions, degrees), Showcase (title,
 *             affiliation), submission forms (name, affiliation, country)
 *
 * Data: profile.ts (sample, this device). With real data on:
 * user_profiles, as production's /api/profile reads it.
 */
import { CountryNameField } from "@/app/public/fields";
import { PublicPageCard } from "./PublicPageCard";
import { publicProfile, useProfileSettings, type Seen, type VisField } from "./settings";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "@/components/ui/menu";
import { CLERK_ON, usePhoto } from "@/app/clerk";
import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, Check, ChevronDown, Loader2, Eye, Lock, Plus, Settings2, ShieldCheck, Trash2, UsersRound } from "lucide-react";
import { AvatarCropper } from "@/components/hairline/avatar-cropper";
import { OnboardingChecklist } from "@/components/hairline/onboarding-checklist";
import { EmptyState } from "@/components/hairline/empty-state";
import { TagInput } from "@/components/hairline/tag-input";
import { toast } from "@/components/hairline/toast-stack";
import { InfoTip } from "@/components/hint";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useDemo } from "@/app/demo";
import { useViewer } from "@/app/conference/viewer";
import { systemNote } from "@/app/flow/store";
import { openWelcome, profileTasks, useOnboarding } from "@/app/onboarding/onboarding";
import { useTokenGetter } from "@/app/api";
import { blobToDataUrl, isSampleProfile, orcidOk, saveProfile, useProfile, years, type Entry, type Profile } from "./profile";
import { ProfileCard } from "./ProfileCard";

const SEEN: Record<Seen, { label: string; icon: typeof Eye; tone: string }> = {
  everyone: { label: "Everyone", icon: Eye, tone: "bg-ok-wash text-ok" },
  organizers: { label: "Organizers you submit to", icon: UsersRound, tone: "bg-info-wash text-info" },
  you: { label: "Only you", icon: Lock, tone: "bg-sunken text-ink-3" },
};

export function ProfilePage() {
  const [demo] = useDemo();
  const v = useViewer();
  const saved = useProfile();
  const [p, setP] = useState<Profile>(saved);
  // Autosave (17 Dec 2026, replacing the floating Save bar): what we sent last, so the saved copy coming back doesn't
  // overwrite letters typed while it was on its way. A change from elsewhere (another tab, the welcome) still shows.
  const sent = useRef<string | null>(null);
  useEffect(() => {
    if (sent.current !== JSON.stringify(saved)) setP(saved);
  }, [saved]);
  const dirty = JSON.stringify(p) !== JSON.stringify(saved);
  // The name as it was when the page opened: the "new certificates" warning and the inbox note compare with it.
  const [startName, setStartName] = useState(saved.printName);
  // Until we save anything ourselves, follow the account's copy (it arrives after a sample stand-in on first load).
  useEffect(() => {
    if (sent.current === null) setStartName(saved.printName);
  }, [saved.printName]);
  const nameChanged = p.printName.trim() !== startName;
  const orcidBad = p.orcid.trim() !== "" && !orcidOk(p.orcid.trim());
  const nameShort = p.printName.trim().length < 2;
  const set = <K extends keyof Profile>(k: K, val: Profile[K]) => setP({ ...p, [k]: val });
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error" | "invalid">("idle");
  const flush = useRef<() => Promise<void>>(async () => {});
  flush.current = async () => {
    if (!dirty) return;
    if (orcidBad || nameShort) return setStatus("invalid");
    const clean = { ...p, printName: p.printName.trim() };
    sent.current = JSON.stringify(clean);
    setStatus("saving");
    try {
      await Promise.resolve(saveProfile(clean));
      setStatus("saved");
    } catch {
      setStatus("error");
    }
  };
  // About a second after typing stops.
  useEffect(() => {
    if (!dirty) return;
    if (orcidBad || nameShort) return setStatus("invalid");
    const t = window.setTimeout(() => void flush.current(), 900);
    return () => window.clearTimeout(t);
  }, [p, dirty, orcidBad, nameShort]);
  // Leaving the page with a change still waiting: save it then.
  useEffect(() => () => void flush.current(), []);
  /** Leaving the name field: save now, and if the certificate name changed, one note in the Inbox. */
  const nameDone = async () => {
    await flush.current();
    const now = p.printName.trim();
    if (now.length >= 2 && now !== startName) {
      systemNote("platform", "Certificate name changed", `New certificates will say “${now}”. Ones already issued keep “${startName}” until their organizer corrects them.`, "/research/profile");
      setStartName(now);
    }
  };
  const accountPhoto = usePhoto();
  const photo = accountPhoto.url;
  const ob = useOnboarding();
  const form = useRef<HTMLDivElement>(null);
  /** Scrolls to a field and puts the cursor in it. */
  const goTo = (id: string) => {
    const el = document.getElementById(id);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    window.setTimeout(() => (el?.matches("input,textarea,button") ? el : el?.querySelector<HTMLElement>("input,button"))?.focus({ preventScroll: true }), 350);
  };

  // A link from the "Finish your profile" nudge lands on the field it names (#profile-orcid).
  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (!id.startsWith("profile-")) return;
    const t = window.setTimeout(() => goTo(id), 250);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Demo data off is a new account: its own profile once the welcome saved one, else a way to start.
  const own = !isSampleProfile(saved);
  if (!demo && !own)
    return (
      <div className="rounded-2xl border border-line bg-surface py-6 shadow-card">
        <EmptyState
          scene="inbox"
          title="Your profile"
          description={ob.welcome === "skipped" ? "You skipped this at the start. It takes about a minute: your name as it prints, where you work and what you research." : "Your name as it prints on certificates, your affiliation, ORCID iD, positions and degrees. Your CV, Showcase and submission forms all read from here."}
          action={{ label: "Set up your profile", onAction: openWelcome }}
        />
      </div>
    );


  return (
    <div className="flex min-w-0 flex-col gap-4 pb-20">
      <SaveStatus status={status} orcidBad={orcidBad} nameShort={nameShort} />
      <ProfileCard p={saved} sample={demo} onEdit={() => goTo("profile-name")} />
      {/* Your public page at your own address (17 Dec 2026); not in the sample. */}
      {!demo && <PublicPageCard />}

      <div ref={form} className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-4">
          <Card title="You" tip="The name on your certificates is the one thing people check most. Spell it exactly as you want it printed.">
            <div id="profile-photo">
              <AvatarCropper
                name={p.printName || "You"}
                value={photo}
                size={56}
                outputSize={256}
                outputType="image/jpeg"
                hint={demo ? "JPG, PNG or WebP. Kept on this device for the sample." : CLERK_ON ? "JPG, PNG or WebP. Saved to your account, so it shows on every device." : "JPG, PNG or WebP. Kept on this device (sign-in is off here)."}
                onSave={async (blob) => {
                  const url = await blobToDataUrl(blob);
                  await accountPhoto.save(blob, url);
                  return url;
                }}
                onRemove={() => void accountPhoto.save(null, null)}
              />
            </div>
            <Field label="Name on your certificates" seen="everyone">
              <input id="profile-name" value={p.printName} onChange={(e) => set("printName", e.target.value)} onBlur={() => void nameDone()} className={INPUT} />
              <AnimatePresence initial={false}>
                {nameChanged && (
                  <motion.p initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                    <span className="mt-2 flex items-start gap-1.5 rounded-lg bg-warn-wash px-2.5 py-2 text-[11.5px] text-warn">
                      <AlertTriangle className="mt-px size-3.5 shrink-0" />
                      <span>
                        New certificates will use this. Ones already issued keep “{startName}”;{" "}
                        <Link to="/$space/$page" params={{ space: "research", page: "certificates" }} className="font-medium underline underline-offset-2">
                          ask for a corrected one
                        </Link>{" "}
                        from its organizer.
                      </span>
                    </span>
                  </motion.p>
                )}
              </AnimatePresence>
            </Field>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Title" seen="everyone" field="title">
                <input id="profile-title" value={p.title} onChange={(e) => set("title", e.target.value)} className={INPUT} />
              </Field>
              <Field label="Department" seen="everyone" field="department">
                <input value={p.department} onChange={(e) => set("department", e.target.value)} className={INPUT} />
              </Field>
              <Field label="Institution" seen="everyone" field="institution">
                <input value={p.institution} onChange={(e) => set("institution", e.target.value)} className={INPUT} />
              </Field>
              <Field label="Country" seen="organizers" field="country">
                <CountryNameField value={p.country} onChange={(name) => set("country", name)} />
              </Field>
            </div>
          </Card>

          <Card title="Your research identity" tip="Your ORCID iD is how OpenAlex and Crossref know which works are yours. Research areas help Conference check suggest calls, and organizers find reviewers.">
            <Field label="ORCID iD" seen="everyone" field="orcid">
              <input id="profile-orcid" value={p.orcid} onChange={(e) => set("orcid", e.target.value)} placeholder="0000-0000-0000-0000" className={cn(INPUT, "font-mono", orcidBad && "border-bad")} aria-invalid={orcidBad} />
              {orcidBad ? <p className="mt-1 text-[11.5px] text-bad">That isn't a valid ORCID iD: its last digit doesn't match. Check it on your ORCID record.</p> : <p className="mt-1 text-[11.5px] text-ink-3">{demo ? "Sample iD. " : ""}Connect ORCID in Connectors to prove it's yours.</p>}
            </Field>
            <Field id="profile-areas" label="Research areas" seen="everyone" field="areas">
              <TagInput value={p.areas.map((a) => ({ id: a, value: a }))} onValueChange={(t) => set("areas", t.map((x) => x.label ?? x.value))} max={8} label="Add a research area" />
            </Field>
          </Card>

          <Entries id="profile-positions" title="Positions" items={p.positions} onChange={(x) => set("positions", x)} add={{ role: "", place: p.institution, from: "" }} roleLabel="Role" />
          <Entries id="profile-degrees" title="Degrees" items={p.education} onChange={(x) => set("education", x)} add={{ role: "", place: "", from: "" }} roleLabel="Degree" single />

          <Card title="Contact">
            <div className="flex items-center gap-2 rounded-lg bg-sunken/70 px-3 py-2 text-[12px] text-ink-2">
              <span className="min-w-0 flex-1 truncate">
                Account email: <span className="text-ink">{v.email || "not signed in"}</span>
              </span>
              <Link to="/$space/$page" params={{ space: "research", page: "settings" }} hash="account" className="inline-flex shrink-0 items-center gap-1 font-medium text-ink underline-offset-2 hover:underline">
                <Settings2 className="size-3.5" /> Account settings
              </Link>
            </div>
            <Field label="Mobile (optional)" seen="you">
              <input value={p.phone} onChange={(e) => set("phone", e.target.value)} inputMode="tel" placeholder="+91 …" className={INPUT} />
            </Field>
            {!demo && <WhatsAppSwitch />}
          </Card>
        </div>

        <div className="flex min-w-0 flex-col gap-4 xl:sticky xl:top-4 xl:self-start">
          <Strength p={saved} photo={photo} goTo={goTo} />
          <Landing p={p} email={v.email} />
        </div>
      </div>

    </div>
  );
}

const INPUT = "h-9 w-full rounded-lg border border-line bg-surface px-2.5 text-[13px] text-ink placeholder:text-ink-3";

function Card({ title, tip, children }: { title: string; tip?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-4 shadow-card">
      <div className="flex items-center gap-1.5">
        <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
        {tip && <InfoTip>{tip}</InfoTip>}
      </div>
      <div className="mt-3 flex flex-col gap-3">{children}</div>
    </section>
  );
}

/**
 * A profile field with who sees it. With `field`, the chip is a menu (17 Dec 2026): Everyone, the organizers you
 * submit to, or only you, saved to the account (settings.ts) and honoured by your Showcase and CV. Without it the chip
 * only says (the name on certificates is what certificates print; a mobile number is always yours alone).
 */
function Field({ id, label, seen, field, children }: { id?: string; label: string; seen: Seen; field?: VisField; children: React.ReactNode }) {
  const ps = useProfileSettings();
  const now = field ? ps.seen(field) : seen;
  const S = SEEN[now];
  const chip = (
    <>
      <S.icon className="size-3" /> {S.label}
    </>
  );
  return (
    <div id={id} className="min-w-0">
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="text-[11.5px] font-medium text-ink-2">{label}</span>
        {field ? (
          <Menu>
            <MenuTrigger aria-label={`Who sees ${label}: ${S.label}. Change`} className={cn("inline-flex shrink-0 cursor-pointer items-center gap-1 rounded px-1.5 py-px text-[10px] font-medium outline-none transition-opacity hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring/50 pointer-coarse:py-1", S.tone)}>
              {chip}
              <ChevronDown className="size-3 opacity-70" />
            </MenuTrigger>
            <MenuPopup align="end" className="w-60">
              {(Object.keys(SEEN) as Seen[]).map((k) => {
                const O = SEEN[k];
                return (
                  <MenuItem
                    key={k}
                    onClick={() =>
                      void ps.save({ visibility: { [field]: k } }).then(
                        () => toast.success(`${label}: ${O.label.toLowerCase()}`),
                        () => toast.error("Not saved", { description: "Check your connection and try again." }),
                      )
                    }
                    className="gap-2 !text-[13px]"
                  >
                    <O.icon className="size-3.5" /> {O.label}
                    {k === now && <Check className="ml-auto size-3.5" />}
                  </MenuItem>
                );
              })}
            </MenuPopup>
          </Menu>
        ) : (
          <span className={cn("inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-px text-[10px] font-medium", S.tone)}>{chip}</span>
        )}
      </div>
      {children}
    </div>
  );
}

function Entries({ id, title, items, onChange, add, roleLabel, single }: { id?: string; title: string; items: Entry[]; onChange: (x: Entry[]) => void; add: Omit<Entry, "id">; roleLabel: string; single?: boolean }) {
  const up = (id: string, patch: Partial<Entry>) => onChange(items.map((e) => (e.id === id ? { ...e, ...patch } : e)));
  return (
    <section id={id} className="rounded-2xl border border-line bg-surface shadow-card">
      <div className="flex items-center justify-between gap-2 border-b border-line p-4">
        <div className="flex items-center gap-1.5">
          <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
          <span className={cn("inline-flex items-center gap-1 rounded px-1.5 py-px text-[10px] font-medium", SEEN.everyone.tone)}>
            <Eye className="size-3" /> On your CV
          </span>
        </div>
        <Button size="xs" variant="ghost" onClick={() => onChange([...items, { ...add, id: `${title[0]}${Date.now()}` }])}>
          <Plus /> Add
        </Button>
      </div>
      <ul className="divide-y divide-line">
        {items.map((e) => (
          <li key={e.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 p-4 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto_auto]">
            <input value={e.role} onChange={(x) => up(e.id, { role: x.target.value })} placeholder={roleLabel} aria-label={roleLabel} className={cn(INPUT, "col-span-2 sm:col-span-1")} />
            <input value={e.place} onChange={(x) => up(e.id, { place: x.target.value })} placeholder="Where" aria-label="Where" className={cn(INPUT, "col-span-2 sm:col-span-1")} />
            <div className="flex items-center gap-1">
              <input value={e.from} onChange={(x) => up(e.id, { from: x.target.value.replace(/\D/g, "").slice(0, 4) })} placeholder={single ? "Year" : "From"} aria-label={single ? "Year" : "From"} inputMode="numeric" className={cn(INPUT, "num w-16 px-2")} />
              {!single && (
                <>
                  <span className="text-ink-3">–</span>
                  <input value={e.to ?? ""} onChange={(x) => up(e.id, { to: x.target.value.replace(/\D/g, "").slice(0, 4) || undefined })} placeholder="Now" aria-label="To" inputMode="numeric" className={cn(INPUT, "num w-16 px-2")} />
                </>
              )}
            </div>
            <button type="button" onClick={() => onChange(items.filter((x) => x.id !== e.id))} aria-label={`Remove ${e.role || "this line"}`} className="tap relative grid size-9 place-items-center rounded-lg text-ink-3 hover:bg-sunken hover:text-ink">
              <Trash2 className="size-4" />
            </button>
          </li>
        ))}
        {items.length === 0 && <li className="p-4 text-[12.5px] text-ink-3">None yet.</li>}
      </ul>
    </section>
  );
}

/* ── Profile strength ─────────────────────────────────────── */

/** What's still missing, as production's Profile strength has it; each row takes you to the field. Reads the saved profile. */
function Strength({ p, photo, goTo }: { p: Profile; photo: string | null; goTo: (id: string) => void }) {
  const tasks = profileTasks(p, photo).map((t) => ({ id: t.id, title: t.title, description: t.description, done: t.done, action: { label: t.action, onClick: () => goTo(t.field) } }));
  return <OnboardingChecklist tasks={tasks} title="Profile strength" doneTitle="Your profile is complete" doneDescription="Everything organizers and readers look for is here." />;
}

/* ── Where it lands ───────────────────────────────────────── */

function Landing({ p, email }: { p: Profile; email: string }) {
  const name = p.printName.trim() || "Your name";
  // The Showcase and CV show only what's set to Everyone (profile settings).
  const vis = useProfileSettings();
  const pub = publicProfile(p, vis.seen);
  return (
    <aside className="flex min-w-0 flex-col gap-3">
      <p className="text-[11px] font-medium uppercase tracking-wide text-ink-3">Where it lands, as you type</p>

      <figure className="rounded-2xl border border-[#e6e1d6] bg-white p-4 text-center text-[#1f1d19] shadow-card">
        <p className="text-[9.5px] font-semibold uppercase tracking-[0.2em] text-[#8a6418]">Certificate of presentation</p>
        <p className="mt-2 text-[10.5px] text-[#6b665c]">This is to certify that</p>
        <motion.p key={name} initial={{ opacity: 0.4 }} animate={{ opacity: 1 }} className="mt-1 text-[18px] font-semibold tracking-tight">
          {name}
        </motion.p>
        <p className="mt-0.5 text-[10.5px] text-[#6b665c]">{p.institution || "Your institution"}</p>
        <figcaption className="mt-3 border-t border-[#eee9df] pt-2 text-[10px] text-[#8b8577]">On new certificates</figcaption>
      </figure>

      <figure className="rounded-2xl border border-line bg-surface p-4 shadow-card">
        <p className="text-[10.5px] font-medium uppercase tracking-wide text-ink-3">An organizer's paper view</p>
        <div className="mt-2 flex items-start gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-sunken text-[11px] font-semibold text-ink-2">{name.split(" ").map((s) => s[0]).join("").slice(0, 2)}</span>
          <div className="min-w-0 text-[12px]">
            <p className="font-medium text-ink">
              {name} <span className="font-normal text-ink-3">· presenting</span>
            </p>
            <p className="text-ink-2">{[p.institution, p.country].filter(Boolean).join(", ") || "Institution, country"}</p>
            <p className="truncate text-ink-3">{email || "your account email"}</p>
          </div>
        </div>
        <figcaption className="mt-2 text-[10.5px] text-ink-3">Only on papers you send them</figcaption>
      </figure>

      <figure className="rounded-2xl border border-line bg-surface p-4 shadow-card">
        <p className="text-[10.5px] font-medium uppercase tracking-wide text-ink-3">Your Showcase and CV</p>
        <p className="mt-2 text-[14px] font-semibold text-ink">{name}</p>
        <p className="text-[12px] text-ink-2">{[pub.title, [pub.department, pub.institution].filter(Boolean).join(", ")].filter(Boolean).join(", ")}</p>
        {pub.orcid && orcidOk(pub.orcid) && (
          <p className="mt-1 inline-flex items-center gap-1 font-mono text-[11px] text-ink-3">
            <ShieldCheck className="size-3" /> ORCID {pub.orcid}
          </p>
        )}
        {pub.areas.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {pub.areas.map((a) => (
              <span key={a} className="rounded-full bg-sunken px-2 py-0.5 text-[10.5px] text-ink-2">
                {a}
              </span>
            ))}
          </div>
        )}
        <ul className="mt-3 flex flex-col gap-1 border-t border-line pt-2 text-[11.5px]">
          {[...p.positions, ...p.education].filter((e) => e.role).slice(0, 4).map((e) => (
            <li key={e.id} className="flex justify-between gap-2">
              <span className="min-w-0 truncate text-ink">{e.role}</span>
              <span className="num shrink-0 text-ink-3">{years(e)}</span>
            </li>
          ))}
        </ul>
      </figure>
    </aside>
  );
}

/** Important conference updates on WhatsApp (decisions with the acceptance letter, revisions, registration). */
function WhatsAppSwitch() {
  const token = useTokenGetter();
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    void (async () => {
      const t = await token();
      const r = await fetch("/api/me/profile", { headers: t ? { Authorization: `Bearer ${t}` } : {} });
      const j = (await r.json().catch(() => ({}))) as { whatsapp?: boolean };
      setOn(j.whatsapp !== false);
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const flip = async (next: boolean) => {
    setOn(next);
    const t = await token();
    const r = await fetch("/api/me/profile", { method: "PUT", headers: { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) }, body: JSON.stringify({ whatsapp: next }) });
    if (!r.ok) {
      setOn(!next);
      toast.error("That wasn't saved");
    } else toast.success(next ? "WhatsApp updates on" : "WhatsApp updates off");
  };
  if (on === null) return null;
  return (
    <label className="flex items-center justify-between gap-3 rounded-lg bg-sunken/70 px-3 py-2 text-[12px] text-ink-2">
      <span>Send important updates to this number on WhatsApp: decisions with the acceptance letter, revision requests, registration.</span>
      <input type="checkbox" checked={on} onChange={(e) => void flip(e.target.checked)} />
    </label>
  );
}

/**
 * The autosave's note (17 Dec 2026): pinned under the header, small, only while there is something to say. "Saved"
 * fades after a moment; a field that can't be saved says which.
 */
function SaveStatus({ status, orcidBad, nameShort }: { status: "idle" | "saving" | "saved" | "error" | "invalid"; orcidBad: boolean; nameShort: boolean }) {
  const [shown, setShown] = useState(status);
  useEffect(() => {
    setShown(status);
    if (status !== "saved") return;
    const t = window.setTimeout(() => setShown("idle"), 2200);
    return () => window.clearTimeout(t);
  }, [status]);
  const text =
    shown === "saving" ? "Saving…" : shown === "saved" ? "Saved" : shown === "error" ? "Not saved. Check your connection; it tries again on your next change." : shown === "invalid" ? (nameShort ? "Not saved yet: the name on your certificates needs at least two letters." : orcidBad ? "Not saved yet: that ORCID iD doesn't pass ORCID's check." : "Not saved yet.") : "";
  return (
    <div aria-live="polite" className="pointer-events-none sticky top-2 z-20 -mb-4 flex h-0 justify-center overflow-visible">
      <AnimatePresence>
        {text && (
          <motion.span
            key={shown}
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium shadow-card backdrop-blur",
              shown === "saved" ? "border-ok/20 bg-ok-wash/95 text-ok" : shown === "saving" ? "border-line bg-surface/95 text-ink-2" : "border-warn/30 bg-warn-wash/95 text-warn",
            )}
          >
            {shown === "saving" ? <Loader2 className="size-3.5 animate-spin" /> : shown === "saved" ? <Check className="size-3.5" /> : <AlertTriangle className="size-3.5" />}
            {text}
          </motion.span>
        )}
      </AnimatePresence>
    </div>
  );
}
