/**
 * Presentation controls stay outside the shared content.
 *  - Dock rail: what you are sharing, audio, switch source, pop out, Stop presenting.
 *  - Preview rail: page navigation, zoom, display mode, host pin and expanded view.
 * The kit's own "Your screen is being shared" block and its big buttons are hidden (theme.ts).
 * Sharing no longer pulls you away from the room (share.ts), so this is where you land.
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { useRealtimeKitClient } from "@cloudflare/realtimekit-react";
import { Ellipsis, AppWindow, FileText, FileUp, Maximize2, Minimize2, MonitorUp, Mouse, PictureInPicture2, RefreshCw, ScreenShareOff, Volume2, VolumeX, ZoomIn, ZoomOut } from "lucide-react";
import { cn } from "@/lib/utils";
import { useShared, useSharedScroll, useSharedZoom } from "./share";
import { stopDocPresentation, useDocShow } from "./doc-present";
import { PageControls } from "./DocPresent";

type Meeting = NonNullable<ReturnType<typeof useRealtimeKitClient>[0]>;

/** Whether you are sharing your screen right now. */
export function useSelfSharing(meeting: Meeting) {
  const [on, setOn] = useState(meeting.self.screenShareEnabled);
  useEffect(() => {
    const sync = ({ screenShareEnabled }: { screenShareEnabled: boolean }) => setOn(screenShareEnabled);
    meeting.self.on("screenShareUpdate", sync);
    return () => void meeting.self.removeListener("screenShareUpdate", sync);
  }, [meeting]);
  return on;
}

const WHAT: Record<string, string> = { browser: "a tab", window: "a window", monitor: "your screen" };

const glass = "border border-white/10 bg-[var(--sv-stage-control,#151412)]/90 text-ink shadow-[0_12px_40px_-12px_rgb(0_0_0/0.7)] backdrop-blur-xl";
const iconBtn = "grid size-7 shrink-0 sm:size-8 place-items-center rounded-full text-ink-2 hover:bg-white/10 hover:text-ink disabled:opacity-40";

type ShareAudioState = "none" | "not-sent" | "source-muted" | "off" | "on";
export function shareAudioState(published?: MediaStreamTrack | null, captured?: MediaStreamTrack | null): ShareAudioState {
  if (!published) return captured ? "not-sent" : "none";
  if (published.readyState === "ended" || captured?.readyState === "ended") return "not-sent";
  if (!published.enabled) return "off";
  if (published.muted || captured?.muted) return "source-muted";
  return "on";
}
/** Re-check the actual SDK audio track, not the picker request. Muting a
 * source is different from explicitly disabling it; a live track by itself
 * does not establish that audible media is being played or received. */
function useShareAudio(meeting: Meeting, captured: MediaStreamTrack | null) {
  const read = () => {
    const track = meeting.self.screenShareTracks?.audio as MediaStreamTrack | undefined;
    return { track, status: shareAudioState(track, captured) };
  };
  const [sound, setSound] = useState(read);
  useEffect(() => {
    let observed: MediaStreamTrack | undefined;
    const events = ["mute", "unmute", "ended"] as const;
    const sync = () => {
      const next = read();
      if (observed !== next.track) {
        events.forEach(e => observed?.removeEventListener(e, sync));
        observed = next.track;
        events.forEach(e => observed?.addEventListener(e, sync));
      }
      setSound(prev => prev.track === next.track && prev.status === next.status ? prev : next);
    };
    events.forEach(e => captured?.addEventListener(e, sync));
    meeting.self.on("screenShareUpdate", sync);
    sync();
    // enabled is a writable property with no corresponding DOM event.
    const timer = window.setInterval(sync, 500);
    return () => {
      window.clearInterval(timer);
      events.forEach(e => observed?.removeEventListener(e, sync));
      events.forEach(e => captured?.removeEventListener(e, sync));
      meeting.self.removeListener("screenShareUpdate", sync);
    };
  }, [meeting, captured]);
  const toggle = () => {
    const track = meeting.self.screenShareTracks?.audio;
    if (!track || track.readyState === "ended") return;
    track.enabled = !track.enabled;
    setSound(read());
  };
  return { ...sound, toggle };
}
const AUDIO_LABEL: Record<ShareAudioState, string> = {
  none: "No shared audio track",
  "not-sent": "Shared audio unavailable",
  "source-muted": "Shared audio temporarily unavailable",
  off: "Shared audio muted",
  on: "Shared audio track on",
};

