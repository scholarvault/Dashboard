/**
 * The welcome a new researcher sees on their first visit: their profile in three short steps,
 * in a Hairline StepsForm inside a coss Dialog.
 *
 *   1 You        the name exactly as it prints on certificates, and a photo (Hairline Avatar cropper)
 *   2 Work       title, institution, department, country
 *   3 Research   research areas (Hairline Tag input) and ORCID iD, checked by its checksum
 *   done         "Show me around" starts the tour; "Open my profile" goes to the rest
 *
 * Every step but the name can be left empty. Skip for now (or ×, or Esc) keeps whatever is
 * typed out of the profile and lets the nudge on Home ask again later.
 */
import { usePhoto } from "@/app/clerk";
import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { BadgeCheck } from "lucide-react";
import { AvatarCropper } from "@/components/hairline/avatar-cropper";
import { StepsForm, type FormStep } from "@/components/hairline/steps-form";
import { TagInput } from "@/components/hairline/tag-input";
import { toast } from "@/components/hairline/toast-stack";
import { Button } from "@/components/ui/button";
import { Dialog, DialogDescription, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { blobToDataUrl, isSampleProfile, orcidOk, saveProfile, useProfile } from "@/app/profile/profile";
import { setOnboarding, startTour } from "./onboarding";
import { useDemo } from "@/app/demo";

const FIELD = "flex flex-col gap-1 text-[12.5px] font-medium text-ink-2";
const INPUT = "pointer-coarse:text-base";

export function Welcome({ open, onOpenChange, accountName }: { open: boolean; onOpenChange: (o: boolean) => void; accountName: string }) {
  const navigate = useNavigate();
  const [demo] = useDemo();
  const saved = useProfile();
  const accountPhoto = usePhoto();
  const photo = accountPhoto.url;
  // A brand-new account has no profile yet; the sample's would put someone else's details in the fields.
  const start = isSampleProfile(saved) ? null : saved;
  const [d, setD] = useState({
    // Clerk falls back to the email when there is no name; an email is not a name to print.
    printName: start?.printName ?? (accountName.includes("@") ? "" : accountName),
    title: start?.title ?? "",
    institution: start?.institution ?? "",
    department: start?.department ?? "",
    country: start?.country ?? "",
    orcid: start?.orcid ?? "",
    areas: start?.areas ?? [],
  });
  const [finished, setFinished] = useState(false);
  const set = <K extends keyof typeof d>(k: K, v: (typeof d)[K]) => setD((x) => ({ ...x, [k]: v }));
  const first = d.printName.trim().split(/\s+/)[0] || "there";

  const close = (o: boolean) => {
    if (!o && !finished) {
      setOnboarding({ welcome: "skipped" });
      toast("Your profile can wait", { description: "Finish it any time from Home or from Profile in your menu." });
    }
    onOpenChange(o);
  };

  const steps: FormStep[] = [
    {
      id: "you",
      label: "You",
      title: "Your name, as it prints",
      description: "Spell it exactly as you want it on certificates and author lines.",
      validate: () => (d.printName.trim().length < 2 ? "Add your name as it should print." : null),
      content: (
        <div className="flex flex-col gap-4">
          <label className={FIELD}>
            Name on your certificates
            <Input className={INPUT} value={d.printName} onChange={(e) => set("printName", e.target.value)} placeholder="e.g. Priya Raman" autoComplete="name" />
          </label>
          <AvatarCropper
            name={d.printName || "You"}
            value={photo}
            size={48}
            outputSize={256}
            outputType="image/jpeg"
            title="Photo"
            hint={demo ? "Optional. Kept on this device for the sample." : "Optional. Shown on your profile and Showcase."}
            onSave={async (blob) => {
              const url = await blobToDataUrl(blob);
              await accountPhoto.save(blob, url);
              return url;
            }}
            onRemove={() => void accountPhoto.save(null, null)}
          />
        </div>
      ),
    },
    {
      id: "work",
      label: "Work",
      title: "Where you work",
      description: "On your Showcase, your CV and the author line organizers see.",
      content: (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={FIELD}>
            Title
            <Input className={INPUT} value={d.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. Assistant Professor" />
          </label>
          <label className={FIELD}>
            Department
            <Input className={INPUT} value={d.department} onChange={(e) => set("department", e.target.value)} placeholder="e.g. Computer Science" />
          </label>
          <label className={`${FIELD} sm:col-span-2`}>
            Institution
            <Input className={INPUT} value={d.institution} onChange={(e) => set("institution", e.target.value)} placeholder="Your university or college" autoComplete="organization" />
          </label>
          <label className={FIELD}>
            Country
            <Input className={INPUT} value={d.country} onChange={(e) => set("country", e.target.value)} placeholder="e.g. India" autoComplete="country-name" />
          </label>
        </div>
      ),
    },
    {
      id: "research",
      label: "Research",
      title: "What you work on",
      description: "Three or more areas help organizers find you as a reviewer.",
      validate: () => (d.orcid.trim() && !orcidOk(d.orcid.trim()) ? "That isn't a valid ORCID iD: its last digit doesn't match. Leave it empty to add it later." : null),
      content: (
        <div className="flex flex-col gap-4">
          <div className={FIELD}>
            Research areas
            <TagInput value={d.areas.map((a) => ({ id: a, value: a }))} onValueChange={(t) => set("areas", t.map((x) => x.label ?? x.value))} max={8} label="Add a research area" />
          </div>
          <label className={FIELD}>
            ORCID iD <span className="font-normal text-ink-3">Optional</span>
            <Input className={`${INPUT} font-mono`} value={d.orcid} onChange={(e) => set("orcid", e.target.value)} placeholder="0000-0000-0000-0000" />
          </label>
        </div>
      ),
    },
  ];

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{finished ? `You're set, ${first}` : "Welcome to ScholarVault"}</DialogTitle>
          <DialogDescription>{finished ? "Your profile is saved. Everything else can be added as you go." : "Set up your profile in about a minute. Your certificates, CV and submission forms all read from it."}</DialogDescription>
        </DialogHeader>
        <DialogPanel className="flex flex-col gap-3">
          <StepsForm
            steps={steps}
            submitLabels={{ idle: "Save profile", pending: "Saving", success: "Saved" }}
            onSubmit={() => {
              saveProfile({
                printName: d.printName.trim(),
                title: d.title.trim(),
                institution: d.institution.trim(),
                department: d.department.trim(),
                country: d.country.trim(),
                orcid: d.orcid.trim(),
                areas: d.areas,
                phone: start?.phone ?? "",
                positions: start?.positions ?? [],
                education: start?.education ?? [],
              });
              setOnboarding({ welcome: "done" });
              setFinished(true);
            }}
            done={
              <div className="flex flex-col items-center gap-3 text-center">
                <span className="grid size-12 place-items-center rounded-2xl bg-ok-wash text-ok">
                  <BadgeCheck className="size-5" />
                </span>
                <p className="max-w-xs text-[13px] leading-relaxed text-ink-2">
                  New certificates will say <span className="font-semibold text-ink">{d.printName.trim()}</span>. Want a one-minute look round the workspace?
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  <Button
                    onClick={() => {
                      onOpenChange(false);
                      window.setTimeout(startTour, 350);
                    }}
                  >
                    Show me around
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => {
                      onOpenChange(false);
                      navigate({ to: "/$space/$page", params: { space: "research", page: "profile" } });
                    }}
                  >
                    Open my profile
                  </Button>
                </div>
              </div>
            }
          />
          {!finished && (
            <button type="button" onClick={() => close(false)} className="self-center rounded-full px-3 py-1.5 text-[12.5px] text-ink-3 transition-colors hover:text-ink">
              Skip for now
            </button>
          )}
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}
