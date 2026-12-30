/**
 * Present a file from a phone: PDF, PowerPoint, Word or photos.
 *
 * Phone browsers can't share their screen (no getDisplayMedia on iPhone; on Android it exists
 * but always fails), so a speaker on a phone had no way to present. Here the file is drawn,
 * page by page, onto a canvas, and the canvas's video is handed to the call as if it were a
 * shared screen: the kit asks navigator.mediaDevices.getDisplayMedia for a stream, and for that
 * one call we answer with ours. To everyone else it is an ordinary presentation, so pinning, the
 * stack, side by side and a host's Stop all work as they do for a screen.
 *
 * Everything is read on the phone: nothing is uploaded. PDF uses Mozilla's pdf.js; PowerPoint
 * PptxViewJS (draws slides on a canvas); Word docx-preview (lays the document out as HTML), then
 * html-to-image to turn each page into a picture. The libraries load only when someone presents.
 * Old .ppt and .doc files can't be read in a browser: the sheet asks for .pptx, .docx or PDF.
 */
import { useEffect, useState } from "react";
import type { useRealtimeKitClient } from "@cloudflare/realtimekit-react";

type Meeting = NonNullable<ReturnType<typeof useRealtimeKitClient>[0]>;

export type DocKind = "pdf" | "pptx" | "docx" | "image";

/** A file, as numbered pages that can each be drawn onto a canvas. */
export type Deck = {
  count: number;
  dimensions: (i: number) => Promise<{width:number;height:number}>;
  /** Draws page i (0-based) to fit inside w by h on ctx, centred. */
  draw: (i: number, ctx: CanvasRenderingContext2D, w: number, h: number) => Promise<void>;
  thumbnail?: (i: number, ctx: CanvasRenderingContext2D, w: number, h: number) => Promise<void>;
  destroy?: () => void;
};

export type DocShow = {
  status: "idle" | "loading" | "presenting";
  busy: boolean;
  name: string;
  kind: DocKind | null;
  page: number;
  count: number;
  error: string;
  revision: number;
};

const IDLE: DocShow = { status: "idle", busy: false, name: "", kind: null, page: 0, count: 0, error: "", revision: 0 };

/** Preserve native page aspect; never bake a portrait into a 16:9 letterbox.
 * Cap long side and pixel count to keep mobile memory and encoder usage bounded. */
const W = 1920, H = 1080;
const ground = () => getComputedStyle(document.querySelector('[data-stage-usable]') ?? document.documentElement).getPropertyValue('--sv-stage-bg').trim() || '#000';
export function streamSize(width:number,height:number) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return {width:W,height:H};
  const scale=Math.min(1920/width,1920/height,Math.sqrt(2073600/(width*height)));
  return {width:Math.max(2,Math.round(width*scale/2)*2),height:Math.max(2,Math.round(height*scale/2)*2)};
}
/* ------------------------------------------------------------------ store */

let state: DocShow = IDLE;
const listeners = new Set<(s: DocShow) => void>();
const set = (patch: Partial<DocShow>) => {
  state = { ...state, ...patch };
  listeners.forEach((f) => f(state));
};

export function useDocShow() {
  const [s, setS] = useState(state);
  useEffect(() => {
    listeners.add(setS);
    setS(state);
    return () => void listeners.delete(setS);
  }, []);
  return s;
}

/* ------------------------------------------------------------- capability */

/**
 * Whether this device can really share its screen. Phones and tablets can't, even where the
 * browser has the function (Android Chrome rejects every call), so they present a file instead.
 */
export function canShareScreen() {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  const uaMobile = (navigator as Navigator & { userAgentData?: { mobile?: boolean } }).userAgentData?.mobile;
  // iPadOS reports itself as a Mac; a Mac has no touch points.
  const iPad = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
  const mobile = uaMobile ?? (/Android|iPhone|iPad|iPod|Mobile/i.test(ua) || iPad);
  return !!navigator.mediaDevices && "getDisplayMedia" in navigator.mediaDevices && !mobile && !iPad;
}

/** What a file is, from its name and type; null for anything we can't present. */
export function kindOf(file: File): DocKind | "old" | null {
  const n = file.name.toLowerCase();
  if (n.endsWith(".pdf") || file.type === "application/pdf") return "pdf";
  if (n.endsWith(".pptx") || n.endsWith(".ppsx")) return "pptx";
  if (n.endsWith(".docx")) return "docx";
  if (n.endsWith(".ppt") || n.endsWith(".pps") || n.endsWith(".doc")) return "old";
  if (file.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|bmp|avif|heic|heif)$/i.test(n)) return "image";
  return null;
}