export function PresentingBar({ meeting, popOut, onPresentFile,inline=false }: { meeting: Meeting; popOut?: () => void; onPresentFile?: () => void;inline?:boolean }) {
  const shared = useShared();
  // A file presented from a phone (doc-present.ts) rather than a shared screen.
  const doc = useDocShow();
  const isDoc = doc.status === "presenting";
  // Scrolling the shared tab from your preview runs here, for as long as you present.
  const scroll = useSharedScroll(shared);
  const audio = useShareAudio(meeting, shared.audioTrack);
  const [switching, setSwitching] = useState(false);
  const audioLabel = AUDIO_LABEL[audio.status];
  const [showAudio,setShowAudio]=useState(true);
  useEffect(()=>{setShowAudio(true);const id=setTimeout(()=>setShowAudio(false),7000);return()=>clearTimeout(id)},[audio.status]);
  const guidance = audio.status === "none" ? "To include sound, share again and select audio in the picker." : audio.status === "not-sent" ? "Audio is not being sent. Try sharing again with audio selected." : audio.status === "source-muted" ? "Open the original shared tab or window and resume playback." : audio.status === "off" ? "Use the speaker control to unmute shared audio." : "For media playback, open the original shared tab or window and press play.";
  // The browser's picker again; the new choice replaces the old one without stopping.
  const shareOther = async () => {
    setSwitching(true);
    await meeting.self.enableScreenShare().catch(() => {});
    setSwitching(false);
  };
  const Icon = isDoc ? FileText : shared.surface === "browser" ? AppWindow : MonitorUp;
  return (
    <div className={cn("relative flex min-w-0 shrink-0 flex-col items-center gap-1",inline?"max-w-full":"w-full px-1 pb-1")}>
      <div role="group" aria-label="Presenting controls" data-presenting-controls className={cn("flex max-w-full min-w-0 items-center gap-0.5 rounded-full p-0.5 pl-2.5 text-xs sm:p-1 sm:pl-3 sm:text-[13px]", glass)}>
        <span className="relative mr-1.5 flex size-2 shrink-0">
          <span className="absolute inset-0 animate-ping rounded-full bg-[#6CC08F] opacity-60" />
          <span className="relative size-2 rounded-full bg-[#6CC08F]" />
        </span>
        <Icon className="mr-1.5 size-4 shrink-0 text-ink-2" />
        <span className={cn("mr-1 min-w-0 truncate font-medium",inline&&"max-w-24")} title={isDoc?doc.name:WHAT[shared.surface??""]}>
          <span className="sm:hidden">Presenting</span>
          <span className="max-sm:hidden">
            You're presenting <span className="text-ink-2">{isDoc ? doc.name : (WHAT[shared.surface ?? ""] ?? "")}</span>
          </span>
        </span>
        {(scroll === "click" || scroll === "blocked") && (
          <span
            className="mx-1 inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-brand-wash px-2.5 text-xs font-medium text-brand-ink max-sm:hidden"
            title={scroll === "click" ? "Click your preview once, then scroll over it to scroll the shared tab" : "Your browser blocks this site from scrolling shared tabs. Allow it in the site's settings (Shared tabs), then share again"}
          >
            <Mouse className="size-3.5" /> {scroll === "click" ? "Click preview to scroll" : "Scrolling blocked"}
          </span>
        )}
        <span className="mx-1 h-5 w-px shrink-0 bg-white/15" />
        {!isDoc && (audio.track?.readyState === "live" ? (
          <button
            type="button"
            aria-pressed={audio.track.enabled}
            aria-label={audio.track.enabled ? "Mute the shared audio" : "Unmute the shared audio"}
            title={audioLabel}
            onClick={audio.toggle}
            className={iconBtn}
          >
            {audio.status === "on" ? <Volume2 className="size-4" /> : <VolumeX className="size-4 text-bad" />}
          </button>
        ) : (
          <span aria-label={audioLabel} title={audioLabel} className={cn(iconBtn,"pointer-events-none text-ink-3")}><VolumeX className="size-4" /></span>
        ))}
        {isDoc ? (
          <button type="button" aria-label="Present another file" title="Present another file" onClick={onPresentFile} className={iconBtn}>
            <FileUp className="size-4" />
          </button>
        ) : (
          <button type="button" aria-label="Share something else" title="Share a different tab, window or screen" disabled={switching} onClick={() => void shareOther()} className={iconBtn}>
            <RefreshCw className={cn("size-4", switching && "animate-spin")} />
          </button>
        )}
        {popOut && (
          <button type="button" aria-label="Pop out" onClick={popOut} className={iconBtn} title="Pop out: keep the call in a small window while you work in the shared tab">
            <PictureInPicture2 className="size-4" />
          </button>
        )}
        <button type="button" aria-label="Stop presenting" title="Stop presenting" onClick={() => void (isDoc ? stopDocPresentation(meeting) : meeting.self.disableScreenShare()).catch(() => {})} className="ml-1 inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-bad/35 bg-bad/15 px-2.5 text-xs font-semibold text-bad hover:bg-bad hover:text-white focus-visible:outline-2 focus-visible:outline-[var(--sv-stage-accent)] sm:px-3.5">
          <ScreenShareOff className="size-4 shrink-0" aria-hidden="true"/><span className="sm:hidden">Stop</span><span className="max-sm:hidden">Stop presenting</span>
        </button>
      </div>
      {!isDoc && showAudio && (
        <p role="status" data-share-audio-status={audio.status} className={cn("max-w-full rounded-xl px-2.5 py-1 text-center text-[11px] leading-tight sm:text-xs",inline&&"absolute bottom-full mb-2 w-[min(260px,90vw)]", glass)}>
          <span className={cn("font-semibold", audio.status === "on" ? "text-ink" : "text-ink-2")}>{audioLabel}</span>
          {" · "}{guidance}
        </p>
      )}
    </div>
  );
}

