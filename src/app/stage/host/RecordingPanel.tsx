import { useEffect, useRef, useState } from "react";
import type { useRealtimeKitClient } from "@cloudflare/realtimekit-react";
import { Circle, Download, Loader2, Square } from "lucide-react";
import { usePost, useTokenGetter } from "@/app/api";

type Meeting = NonNullable<ReturnType<typeof useRealtimeKitClient>[0]>;
type State = Meeting["recording"]["recordingState"];
type Post = <T>(path:string,body:unknown)=>Promise<T>;
type Recordings = {recordings:{id:string;status:string;startedAt:string|null;stoppedAt:string|null;expiresAt:string|null;size:number|null;downloadable:boolean}[]};
const button = "inline-flex min-h-9 items-center justify-center gap-2 rounded-xl border border-line px-3 py-2 text-[13px] font-medium hover:bg-sunken focus-visible:outline-2 focus-visible:outline-[var(--sv-stage-accent)] disabled:opacity-50";
function useRecordingState(meeting:Meeting){
  const [state,setState]=useState<State>(()=>meeting.recording.recordingState);
  useEffect(()=>{
    const update=()=>setState(meeting.recording.recordingState);
    meeting.recording.addListener("recordingUpdate",update);
    update();
    return ()=>{meeting.recording.removeListener("recordingUpdate",update);};
  },[meeting]);
  return state;
}
const stateCopy:Record<string,string>={STARTING:"Starting recording",RECORDING:"Recording",PAUSED:"Recording paused",STOPPING:"Finishing recording"};
export function RecordingNotice({meeting}:{meeting:Meeting}){
  const state=useRecordingState(meeting);
  if(!stateCopy[state])return null;
  return <span role="status" aria-live="polite" className="flex shrink-0 items-center gap-1 rounded-full bg-red-500/15 px-2 py-1 text-xs font-semibold text-red-400" title={stateCopy[state]}><Circle className="size-2 fill-current" aria-hidden="true"/><span className="max-sm:hidden">{stateCopy[state]}</span><span className="sm:hidden" aria-hidden="true">REC</span><span className="sr-only sm:hidden">{stateCopy[state]}</span></span>;
}
/** The provider assigns the same preset to a host and a delegated co-host.
 * Recheck live permissions at the point of action, not only on render. */