/* ---------------------------------------------------------------- readers */

/** Draws src to fit inside w by h on ctx, centred, over the dark ground. */
function fit(ctx: CanvasRenderingContext2D, src: CanvasImageSource & { width: number; height: number }, w: number, h: number) {
  ctx.fillStyle = ground();
  ctx.fillRect(0, 0, w, h);
  const s = Math.min(w / src.width, h / src.height);
  const dw = Math.round(src.width * s);
  const dh = Math.round(src.height * s);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, Math.round((w - dw) / 2), Math.round((h - dh) / 2), dw, dh);
}

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
};

async function readPdf(file: File): Promise<Deck> {
  const pdfjs = await import("pdfjs-dist");
  const worker = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const loading = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await loading.promise.catch(async e=>{await loading.destroy().catch(()=>{});throw e;});
  const cache = new Map<number, HTMLCanvasElement>();
  return {
    count: doc.numPages,
    async dimensions(i) { const p = await doc.getPage(i+1); return p.getViewport({scale:1}); },
    async draw(i, ctx, w, h) {
      let c = cache.get(i);
      if (!c) {
        const page = await doc.getPage(i + 1);
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: Math.min(w / base.width, h / base.height) });
        c = canvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
        const g = c.getContext("2d")!;
        g.fillStyle = "#fff";
        g.fillRect(0, 0, c.width, c.height);
        await page.render({ canvas: c, canvasContext: g, viewport }).promise;
        cache.set(i, c);
        if (cache.size > 2) { const key = cache.keys().next().value!; const old = cache.get(key); cache.delete(key); if(old) {old.width=0;old.height=0;} }
      }
      fit(ctx, c, w, h);
    },
    async thumbnail(i, ctx, w, h) {
      const cached = cache.get(i);
      if (cached) { fit(ctx, cached, w, h); return; }
      const page = await doc.getPage(i + 1);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(w / base.width, h / base.height) });
      const c = canvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
      try { await page.render({ canvas:c, canvasContext:c.getContext("2d")!, viewport, background:"#fff" }).promise; fit(ctx,c,w,h); }
      finally { c.width=0; c.height=0; }
    },
    destroy: () => { for(const c of cache.values()){c.width=0;c.height=0;} cache.clear(); void doc.loadingTask.destroy(); },
  };
}

async function readPptx(file: File): Promise<Deck> {
  const [{ PPTXViewer }, {default: JSZip}] = await Promise.all([import("pptxviewjs"),import("jszip")]);
  const bytes=await file.arrayBuffer();
  const zip=await JSZip.loadAsync(bytes);
  const xml=await zip.file('ppt/presentation.xml')?.async('text');
  const size=xml && new DOMParser().parseFromString(xml,'application/xml').getElementsByTagNameNS('*','sldSz')[0];
  const native={width:Number(size && size.getAttribute('cx'))||W,height:Number(size && size.getAttribute('cy'))||H};
  const dims=streamSize(native.width,native.height);
  const c=canvas(dims.width,dims.height);
  const viewer = new PPTXViewer({canvas:c,slideSizeMode:"fit",backgroundColor:ground()});
  try { await viewer.loadFile(bytes); } catch(e){viewer.destroy();c.width=0;c.height=0;throw e;}
  return {
    count:viewer.getSlideCount(), dimensions:async()=>native,
    async draw(i,ctx,w,h) {await viewer.renderSlide(i,c,{quality:"high"});fit(ctx,c,w,h);},
    destroy:()=>{viewer.destroy();c.width=0;c.height=0;},
  };
}
/**
 * Word lays out as one long flow, broken only where the document breaks a page or section, so
 * each section is cut into page-sized pieces (its own page height, from docx-preview).
 */