/**
 * On your own preview, bottom centre: the shared tab's zoom (where the browser offers it) and
 * full screen for the stage, as in Meet. Rendered by Stage.tsx over your share only.
 */
export function PresentTools({ inline = false }: { inline?: boolean }) {
  const doc = useDocShow();
  const shared = useShared();
  const zoom = useSharedZoom(shared);
  const ref = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  useEffect(() => {
    const sync = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else void ref.current?.closest<HTMLElement>("[data-present-frame]")?.requestFullscreen().catch(() => {});
  };
  const fullOk = typeof document !== "undefined" && document.fullscreenEnabled;
  // A presented file gets page controls in the same spot instead (DocPresent.tsx).
  if (doc.status === "presenting") return <PageControls inline={inline} />;
  if(inline)return zoom.can?<details className="relative text-xs"><summary className="cursor-pointer rounded-full border border-line px-2 py-1 whitespace-nowrap">Source zoom</summary><div className={cn("absolute bottom-full left-1/2 z-50 mb-1 flex -translate-x-1/2 rounded-full p-1",glass)}><button type="button" aria-label="Zoom out shared tab" onClick={zoom.zoomOut} className={iconBtn}><ZoomOut size={15}/></button><button type="button" aria-label="Reset shared tab zoom" onClick={zoom.reset} className="px-2">{zoom.level??100}%</button><button type="button" aria-label="Zoom in shared tab" onClick={zoom.zoomIn} className={iconBtn}><ZoomIn size={15}/></button></div></details>:null;
  if (!zoom.can && !fullOk) return null;
  return (
    <div ref={ref} className={cn("pointer-events-none flex justify-center",inline?"relative shrink-0":"absolute inset-x-0 bottom-12 z-10")}>
      <div className={cn("pointer-events-auto flex items-center gap-0.5 rounded-full p-1 text-[13px]", glass)}>
        {zoom.can && (
          <>
            <button type="button" aria-label="Zoom out" title="Zoom out the shared tab" onClick={zoom.zoomOut} className={iconBtn}>
              <ZoomOut className="size-4" />
            </button>
            <button type="button" aria-label="Reset zoom" title="Back to 100%" onClick={zoom.reset} className="h-8 min-w-12 rounded-full px-1 font-mono text-xs tabular-nums text-ink-2 hover:bg-white/10 hover:text-ink">
              {zoom.level ? `${zoom.level}%` : "Zoom"}
            </button>
            <button type="button" aria-label="Zoom in" title="Zoom in the shared tab" onClick={zoom.zoomIn} className={iconBtn}>
              <ZoomIn className="size-4" />
            </button>
          </>
        )}
        {zoom.can && fullOk && <span className="mx-0.5 h-5 w-px bg-white/15" />}
        {fullOk && (
          <button type="button" aria-label={full ? "Exit full screen" : "Full screen"} title={full ? "Exit full screen" : "Full screen"} onClick={toggleFull} className={iconBtn}>
            {full ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
          </button>
        )}
      </div>
    </div>
  );
}

/** Local viewing controls, independently per presentation. Never mutate the outgoing stream. */
export function PresentationViewport({ children, identity, actions, tools, onStop,ownActions }: {children:ReactNode;identity:string;actions?:ReactNode;tools?:ReactNode;onStop?:()=>void;ownActions?:ReactNode}) {
  const viewport=useRef<HTMLDivElement>(null),body=useRef<HTMLDivElement>(null),toolbar=useRef<HTMLDivElement>(null);
  const [controlsVisible,setControlsVisible]=useState(true);
  const idle=useRef<number|undefined>(undefined);
  const [more,setMore]=useState(false);
  const opener=useRef<HTMLButtonElement>(null);
  const reveal=()=>{
    setControlsVisible(true);
    clearTimeout(idle.current);
    idle.current=window.setTimeout(()=>{
      if(!toolbar.current?.querySelector("details[open],button[aria-expanded=true],:focus-visible"))setControlsVisible(false);
    },2600);
  };
  useEffect(()=>{setMore(false);reveal();return()=>clearTimeout(idle.current)},[identity]);
  useEffect(()=>{
    if(!more)return;
    const outside=(e:PointerEvent)=>{if(!toolbar.current?.contains(e.target as Node)){setMore(false);reveal()}};
    const escape=(e:KeyboardEvent)=>{if(e.key==="Escape"){e.stopPropagation();setMore(false);opener.current?.focus();reveal()}};
    document.addEventListener("pointerdown",outside,true);
    document.addEventListener("keydown",escape,true);
    return()=>{document.removeEventListener("pointerdown",outside,true);document.removeEventListener("keydown",escape,true)};
  },[more]);
  const [size,setSize]=useState({width:1,height:1}),[ratio,setRatio]=useState(16/9),[wide,setWide]=useState(false),[zoom,setZoom]=useState(1),[immersive,setImmersive]=useState(false);
  useLayoutEffect(()=>{const el=viewport.current;if(!el)return;const measure=()=>setSize({width:Math.max(1,el.clientWidth),height:Math.max(1,el.clientHeight)});const ro=new ResizeObserver(measure);ro.observe(el);measure();return()=>ro.disconnect();},[]);
  useEffect(()=>{setWide(false);setZoom(1);setRatio(16/9);setImmersive(false);},[identity]);
  useEffect(()=>{let video:HTMLVideoElement|null=null;const sync=()=>{const current=body.current?.querySelector('rtk-screenshare-view')?.shadowRoot?.querySelector('video')??null;if(current!==video){video?.removeEventListener('resize',read);video=current;video?.addEventListener('resize',read);}read();};const read=()=>{if(video&&video.videoWidth&&video.videoHeight){const aspect=video.videoWidth/video.videoHeight;setRatio(old=>Math.abs(old-aspect)<.005?old:aspect);}};const poll=setInterval(sync,350);sync();return()=>{clearInterval(poll);video?.removeEventListener('resize',read);};},[identity]);
  useEffect(()=>{const frame=body.current?.closest<HTMLElement>('[data-present-frame]');if(!frame)return;frame.toggleAttribute('data-present-immersive',immersive);if(!immersive)return;const css={position:frame.style.position,inset:frame.style.inset,zIndex:frame.style.zIndex,borderRadius:frame.style.borderRadius};Object.assign(frame.style,{position:'fixed',inset:'env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)',zIndex:'80',borderRadius:'0'});const candidate=frame.closest('[data-stage-shell]')?.querySelector<HTMLElement>('[data-stage-dock] [data-presenting-controls]');const underlying=candidate&&!frame.contains(candidate)?candidate:undefined;const priorInert=underlying?.inert;if(underlying)underlying.inert=true;const key=(e:KeyboardEvent)=>{if(e.key==='Escape')setImmersive(false);};window.addEventListener('keydown',key);return()=>{if(underlying)underlying.inert=priorInert??false;Object.assign(frame.style,css);frame.removeAttribute('data-present-immersive');window.removeEventListener('keydown',key);};},[immersive]);
  const zoomRef=useRef(zoom);zoomRef.current=zoom;
  useEffect(()=>{
    const el=viewport.current;if(!el)return;
    let distance=0,base=1,lastTap=0,x=0,y=0;
    const span=(t:TouchList)=>Math.hypot(t[0].clientX-t[1].clientX,t[0].clientY-t[1].clientY);
    const start=(e:TouchEvent)=>{if(e.touches.length===2){distance=span(e.touches);base=zoomRef.current;lastTap=0;}else if(e.touches.length===1){x=e.touches[0].clientX;y=e.touches[0].clientY}};
    const move=(e:TouchEvent)=>{if(e.touches.length!==2||!distance)return;e.preventDefault();setZoom(Math.min(3,Math.max(1,base*span(e.touches)/distance)))};
    const end=(e:TouchEvent)=>{if(distance){if(e.touches.length<2)distance=0;return}if(e.touches.length||e.changedTouches.length!==1)return;const t=e.changedTouches[0];if(Math.hypot(t.clientX-x,t.clientY-y)>12){lastTap=0;return}const now=performance.now();if(now-lastTap<320){setWide(false);setZoom(1);el.scrollTo(0,0);lastTap=0}else lastTap=now};
    el.addEventListener("touchstart",start,{passive:true});el.addEventListener("touchmove",move,{passive:false});el.addEventListener("touchend",end,{passive:true});
    return()=>{el.removeEventListener("touchstart",start);el.removeEventListener("touchmove",move);el.removeEventListener("touchend",end)};
  },[identity]); // zoom is read from the ref below to avoid detaching a live pinch.
  const width=(wide?size.width:Math.min(size.width,size.height*ratio))*zoom,height=width/ratio;
  const controls='grid size-8 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-ink/8 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand disabled:opacity-40';
  const mode='h-8 shrink-0 whitespace-nowrap rounded-full px-2.5 text-xs font-medium text-ink-2 hover:bg-ink/8 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand aria-pressed:bg-brand-wash aria-pressed:text-brand-ink';
  return <div onPointerMove={reveal} onPointerDown={reveal} onFocusCapture={reveal} onKeyDown={reveal} className="relative flex h-full min-h-0 w-full flex-col bg-[var(--sv-stage-bg,#000)]" data-local-presentation>
    <div ref={viewport} onDoubleClick={()=>{setWide(false);setZoom(1);viewport.current?.scrollTo(0,0)}} data-presentation-scroll className="min-h-0 min-w-0 flex-1 overflow-auto overscroll-contain [touch-action:pan-x_pan-y]" style={{scrollbarWidth:'thin'}}>
      <div className="grid min-h-full min-w-full place-items-center" style={{width:Math.max(size.width,width),height:Math.max(size.height,height)}}>
        <div ref={body} data-presentation-content className="relative shrink-0 overflow-hidden" style={{width,height}}>{children}</div>
      </div>
    </div>
    <div ref={toolbar} data-controls-visible={controlsVisible?"true":"false"} onBlurCapture={reveal} className="sv-presentation-toolbar" data-presentation-control-rail>
      <div className="sv-slide-row">
        {tools}
        <button ref={opener} type="button" aria-label="More presentation options" aria-expanded={more} onClick={()=>setMore(v=>!v)} className="sv-more"><Ellipsis size={19}/></button>
        {onStop&&<button type="button" aria-label="Stop presenting" className="sv-stop" onClick={onStop}><ScreenShareOff size={16}/>Stop</button>}
      </div>
      <div hidden={!more} className="sv-slide-options" role="group" aria-label="Presentation options">
      <div className="flex max-w-full items-center gap-0.5 overflow-x-auto rounded-full border border-line bg-[var(--sv-stage-surface,#000)] p-0.5 text-ink [scrollbar-width:none]" role="group" aria-label="Presentation viewing controls">
      <button type="button" aria-pressed={!wide&&zoom===1} title="Fit the whole page" onClick={()=>{setWide(false);setZoom(1);viewport.current?.scrollTo(0,0);}} className={mode}>Fit page</button>
      <button type="button" aria-pressed={wide&&zoom===1} title="Fill the available width" onClick={()=>{setWide(true);setZoom(1);viewport.current?.scrollTo(0,0);}} className={mode}>Full width</button>
      <span aria-hidden="true" className="mx-0.5 h-4 w-px shrink-0 bg-line"/>
      <button type="button" aria-label="Decrease viewing zoom" title="Zoom out" disabled={zoom<=1} onClick={()=>setZoom(v=>Math.max(1,v-.25))} className={controls}><ZoomOut size={15}/></button>
      <span className="min-w-9 shrink-0 text-center font-mono text-[11px] tabular-nums text-ink-2" aria-live="polite">{Math.round(zoom*100)}%</span>
      <button type="button" aria-label="Increase viewing zoom" title="Zoom in" disabled={zoom>=3} onClick={()=>setZoom(v=>Math.min(3,v+.25))} className={controls}><ZoomIn size={15}/></button>
      <span aria-hidden="true" className="mx-0.5 h-4 w-px shrink-0 bg-line"/>
      <button type="button" aria-label={immersive?'Exit immersive presentation':'Expand presentation'} aria-pressed={immersive} title={immersive?'Exit expanded view':'Expand presentation'} onClick={()=>setImmersive(v=>!v)} className={controls}>{immersive?<Minimize2 size={16}/>:<Maximize2 size={16}/>}</button>
      </div>
      {actions&&<div className="flex max-w-full min-w-0 shrink-0 flex-wrap items-center justify-center gap-1">{actions}</div>}
      {ownActions}
      </div>
    </div>
  </div>;
}
