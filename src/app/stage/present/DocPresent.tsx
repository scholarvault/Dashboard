/**
 * The phone side of presenting a file (doc-present.ts does the work):
 *  - PresentFileButton: in the dock where a laptop has Share screen.
 *  - PresentFileSheet: pick a PDF, PowerPoint, Word file or photos.
 *  - PageControls: previous, "3 / 24", next, over the stage; swipe and arrow keys also turn pages.
 * The button shows only on devices that can't share their screen (canShareScreen), and only to
 * people allowed to present who are on stage, the same rule as the kit's Share button.
 */
import { useEffect, useId, useRef, useState } from "react";
import type { useRealtimeKitClient } from "@cloudflare/realtimekit-react";
import { ChevronLeft, ChevronRight, FileText, FileUp, Images, LayoutGrid, Loader2, Presentation, X } from "lucide-react";
import { Drawer, DrawerPanel, DrawerPopup } from "@/components/ui/drawer";
import { Tooltip, TooltipPopup, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { clearDocError, getPageThumbnail, goToPage, nextPage, prevPage, presentFiles, useDocShow } from "./doc-present";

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
  const label = on ? "Presenting a file: change or stop" : "Present a file";
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const [tipOpen, setTipOpen] = useState(false);
  const tooltipId = useId();
  // Keep the house tooltip inside the stage, including its fullscreen and OLED palette.
  useEffect(() => { setContainer(buttonRef.current?.closest<HTMLElement>(".sv-stage-skin") ?? null); }, []);
  return (
    <Tooltip open={tipOpen} onOpenChange={setTipOpen}>
      <TooltipTrigger
        ref={buttonRef}
        delay={200}
        render={<button type="button" aria-label={label} aria-describedby={tipOpen ? tooltipId : undefined} aria-haspopup="dialog" onClick={onClick} className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-transparent text-ink hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sv-stage-accent)] sm:h-10 sm:w-11", className, on && "bg-[#6CC08F]/20 text-[#9BD8B3]")} />}
      >
        {doc.busy ? <Loader2 aria-hidden="true" className="size-[18px] shrink-0 animate-spin motion-reduce:animate-none sm:size-6" /> : <FileUp aria-hidden="true" className="size-[18px] shrink-0 sm:size-6" />}
      </TooltipTrigger>
      <TooltipPopup id={tooltipId} role="tooltip" side="top" sideOffset={9} portalProps={{ container: container ?? undefined }} className="rounded-lg border-line bg-[var(--sv-stage-control,var(--surface))] font-medium text-ink shadow-float motion-reduce:transition-none">
        {label}
      </TooltipPopup>
    </Tooltip>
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
              <span className="text-ink-3">Everyone sees your slides. The file stays on this device. For embedded video, audio or animations, open PowerPoint and share its screen with audio.</span>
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

/** Local navigator, opened only by the presenter. Six previews at a time keep
 * the panel usable on phones and avoid decoding an entire long lecture. */
const PREVIEW_BATCH = 6;
const btn = "grid size-10 shrink-0 place-items-center rounded-full text-ink hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-[var(--sv-stage-accent)] disabled:opacity-30 sm:size-9";
export function PageControls({inline=false}:{inline?:boolean}={}) {
  const doc = useDocShow();
  const ref = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const id = useId();
  const [open, setOpen] = useState(false);
  const [batch, setBatch] = useState(0);
  const [jump, setJump] = useState("");
  const [previews, setPreviews] = useState<Record<number,string|null>>({});
  const unit = doc.kind === "pptx" ? "Slide" : doc.kind === "image" ? "Photo" : "Page";
  const end = Math.min(batch + PREVIEW_BATCH, doc.count);
  const close = (focus=true) => { setOpen(false); if(focus) toggle.current?.focus(); };
  useEffect(() => { setOpen(false);setPreviews({});setJump("");setBatch(0); }, [doc.revision,doc.status]);
  useEffect(() => {
    if(!open || doc.busy || doc.status!=="presenting")return;
    const controller=new AbortController();
    setPreviews({});
    void (async()=>{
      // Prioritize current page if in this visible group.
      const indices=Array.from({length:end-batch},(_,i)=>batch+i);
      if(indices.includes(doc.page))indices.unshift(...indices.splice(indices.indexOf(doc.page),1));
      for(const i of indices){
        if(controller.signal.aborted)return;
        const url=await getPageThumbnail(i,doc.revision,controller.signal);
        if(!controller.signal.aborted)setPreviews(old=>({...old,[i]:url}));
      }
    })();
    return ()=>controller.abort();
    // Scrolling the current page within an already open batch must not restart work.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[open,batch,end,doc.revision,doc.busy,doc.status]);
  useEffect(()=>{
    if(!open)return;
    panel.current?.focus({preventScroll:true});
    const outside=(event:PointerEvent)=>{if(!ref.current?.contains(event.target as Node))close(false);};
    document.addEventListener("pointerdown",outside);
    return()=>document.removeEventListener("pointerdown",outside);
  },[open]);

  // Swipe only on an unzoomed view; don't steal gestures from controls or the thumbnail tray.
  useEffect(() => {
    if (doc.status !== "presenting") return;
    const area = ref.current?.closest<HTMLElement>("[data-local-presentation]") ?? ref.current?.parentElement;
    let pointer: number|null=null, x0=0,y0=0;
    const down = (e: PointerEvent) => {
      if(e.pointerType==="mouse"||ref.current?.contains(e.target as Node)||(e.target as HTMLElement).closest("button, input, textarea, [contenteditable], [role=dialog]"))return;
      const viewer=(e.target as HTMLElement).closest<HTMLElement>("[data-presentation-scroll]");
      if(!viewer||viewer.scrollWidth>viewer.clientWidth+2||viewer.scrollHeight>viewer.clientHeight+2)return;
      pointer=e.pointerId;x0=e.clientX;y0=e.clientY;
    };
    const up = (e: PointerEvent) => {
      if(pointer!==e.pointerId)return;
      pointer=null;
      const dx=e.clientX-x0,dy=e.clientY-y0;
      if(Math.abs(dx)>50&&Math.abs(dx)>Math.abs(dy)*1.5)(dx<0?nextPage:prevPage)();
    };
    const cancel=()=>{pointer=null;};
    area?.addEventListener("pointerdown",down);
    area?.addEventListener("pointerup",up);
    area?.addEventListener("pointercancel",cancel);
    return ()=>{area?.removeEventListener("pointerdown",down);area?.removeEventListener("pointerup",up);area?.removeEventListener("pointercancel",cancel);};
  },[doc.status]);

  if(doc.status!=="presenting")return null;
  const select=(index:number)=>{goToPage(index);close();};
  const number=Number(jump);
  const validJump=jump.trim()!==""&&Number.isSafeInteger(number)&&number>=1&&number<=doc.count;
  return (
    <div ref={ref} className={cn("pointer-events-none z-20 flex flex-col items-center gap-2 px-2",inline?"relative w-full min-w-0":"absolute inset-x-0 bottom-12")} onKeyDown={e=>{
      if(e.key==="Escape"&&open){e.preventDefault();e.stopPropagation();close();return;}
      // Arrow/page keys apply only to the focused page-control group, never chat, other controls,
      // the zoomable viewer or the browser itself. Numeric input retains native editing keys.
      if(open||e.target!==toggle.current||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
      if(e.key==="ArrowRight"||e.key==="PageDown"){e.preventDefault();nextPage();}
      else if(e.key==="ArrowLeft"||e.key==="PageUp"){e.preventDefault();prevPage();}
    }}>
      {open&&<section ref={panel} tabIndex={-1} id={id} role="region" aria-label={unit+" navigator"} className={cn("pointer-events-auto w-full max-w-[30rem] rounded-2xl border border-line bg-[var(--sv-stage-control,#101012)] p-2.5 text-ink shadow-float sm:p-3",inline&&"absolute bottom-[calc(100%+0.5rem)] left-1/2 w-[calc(100%-0.5rem)] -translate-x-1/2")} style={{maxHeight:"min(52dvh, 350px)",overflowY:"auto",overscrollBehavior:"contain"}}>
        <header className="mb-2 flex items-center justify-between gap-2">
          <div><h3 className="text-sm font-semibold">{unit}s</h3><p className="text-[11px] text-ink-3">{unit} {doc.page+1} of {doc.count}</p></div>
          <button aria-label="Close navigator" type="button" onClick={()=>close()} className={btn}><X size={17}/></button>
        </header>
        <form className="mb-2 flex items-center gap-2" onSubmit={e=>{e.preventDefault();if(validJump)select(number-1);}}>
          <label htmlFor={id+"-jump"} className="shrink-0 text-xs text-ink-2">Go to {unit.toLowerCase()}</label>
          <input id={id+"-jump"} type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off" value={jump} placeholder={String(doc.page+1)} onChange={e=>setJump(e.target.value)} className="h-9 min-w-0 w-20 flex-1 rounded-lg border border-line bg-[var(--sv-stage-bg,#000)] px-2 text-base tabular-nums text-ink focus:outline-2 focus:outline-[var(--sv-stage-accent)] sm:text-sm" />
          <button type="submit" disabled={!validJump||doc.busy} className="h-9 shrink-0 rounded-lg border border-line px-3 text-xs font-semibold hover:bg-white/10 disabled:opacity-40">Go</button>
        </form>
        <div className="grid grid-cols-3 gap-2">
          {Array.from({length:end-batch},(_,offset)=>{
            const index=batch+offset,active=index===doc.page,preview=previews[index];
            return <button type="button" key={index} aria-label={`Go to ${unit.toLowerCase()} ${index+1}`} aria-current={active?"page":undefined} disabled={doc.busy} onClick={()=>select(index)} className={cn("min-w-0 rounded-lg border p-1 text-left focus-visible:outline-2 focus-visible:outline-[var(--sv-stage-accent)]",active?"border-[var(--sv-stage-accent)] bg-[var(--sv-stage-accent)]/10":"border-line hover:bg-white/10")}>
              <div className="grid aspect-[8/5] place-items-center overflow-hidden rounded bg-[var(--sv-stage-bg,#000)]">
                {preview?<img alt="" src={preview} draggable={false} className="size-full object-contain"/>:preview===null?<FileText className="size-4 text-ink-3"/>:<Loader2 className="size-4 animate-spin text-ink-3 motion-reduce:animate-none"/>}
              </div>
              <span className="block truncate px-1 pt-1 text-[11px] font-medium tabular-nums">{unit} {index+1}</span>
            </button>;
          })}
        </div>
        <div className="mt-1.5 flex items-center justify-between">
          <button type="button" aria-label="Previous preview group" disabled={batch===0} onClick={()=>setBatch(v=>Math.max(0,v-PREVIEW_BATCH))} className={btn}><ChevronLeft size={16}/></button>
          <span className="font-mono text-[11px] tabular-nums text-ink-2">{batch+1}-{end} / {doc.count}</span>
          <button type="button" aria-label="Next preview group" disabled={end>=doc.count} onClick={()=>setBatch(v=>v+PREVIEW_BATCH)} className={btn}><ChevronRight size={16}/></button>
        </div>
      </section>}
      <div role="group" aria-label="Pages" data-doc={doc.name} className="pointer-events-auto flex max-w-full items-center gap-0.5 rounded-full border border-white/10 bg-[var(--sv-stage-control,#101012)]/90 p-0.5 text-ink shadow-[0_12px_40px_-12px_rgb(0_0_0/0.7)] backdrop-blur-xl">
        <button type="button" aria-label="Previous page" disabled={doc.busy||doc.page===0} onClick={prevPage} className={btn}><ChevronLeft size={17}/></button>
        <button ref={toggle} type="button" aria-label={`Open ${unit.toLowerCase()} navigator, ${doc.page+1} of ${doc.count}`} aria-expanded={open} aria-controls={open?id:undefined} disabled={doc.busy} onClick={()=>{if(open){close();return;}setBatch(Math.floor(doc.page/PREVIEW_BATCH)*PREVIEW_BATCH);setJump("");setOpen(true);}} className="flex h-10 min-w-0 items-center justify-center gap-1.5 rounded-full px-2 font-mono text-xs tabular-nums hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-[var(--sv-stage-accent)] sm:h-9">
          <LayoutGrid aria-hidden="true" size={14}/><span aria-live="polite">{doc.page+1} / {doc.count}</span>
        </button>
        <button type="button" aria-label="Next page" disabled={doc.busy||doc.page>=doc.count-1} onClick={nextPage} className={btn}><ChevronRight size={17}/></button>
      </div>
    </div>
  );
}