async function readDocx(file: File): Promise<Deck> {
  const [{ renderAsync }, { toCanvas }] = await Promise.all([import("docx-preview"), import("html-to-image")]);
  const host = document.createElement("div");
  // Laid out off screen, at its real width, so pages measure true.
  host.style.cssText = "position:fixed;left:-20000px;top:0;width:1000px;pointer-events:none";
  document.body.append(host);
  try { await renderAsync(file, host, undefined, { inWrapper: true, breakPages: true, ignoreLastRenderedPageBreak: false, renderHeaders: true, renderFooters: true }); } catch(e){host.remove();throw e;}
  const sections = [...host.querySelectorAll<HTMLElement>("section.docx")];
  if (!sections.length) {host.remove();throw new Error("empty");}
  // One entry per screen page: which section, and how far down it.
  const pages: { section: HTMLElement; top: number; height: number }[] = [];
  for (const section of sections) {
    const width = section.offsetWidth;
    const pageH = parseFloat(getComputedStyle(section).minHeight) || width * 1.294;
    const total = Math.max(section.scrollHeight, pageH);
    for (let top = 0; top < total - 4; top += pageH) pages.push({ section, top, height: pageH });
  }
  let last:{section:HTMLElement;image:HTMLCanvasElement}|null=null;
  const shot=async(s:HTMLElement)=>{
    if(last?.section===s)return last.image;
    if(last){last.image.width=0;last.image.height=0;last=null;}
    const ratio=Math.min(2,4096/Math.max(s.offsetWidth,s.scrollHeight));
    const image=await toCanvas(s,{pixelRatio:ratio,backgroundColor:'#fff',skipFonts:true});last={section:s,image};return image;
  };
  return {
    count:pages.length,
    async dimensions(i){const p=pages[i];return {width:p.section.offsetWidth,height:p.height};},
    async draw(i,ctx,w,h){const p=pages[i],full=await shot(p.section),scale=full.width/p.section.offsetWidth;
      const c=canvas(full.width,Math.round(p.height*scale)),g=c.getContext('2d')!;
      g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(full,0,-Math.round(p.top*scale));fit(ctx,c,w,h);c.width=0;c.height=0;
    },
    destroy:()=>{host.remove();if(last){last.image.width=0;last.image.height=0;last=null;}},
  };
}