export function mayRecord(self:Pick<Meeting["self"],"presetName"|"permissions">) {
  return self.presetName==="sv_stage_host" && self.permissions.canRecord===true && self.permissions.kickParticipant===true;
}
export function RecordingPanel({meeting,room,post,devGuest}:{meeting:Meeting;room:string;post:Post;devGuest?:string}){
  const state=useRecordingState(meeting);
  const [confirm,setConfirm]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const lock=useRef(false);
  const [,refreshPermission]=useState(0);
  useEffect(()=>{const update=()=>refreshPermission(n=>n+1);meeting.self.permissions.on("permissionsUpdate",update);return()=>{meeting.self.permissions.off("permissionsUpdate",update);};},[meeting]);
  const permitted=mayRecord(meeting.self);
  useEffect(()=>{if(state!=="IDLE"||!permitted)setConfirm(false);},[state,permitted]);
  async function change(start:boolean){
    if(lock.current||!mayRecord(meeting.self)||(start&&(!confirm||meeting.recording.recordingState!=="IDLE")))return;
    lock.current=true;setBusy(true);setError("");setConfirm(false);
    try{if(start)await meeting.recording.start({allowMultiple:false});else await meeting.recording.stop();}
    catch{setError(start?"Recording could not be started. Check your recording permissions or try again.":"Recording could not be stopped. Please try again.");}
    finally{lock.current=false;setBusy(false);}
  }
  return <section className="space-y-2 rounded-2xl border border-line p-3 text-[13px]" aria-label="Meeting recording">
    <div className="flex items-center justify-between gap-2"><span className="font-semibold">Recording</span><span role="status" className={state==="IDLE"?"text-ink-3":"text-red-400"}>{stateCopy[state]??"Off"}</span></div>
    {permitted&&state==="IDLE"&&!confirm&&<button type="button" className={button+" w-full"} disabled={busy} onClick={()=>setConfirm(true)}><Circle className="size-4"/> Start recording</button>}
    {permitted&&confirm&&<div className="space-y-2 rounded-xl bg-sunken p-3"><p className="font-medium">Record this meeting?</p><p className="text-xs text-ink-2">Tell participants before recording. Meeting audio, video and shared content may be captured. Cloudflare includes 100 export minutes per month across the account; additional usage may be billed. Recordings are normally retained for 7 days; download before expiry.</p><div className="flex gap-2"><button type="button" className={button+" flex-1"} onClick={()=>setConfirm(false)}>Cancel</button><button type="button" className={button+" flex-1 border-red-500/60 text-red-400"} onClick={()=>void change(true)}>Start recording</button></div></div>}
    {permitted&&(state==="RECORDING"||state==="PAUSED")&&<button type="button" className={button+" w-full"} disabled={busy} onClick={()=>void change(false)}><Square className="size-4"/> Stop recording</button>}
    {error&&<p role="alert" className="text-xs text-red-400">{error}</p>}
    <RecordingArchiveLauncher room={room} post={post} devGuest={devGuest}/>
  </section>;
}
function formatWhen(s:string|null){return s?new Date(s).toLocaleString(): "Time unavailable";}
const maxBlob=150*1024*1024;
type SavePicker=(options:{suggestedName:string})=>Promise<{createWritable:()=>Promise<WritableStream<Uint8Array>>}>;
async function readLimited(res:Response){
  const reader=res.body?.getReader();if(!reader)throw Error("No recording data was received.");
  const parts:Uint8Array<ArrayBuffer>[]=[];let total=0;
  try{for(;;){const {value,done}=await reader.read();if(done)break;total+=value.byteLength;if(total>maxBlob)throw Error("This recording is too large for this browser. Open in desktop Chrome or Brave to save it.");parts.push(new Uint8Array(value));}}
  finally{await reader.cancel().catch(()=>{});}
  return new Blob(parts,{type:"video/mp4"});
}
export function RecordingArchiveLauncher({room,post,devGuest}:{room:string;post?:Post;devGuest?:string}){
  const defaultPost=usePost(),token=useTokenGetter();
  const load=post??defaultPost;
  const [open,setOpen]=useState(false);
  const [rows,setRows]=useState<Recordings["recordings"]|null>(null);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  const [saving,setSaving]=useState<string|null>(null);
  const sequence=useRef(0);
  async function refresh(){
    const request=++sequence.current;
    setRows(null);setError("");setLoading(true);
    try{const result=await load<Recordings>("/stage/recordings",{room,...(devGuest?{devGuest}:{})});if(sequence.current===request)setRows(result.recordings);}
    catch{if(sequence.current===request)setError("Recordings are unavailable or you do not have permission.");}
    finally{if(sequence.current===request)setLoading(false);}
  }
  function toggle(){if(open){sequence.current++;setOpen(false);setRows(null);setError("");}else{setOpen(true);void refresh();}}
  async function save(id:string){
    if(saving)return;
    setSaving(id);setError("");
    try{
      const picker=(window as Window & {showSaveFilePicker?:SavePicker}).showSaveFilePicker;
      let handle:Awaited<ReturnType<SavePicker>>|undefined;
      if(picker){try{handle=await picker.call(window,{suggestedName:`scholarvault-recording-${id}.mp4`});}catch(e){if(e instanceof DOMException&&e.name==="AbortError")return;if(!(e instanceof DOMException&&e.name==="SecurityError"))throw e;}}
      const auth=await token();
      const res=await fetch("/api/stage/recording-download",{method:"POST",headers:{"Content-Type":"application/json",...(auth?{Authorization:`Bearer ${auth}`}:{})},body:JSON.stringify({room,recording:id,...(devGuest?{devGuest}:{})})});
      if(!res.ok)throw Error("Recording is unavailable, expired, or no longer authorized.");
      if(handle&&res.body){await res.body.pipeTo(await handle.createWritable());}
      else{
        if(Number(res.headers.get("Content-Length"))>maxBlob){await res.body?.cancel();throw Error("This recording is too large for this browser. Use desktop Chrome or Brave.");}
        const url=URL.createObjectURL(await readLimited(res));const anchor=document.createElement("a");anchor.href=url;anchor.download=`scholarvault-recording-${id}.mp4`;anchor.click();setTimeout(()=>URL.revokeObjectURL(url),60_000);
      }
    }catch(e){setError(e instanceof Error?e.message:"Could not save recording.");}
    finally{setSaving(null);}
  }
  return <div className="space-y-2"><button type="button" aria-expanded={open} className={button+" w-full"} onClick={toggle}><Download className="size-4"/> {open?"Hide recordings":"View recordings"}</button>
  {open&&<div className="space-y-2 rounded-xl border border-line p-3 text-[13px]"><p className="text-xs text-ink-2">Private to room hosts. Provider copies are normally retained for 7 days, not permanently archived. Latest 50 recordings.</p><button type="button" className={button} disabled={loading} onClick={()=>void refresh()}>{loading?<><Loader2 className="size-4 animate-spin"/> Checking</>:"Refresh"}</button>
    {error&&<p role="alert" className="text-xs text-red-400">{error}</p>}
    {rows?.length===0&&<p className="text-xs text-ink-3">No recordings found for this room.</p>}
    {rows?.map(r=><div key={r.id} className="space-y-1 rounded-xl border border-line p-2"><p className="font-medium">{formatWhen(r.startedAt)}</p><p className="text-xs text-ink-2">{({INVOKED:"Starting",RECORDING:"Recording",PAUSED:"Paused",UPLOADING:"Processing",UPLOADED:r.downloadable?"Ready":"Download unavailable",ERRORED:"Failed"} as Record<string,string>)[r.status]??"Unknown status"}{r.size? ` · ${Math.round(r.size/1024/1024)} MB`:""}</p>{r.expiresAt&&<p className="text-xs text-ink-3">Link expires {formatWhen(r.expiresAt)}</p>}{r.downloadable&&<button type="button" disabled={!!saving} className={button+" w-full"} onClick={()=>void save(r.id)}><Download className="size-4"/> {saving===r.id?"Saving…":"Download recording"}</button>}</div>)}
  </div>}</div>;
}
