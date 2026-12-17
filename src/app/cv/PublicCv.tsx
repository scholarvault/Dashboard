/**
 * A shared CV (/cv/<slug>): the pages, a PDF download, and every “check”
 * line opening its record. Opening it counts one view and tells the owner
 * (a notice in their inbox). A link that's off or expired says so plainly.
 *
 * Sample: the CV lives in this browser. With real data on: a cv_versions row
 * with its share columns, and the view counted on the Worker.
 */
import { publicProfile, useProfileSettings } from "@/app/profile/settings";
import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "@tanstack/react-router";
import { FileDown, FileType2, Link2Off, ShieldCheck } from "lucide-react";
import { PagedPreview, type PagedHandle } from "@/components/doc/paged";
import { Button } from "@/components/ui/button";
import { systemNote } from "@/app/flow/store";
import { useDemo } from "@/app/demo";
import { useProfile } from "@/app/profile/profile";
import { PublicFrame } from "@/app/public/PublicFrame";
import { buildItems, countView, shareExpired, useCv } from "./cv";
import { cvBlocks, cvSetup } from "./CvDocument";
import { cvDocx } from "./cv-export";

export function PublicCv() {
  const { slug } = useParams({ strict: false }) as { slug: string };
  const cv = useCv();
  // What the public sees: fields set to organizers-only or only-you are left out (profile settings, 17 Dec 2026).
  const vis = useProfileSettings();
  const ownProfile = useProfile();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const profile = useMemo(() => publicProfile(ownProfile, vis.seen), [ownProfile, vis.settings]);
  const v = cv.versions.find((x) => x.share?.slug === slug);
  const [handle, setHandle] = useState<PagedHandle | null>(null);
  const counted = useRef(false);
  const live = !!v?.share && v.share.on && !shareExpired(v.share);
  const email = v?.share?.owner ?? "";
  const [demo] = useDemo();
  // Sample items only with Demo data on; a real CV is built from its own records.
  const items = useMemo(() => (v ? buildItems(cv.master, profile, email, demo) : []), [v, cv.master, profile, email, demo]);
  const blocks = useMemo(() => (v ? cvBlocks(v, items, profile, email) : []), [v, items, profile, email]);

  useEffect(() => {
    if (!live || counted.current) return;
    counted.current = true;
    const seen = countView(slug);
    if (seen) systemNote("platform", `Someone opened your CV`, `“${seen.name}” was opened from its shared link.`, "/research/cv");
  }, [live, slug]);

  if (!v || !live)
    return (
      <PublicFrame width="sm">
        <div className="mx-auto max-w-md py-10 text-center">
          <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-sunken text-ink-2">
            <Link2Off className="size-5" />
          </span>
          <h1 className="mt-4 text-2xl font-semibold tracking-tight">{!v ? "No CV at this link" : "This link has stopped working"}</h1>
          <p className="mt-1.5 text-[13px] text-ink-2">{!v ? "Check the address, or ask the person who sent it for a new one." : "Its owner turned it off or it expired. Ask them for a new link."}</p>
        </div>
      </PublicFrame>
    );

  const name = profile.printName || "CV";
  return (
    <PublicFrame width="lg">
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-semibold tracking-tight">{name}</h1>
            <p className="mt-0.5 flex items-center gap-1.5 text-[12.5px] text-ink-3">
              <ShieldCheck className="size-3.5 text-ok" /> Lines marked “check” open their record at ScholarVault
            </p>
          </div>
          <div className="flex gap-2 max-sm:w-full">
            <Button size="sm" className="max-sm:flex-1" onClick={() => handle?.print()}>
              <FileDown /> PDF
            </Button>
            <Button size="sm" variant="outline" className="max-sm:flex-1" onClick={() => cvDocx({ v, items, profile, email })}>
              <FileType2 /> Word
            </Button>
          </div>
        </div>
        <div className="rounded-2xl border border-line bg-sunken/60 p-3 sm:p-6 max-sm:border-0 max-sm:bg-transparent max-sm:p-0">
          <PagedPreview
            blocks={blocks}
            setup={cvSetup(v)}
            title={`${name}, CV`}
            onReady={setHandle}
            actions={
              <Button size="sm" onClick={() => handle?.print()}>
                <FileDown /> Download PDF
              </Button>
            }
          />
        </div>
        <p className="text-center text-[11px] text-ink-3">Shared from ScholarVault. Sample CV.</p>
      </div>
    </PublicFrame>
  );
}
