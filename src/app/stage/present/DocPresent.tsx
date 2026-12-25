/**
 * The phone side of presenting a file (doc-present.ts does the work):
 *  - PresentFileButton: in the dock where a laptop has Share screen.
 *  - PresentFileSheet: pick a PDF, PowerPoint, Word file or photos.
 *  - PageControls: previous, "3 / 24", next, over the stage; swipe and arrow keys also turn pages.
 * The button shows only on devices that can't share their screen (canShareScreen), and only to
 * people allowed to present who are on stage, the same rule as the kit's Share button.
 */
import { useEffect, useRef, useState } from "react";
import type { useRealtimeKitClient } from "@cloudflare/realtimekit-react";
import { ChevronLeft, ChevronRight, FileText, FileUp, Images, Loader2, Presentation } from "lucide-react";
import { Drawer, DrawerPanel, DrawerPopup } from "@/components/ui/drawer";
import { cn } from "@/lib/utils";
import { clearDocError, nextPage, prevPage, presentFiles, useDocShow } from "./doc-present";

type Meeting = NonNullable<ReturnType<typeof useRealtimeKitClient>[0]>;

/** Allowed to present and on stage: re-read when either changes. */
export function useCanPresent(meeting: Meeting) {
  const read = () => meeting.self.permissions.canProduceScreenshare === "ALLOWED" && !["OFF_STAGE", "REQUESTED_TO_JOIN_STAGE"].includes(String(meeting.stage?.status ?? "ON_STAGE"));
  const [can, setCan] = useState(read);
  useEffect(() => {
    const tick = () => setCan(read());
    tick();
    const stage = meeting.stage as unknown as { on(e: string, f: () => void): void; removeListener(e: string, f: () => void): void } | undefined;
    stage?.on("stageStatusUpdate", tick);
    meeting.self.permissions.on("permissionsUpdate", tick);
    return () => {
      stage?.removeListener("stageStatusUpdate", tick);
      meeting.self.permissions.removeListener("permissionsUpdate", tick);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meeting]);
  return can;
}

export function PresentFileButton({ onClick, className }: { onClick: () => void; className?: string }) {
  const doc = useDocShow();
  const on = doc.status === "presenting";
  return (
    <button type="button" aria-label={on ? "Presenting a file: change or stop" : "Present a file"} aria-haspopup="dialog" onClick={onClick} className={cn(className, on && "bg-[#6CC08F]/20 text-[#9BD8B3]")}>
      {doc.busy ? <Loader2 className="size-[18px] animate-spin sm:size-5" /> : <FileUp className="size-[18px] sm:size-5" />}
    </button>
  );
}

/** Every kind in one picker: PDF, PowerPoint, Word, or one or more photos. */
const ACCEPT = ".pdf,application/pdf,.pptx,.ppsx,.ppt,.docx,.doc,image/*";
const TYPES = [
  { label: "PDF", icon: FileText, tone: "text-[#E0796B]" },
  { label: "PowerPoint", icon: Presentation, tone: "text-[#E0A145]" },
  { label: "Word", icon: FileText, tone: "text-[#7FA7E0]" },
  { label: "Photos", icon: Images, tone: "text-ink-2" },
] as const;

export function PresentFileSheet({ meeting, open, onOpenChange, container }: { meeting: Meeting; open: boolean; onOpenChange: (o: boolean) => void; container?: HTMLElement | null }) {
  const doc = useDocShow();
  const input = useRef<HTMLInputElement>(null);
  const busy = doc.busy;
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerPopup showBar backdropClassName="backdrop-blur-none bg-black/45" portalProps={{ container }}>
        <DrawerPanel className="mx-auto w-full max-w-md space-y-2.5 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <h2 className="text-sm font-semibold">{doc.status === "presenting" ? "Present another file" : "Present a file"}</h2>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              clearDocError();
              input.current?.click();
            }}
            className="flex w-full items-center gap-3 rounded-xl border border-dashed border-line-strong px-3 py-2.5 text-left hover:bg-sunken disabled:opacity-50"
          >
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-sunken">
              {busy ? <Loader2 className="size-4 animate-spin text-ink-2" /> : <FileUp className="size-4 text-ink" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-ink">{busy ? "Opening your file…" : "Choose a file"}</span>
              <span className="mt-1 flex flex-wrap gap-x-2.5 gap-y-1 text-[11px] text-ink-3">
                {TYPES.map((t) => (
                  <span key={t.label} className="inline-flex items-center gap-1">
                    <t.icon className={cn("size-3", t.tone)} /> {t.label}
                  </span>
                ))}
              </span>
            </span>
          </button>
          <p className="min-h-4 text-xs" aria-live="polite">
            {doc.error ? (
              <span className="text-bad">{doc.error}</span>
            ) : doc.status === "presenting" ? (
              <span className="block truncate text-ink-3">Now showing {doc.name}</span>
            ) : (
              <span className="text-ink-3">Everyone sees it as your presentation. It opens on this device and isn't uploaded.</span>
            )}
          </p>
          <input
            ref={input}
            type="file"
            hidden
            multiple
            accept={ACCEPT}
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = "";
              if (!files.length) return;
              // Close once it's on: the stage is what you want to see.
              void presentFiles(meeting, files).then((ok) => ok && onOpenChange(false));
            }}
          />
        </DrawerPanel>
      </DrawerPopup>
    </Drawer>
  );
}