async function readImages(files:File[]):Promise<Deck>{
  let image:ImageBitmap|null=null,index=-1;
  const load=async(i:number)=>{if(image&&index===i)return image;image?.close();image=null;index=-1;
    const raw=await createImageBitmap(files[i]);try{const {width,height}=streamSize(raw.width,raw.height),c=canvas(width,height);c.getContext('2d')!.drawImage(raw,0,0,width,height);image=await createImageBitmap(c);c.width=0;c.height=0;index=i;return image;}finally{raw.close();}};
  await load(0);
  return {count:files.length,dimensions:load,async draw(i,ctx,w,h){fit(ctx,await load(i),w,h);},destroy:()=>{image?.close();image=null;}};
}
/* ---------------------------------------------------------------- session */
// Each tab/participant owns its own local stream; no room-global document state or upload.
type Session={meeting:Meeting;deck:Deck;out:HTMLCanvasElement;shown:HTMLCanvasElement;stream:MediaStream|null;tick:ReturnType<typeof setInterval>|null;detach:()=>void;live:boolean;queue:Promise<void>;requested:number;thumbnails:Map<number,string>;revision:number};
let session:Session|null=null;
let generation=0;
let starting=false;
let revision=0;
const permitted=(m:Meeting)=>m.self.permissions.canProduceScreenshare==="ALLOWED"&&!['OFF_STAGE','REQUESTED_TO_JOIN_STAGE'].includes(String(m.stage?.status??'ON_STAGE'));
const ERRORS={old:"This is an older Office file. Save it as .pptx or .docx (or PDF), then try again.",none:"That file can't be presented. Choose a PDF, PowerPoint (.pptx), Word (.docx) or photos.",many:"Choose one PDF, PowerPoint or Word file at a time. Several files work for photos.",empty:"That file has no pages to show.",read:"That file couldn't be opened. If it's protected or damaged, try saving it as PDF.",share:"Presenting didn't start. Check that you're on stage, then try again."};
function dispose(s:Session){
  s.live=false;s.thumbnails.clear();s.detach();if(s.tick)clearInterval(s.tick);s.tick=null;s.stream?.getTracks().forEach(t=>t.stop());s.stream=null;
  // In-flight rendering may still be using a deck. Destroy it only when its draw settles.
  void s.queue.catch(()=>{}).then(()=>{s.deck.destroy?.();s.out.width=0;s.out.height=0;s.shown.width=0;s.shown.height=0;});
  if(session===s){session=null;set(IDLE);}
}
function invalidate(m:Meeting){generation++;if(session?.meeting===m)dispose(session);else if(state.status==='loading')set(IDLE);}
export function useDocSession(meeting:Meeting){
  useEffect(()=>{
    const end=()=>invalidate(meeting);
    meeting.self.on('roomLeft',end);
    const stage=meeting.stage as unknown as {on:(name:string,f:()=>void)=>void;removeListener:(name:string,f:()=>void)=>void}|undefined;
    const check=()=>{if(!permitted(meeting)&&session?.meeting===meeting)void stopDocPresentation(meeting);};
    stage?.on('stageStatusUpdate',check);meeting.self.permissions.on('permissionsUpdate',check);
    return ()=>{meeting.self.removeListener('roomLeft',end);stage?.removeListener('stageStatusUpdate',check);meeting.self.permissions.removeListener('permissionsUpdate',check);end();};
  },[meeting]);
}
export async function stopDocPresentation(meeting:Meeting){
  const s=session?.meeting===meeting?session:null;
  invalidate(meeting);
  if(s&&meeting.self.screenShareEnabled)await meeting.self.disableScreenShare().catch(()=>{});
}
export async function openLocalDeck(files:File[]):Promise<Deck>{
  const kind=files[0] && kindOf(files[0]);
  if(!kind || kind==='old'||files.length>30||files.reduce((n,f)=>n+f.size,0)>100*1024*1024||
    (files.length>1&&!files.every(f=>kindOf(f)==='image')))throw Error('Unsupported presentation');
  return kind==='pdf'?readPdf(files[0]):kind==='pptx'?readPptx(files[0]):kind==='docx'?readDocx(files[0]):readImages(files);
}
export async function renderPage(deck:Deck,i:number,strict=false){
  let d:{width:number;height:number};try{d=await deck.dimensions(i);}catch{d={width:W,height:H};}const {width,height}=streamSize(d.width,d.height),c=canvas(width,height),g=c.getContext('2d')!;
  try{await deck.draw(i,g,width,height);}catch(e){if(strict)throw e;g.fillStyle=ground();g.fillRect(0,0,width,height);g.fillStyle='#eee';g.font='500 30px system-ui';g.textAlign='center';g.fillText(`Page ${i+1} couldn't be shown`,width/2,height/2,Math.max(1,width-30));}
  return c;
}
function publishFrame(s:Session,c:HTMLCanvasElement){
  if(!s.live)return;
  const old=s.shown;s.shown=c;
  // Resize the captured canvas to the actual page. Canvas capture exposes new dimensions to WebRTC.
  if(s.out.width!==c.width||s.out.height!==c.height){s.out.width=c.width;s.out.height=c.height;}
  s.out.getContext('2d')!.drawImage(c,0,0);
  (s.stream?.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack|undefined)?.requestFrame?.();
  if(old!==c){old.width=0;old.height=0;}
}
function show(s:Session,i:number){
  const d=s.deck;s.requested=i;
  s.queue=s.queue.catch(()=>{}).then(async()=>{
    if(!s.live||!permitted(s.meeting)||s.deck!==d||s.requested!==i)return;
    const next=await renderPage(d,i);
    if(!s.live||!permitted(s.meeting)||s.deck!==d||s.requested!==i){next.width=0;next.height=0;return;}
    publishFrame(s,next);set({page:i});
  });return s.queue;
}
export async function presentFiles(meeting:Meeting,files:File[]):Promise<boolean>{
  if(!files.length||starting||!permitted(meeting))return false;
  const kinds=files.map(kindOf),kind=kinds[0],images=kinds.every(k=>k==='image');
  const fail=(error:string)=>{set({error,busy:false,status:session?'presenting':'idle'});return false;};
  if(kinds.includes('old'))return fail(ERRORS.old);
  if(files.length>1&&!images)return fail(ERRORS.many);
  if(!kind||kind==='old')return fail(ERRORS.none);
  if(files.length>30||files.reduce((n,f)=>n+f.size,0)>100*1024*1024)return fail('Choose at most 30 photos or a file smaller than 100 MB.');
  const token=++generation;starting=true;let next:Deck|null=null;let first:HTMLCanvasElement|null=null;
  const current=()=>token===generation&&permitted(meeting);
  set({busy:true,status:session?'presenting':'loading',error:''});
  try{
    next=await openLocalDeck(files);
    if(!next.count)throw new Error('empty');if(!current())return false;
    first=await renderPage(next,0);if(!current())return false;
    const name=images&&files.length>1?`${files.length} photos`:files[0].name;
    const old=session?.meeting===meeting?session:null;
    if(old){await old.queue.catch(()=>{});if(!current()||!old.live)return false;old.deck.destroy?.();old.deck=next;next=null;old.requested=0;old.thumbnails.clear();old.revision=++revision;publishFrame(old,first);first=null;set({name,kind,count:old.deck.count,page:0,revision:old.revision,status:'presenting',busy:false,error:''});return true;}
    if(meeting.self.screenShareEnabled){await meeting.self.disableScreenShare();if(!current())return false;}
    const out=canvas(first.width,first.height),s:Session={meeting,deck:next,out,shown:first,stream:null,tick:null,detach:()=>{},live:true,queue:Promise.resolve(),requested:0,thumbnails:new Map(),revision:++revision};next=null;first=null;session=s;
    publishFrame(s,s.shown);
    if(typeof out.captureStream!=='function')throw new Error('share');
    const stream=out.captureStream(15);s.stream=stream;const track=stream.getVideoTracks()[0];if(!track)throw new Error('share');track.contentHint='detail';
    s.tick=setInterval(()=>{if(s.live){s.out.getContext('2d')!.drawImage(s.shown,0,0);(track as CanvasCaptureMediaStreamTrack).requestFrame?.();}},500);
    const md=navigator.mediaDevices as Omit<MediaDevices,'getDisplayMedia'>&{getDisplayMedia?:(o?:DisplayMediaStreamOptions)=>Promise<MediaStream>};
    const own=Object.prototype.hasOwnProperty.call(md,'getDisplayMedia'),before=md.getDisplayMedia;const replacement=async()=>stream;
    md.getDisplayMedia=replacement;
    try{await meeting.self.enableScreenShare();if(!current()||!s.live||!meeting.self.screenShareEnabled){if(meeting.self.screenShareEnabled)await meeting.self.disableScreenShare().catch(()=>{});throw new Error('share');}}
    finally{if(md.getDisplayMedia===replacement){if(own)md.getDisplayMedia=before;else delete md.getDisplayMedia;}}
    const ended=({screenShareEnabled}:{screenShareEnabled:boolean})=>{if(!screenShareEnabled&&s.live){generation++;dispose(s);}};
    const trackEnd=()=>{if(s.live)void stopDocPresentation(meeting);};
    meeting.self.on('screenShareUpdate',ended);track.addEventListener('ended',trackEnd);
    s.detach=()=>{meeting.self.removeListener('screenShareUpdate',ended);track.removeEventListener('ended',trackEnd);};
    set({name,kind,count:s.deck.count,page:0,revision:s.revision,status:'presenting',busy:false,error:''});return true;
  }catch(e){if(session?.meeting===meeting&&state.status!=='presenting'){dispose(session);if(meeting.self.screenShareEnabled)await meeting.self.disableScreenShare().catch(()=>{});}return token===generation?fail(e instanceof Error&&e.message==='empty'?ERRORS.empty:e instanceof Error&&e.message==='share'?ERRORS.share:ERRORS.read):false;}
  finally{starting=false;next?.destroy?.();if(first){first.width=0;first.height=0;}if(token===generation&&state.busy)set({busy:false});}
}
export const goToPage=(i:number)=>{const s=session;if(!s?.live||!permitted(s.meeting)||state.status!=='presenting'||state.busy||!Number.isFinite(i))return;const p=Math.max(0,Math.min(s.deck.count-1,Math.trunc(i)));if(p!==s.requested)void show(s,p);};
export const nextPage=()=>goToPage((session?.requested??state.page)+1);
export const prevPage=()=>goToPage((session?.requested??state.page)-1);
export const clearDocError=()=>set({error:''});
/** Genuine local previews. Render one at a time through the deck's existing renderer so
 * thumbnail work cannot race the shared PPTX canvas or Word/image cache. UI only requests
 * a visible batch while the navigator is open; an aborted request never starts new work.
 * JPEG data is bounded, purely in memory, and cleared on swap/stop. */
export function getPageThumbnail(index:number, deckRevision:number, signal:AbortSignal):Promise<string|null> {
  const s=session;
  if(!s?.live||s.revision!==deckRevision||state.busy||!permitted(s.meeting)||signal.aborted||index<0||index>=s.deck.count) return Promise.resolve(null);
  const cached=s.thumbnails.get(index);
  if(cached) return Promise.resolve(cached);
  const d=s.deck;
  const current=()=>s.live&&session===s&&s.deck===d&&s.revision===deckRevision&&!state.busy&&permitted(s.meeting)&&!signal.aborted;
  const task=s.queue.catch(()=>{}).then(async()=>{
    if(!current())return null;
    const c=canvas(240,150);
    try {
      const g=c.getContext('2d')!;
      if(index===state.page)fit(g,s.shown,c.width,c.height);
      else if(d.thumbnail)await d.thumbnail(index,g,c.width,c.height);
      else await d.draw(index,g,c.width,c.height);
      if(!current())return null;
      const url=c.toDataURL('image/jpeg',0.82);
      s.thumbnails.set(index,url);
      if(s.thumbnails.size>36)s.thumbnails.delete(s.thumbnails.keys().next().value!);
      return url;
    }catch{return null;}
    finally{c.width=0;c.height=0;}
  });
  s.queue=task.then(()=>{});
  return task;
}