/**
 * Previous, page count, next: bottom centre of your presentation while you present a file
 * (Stage.tsx puts it there, through PresentTools).
 */
export function PageControls() {
  const doc = useDocShow();
  const ref = useRef<HTMLDivElement>(null);

  // Swipe across the stage, or use the arrow keys, to turn pages.
  useEffect(() => {
    if (doc.status !== "presenting") return;
    const area = ref.current?.parentElement;
    let x0: number | null = null;
    let y0 = 0;
    const down = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest("button")) return;
      const viewer=(e.target as HTMLElement).closest<HTMLElement>("[data-presentation-scroll]");
      if(viewer&&(viewer.scrollWidth>viewer.clientWidth+2||viewer.scrollHeight>viewer.clientHeight+2))return;
      x0 = e.clientX;
      y0 = e.clientY;
    };
    const up = (e: PointerEvent) => {
      if (x0 === null) return;
      const dx = e.clientX - x0;
      const dy = e.clientY - y0;
      x0 = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) (dx < 0 ? nextPage : prevPage)();
    };
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input, textarea, [contenteditable]")) return;
      if (e.key === "ArrowRight" || e.key === "PageDown") nextPage();
      else if (e.key === "ArrowLeft" || e.key === "PageUp") prevPage();
    };
    area?.addEventListener("pointerdown", down);
    area?.addEventListener("pointerup", up);
    window.addEventListener("keydown", key);
    return () => {
      area?.removeEventListener("pointerdown", down);
      area?.removeEventListener("pointerup", up);
      window.removeEventListener("keydown", key);
    };
  }, [doc.status]);

  if (doc.status !== "presenting") return <div ref={ref} hidden />;
  const btn = "grid size-8 place-items-center rounded-full text-ink hover:bg-white/10 disabled:opacity-30 sm:size-9";
  return (
    <div ref={ref} className="pointer-events-none absolute inset-x-0 bottom-12 z-20 flex justify-center">
      <div role="group" aria-label="Pages" data-doc={doc.name} className="pointer-events-auto flex items-center gap-0.5 rounded-full border border-white/10 bg-[var(--sv-stage-control,#101012)]/90 p-0.5 text-ink shadow-[0_12px_40px_-12px_rgb(0_0_0/0.7)] backdrop-blur-xl">
        <button type="button" aria-label="Previous page" disabled={doc.page === 0} onClick={prevPage} className={btn}>
          <ChevronLeft className="size-4" />
        </button>
        <span className="min-w-12 text-center font-mono text-xs tabular-nums" aria-live="polite">
          {doc.page + 1} / {doc.count}
        </span>
        <button type="button" aria-label="Next page" disabled={doc.page >= doc.count - 1} onClick={nextPage} className={btn}>
          <ChevronRight className="size-4" />
        </button>
      </div>
    </div>
  );
}
