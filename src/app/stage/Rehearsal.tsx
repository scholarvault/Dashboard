import {useEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {Circle,Download,Share2,Square,Trash2} from "lucide-react";
import {Button} from "@/components/ui/button";

const STUDIO_4K_MIME="video/mp4;codecs=vp9,opus";
export function studioSupports4K(){return typeof MediaRecorder!=="undefined"&&MediaRecorder.isTypeSupported(STUDIO_4K_MIME)}

type Camera={videoEnabled:boolean;audioEnabled:boolean;videoTrack?:MediaStreamTrack|null;audioTrack?:MediaStreamTrack|null};
export type StudioRecordingState={active:boolean;working:boolean;hasTake:boolean;time:number};
type StudioSlots={dock:HTMLElement|null;settings:HTMLElement|null;playback:HTMLElement|null;review:HTMLElement|null;notice:HTMLElement|null};
export function Rehearsal({self,onBusy,studio=false,blocked=false,studioSlots,onStudioState}:{studio?:boolean;blocked?:boolean;self:Camera;onBusy:(value:boolean)=>void;studioSlots?:StudioSlots;onStudioState?:(state:StudioRecordingState)=>void}){
 const picker=(window as Window&{showSaveFilePicker?:(options:{suggestedName:string})=>Promise<FileSystemFileHandle>}).showSaveFilePicker;
 const [temporary,allowTemporary]=useState(()=>studio&&typeof FileSystemFileHandle!=="undefined"&&"createWritable" in FileSystemFileHandle.prototype&&!!navigator.storage?.getDirectory);
 const temp=useRef<{folder:FileSystemDirectoryHandle;name:string}|null>(null);
 function clearTemporary(){
   const file=temp.current;temp.current=null;
   if(file)void file.folder.removeEntry(file.name).catch(()=>{});
 }
 const [disk,toDisk]=useState(false),[working,setWorking]=useState(false);
 const settings=self.videoTrack?.getSettings();
 const width=settings?.width??0,height=settings?.height??0;
 const bitrate=studio?(height>=2160?16000000:height>=1080?4800000:2400000):Math.min(42000000,Math.max(3000000,width*height*4));
 const rec=useRef<MediaRecorder|null>(null);
 const [active,startActive]=useState(false),[time,clock]=useState(0);
 const [take,setTake]=useState<{file:File;url:string}|null>(null);
 const [error,warn]=useState("");
 const [discard,ask]=useState(false);
 const [previewIssue,setPreviewIssue]=useState("");
 const hasTake=!!take;
 useEffect(()=>{onStudioState?.({active,working,hasTake,time})},[active,working,hasTake,time,onStudioState]);
 useEffect(()=>{
   if(!active&&!working&&(!hasTake||disk))return;
   const protect=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true};
   window.addEventListener("beforeunload",protect);
   return()=>window.removeEventListener("beforeunload",protect);
 },[active,working,hasTake,disk]);
 const alive=useRef(true);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;const r=rec.current;if(r&&r.state!=="inactive")r.stop();else if(!r)clearTemporary();};},[]);
 useEffect(()=>()=>{if(take)URL.revokeObjectURL(take.url)},[take]);
 useEffect(()=>{
   if(!active)return;
   const start=Date.now();
   const timer=setInterval(()=>{
     const elapsed=Math.floor((Date.now()-start)/1000);clock(elapsed);
     if((!disk&&!temporary&&elapsed>=900)||!self.videoEnabled||!self.audioEnabled)stop();
   },500);
   return ()=>clearInterval(timer);
 },[active,self.videoEnabled,self.audioEnabled,disk,temporary]);
 function stop(){const r=rec.current;if(r&&r.state!=="inactive")r.stop()}
 async function start(){
   if(working||rec.current)return;
   warn("");setPreviewIssue("");
   const v=self.videoTrack,a=self.audioTrack;
   if(!self.videoEnabled||!self.audioEnabled||!v||!a||[v,a].some(t=>!t.enabled||t.readyState!=="live"||t.muted)){
     warn("Turn on your camera and microphone in the green room first.");return;
   }
   setWorking(true);onBusy(true);
   let writer:FileSystemWritableFileStream|undefined;
   try{
     // A browser's generic MP4 selection can pick the hardware AVC encoder,
     // which has produced corrupt 4K screen recordings. Require explicit VP9
     // MP4 at 4K; do not silently accept an unverified encoder.
     const ultra=studio&&height>=2160;
     if(ultra&&!studioSupports4K())throw Error("4k");
     const mimeType=ultra?STUDIO_4K_MIME:["video/mp4","video/webm;codecs=vp8,opus","video/webm"].find(t=>MediaRecorder.isTypeSupported(t));
     const options:MediaRecorderOptions&{videoKeyFrameIntervalDuration?:number}={...(mimeType?{mimeType}:{}),videoBitsPerSecond:bitrate,audioBitsPerSecond:128000,...(ultra?{videoKeyFrameIntervalDuration:2000}:{})};
     const recorder=new MediaRecorder(new MediaStream([v,a]),options);
     const name="ScholarVault-talk-"+Date.now()+((mimeType||recorder.mimeType).includes("mp4")?".mp4":".webm");
     let handle=disk&&picker?await picker.call(window,{suggestedName:name}):null;
     if(!handle&&temporary){
       try{
         const folder=await navigator.storage.getDirectory();
         const space=await navigator.storage.estimate();
         if(space.quota && space.quota-(space.usage||0)<200000000)throw Error();
         handle=await folder.getFileHandle(name,{create:true});
         temp.current={folder,name};
       }catch{allowTemporary(false);throw Error("storage")}
     }
     if(handle){
       try{writer=await handle.createWritable()}catch{throw Error("storage")}
     }
     if(!alive.current){await writer?.abort();clearTemporary();return}
     const chunks:Blob[]=[];let bytes=0,failed=false,writes=Promise.resolve();
     const end=()=>{if(recorder.state!=="inactive")recorder.stop()};
     recorder.ondataavailable=e=>{
       if(!e.data.size||failed)return;
       bytes+=e.data.size;
       if(writer){
         writes=writes.then(async()=>{if(!failed)await writer!.write(e.data)}).catch(()=>{failed=true;end()});
       }else{
         chunks.push(e.data);
         if(bytes>=160000000){warn("Recording stopped at the device memory limit.");end()}
       }
     };
     recorder.onerror=()=>{if(alive.current)warn("Recording interrupted. Check the take before sharing.")};
     recorder.onstop=async()=>{
       for(const t of [v,a])t.removeEventListener("ended",end);
       if(alive.current){setWorking(true);startActive(false)}
       try{
         await writes;
         if(failed||!bytes)throw Error();
         await writer?.close();
         const type=(chunks[0]?.type||recorder.mimeType).split(";")[0];
         const file=handle?await handle.getFile():new File(chunks,name,{type});
         if(alive.current)setTake({file,url:URL.createObjectURL(file)});else clearTemporary();
       }catch{
         await writer?.abort().catch(()=>{});clearTemporary();
         if(alive.current)warn("Could not finish saving. Check the destination and available space.");
       }finally{
         rec.current=null;
         if(alive.current){setWorking(false);onBusy(false)}
       }
     };
     recorder.start(1000);rec.current=recorder;
     for(const t of [v,a])t.addEventListener("ended",end);
     setWorking(false);startActive(true);clock(0);
   }catch(e){
     await writer?.abort().catch(()=>{});clearTemporary();
     if(alive.current){
       setWorking(false);onBusy(false);
       if(e instanceof Error&&e.message==="4k")warn("4K recording is unavailable in this browser. Choose Full HD and try again.");
       else if(!disk&&temporary&&(temp.current||e instanceof Error&&e.message==="storage")){allowTemporary(false);warn("Temporary storage unavailable. Free some space or start again for a shorter recording.")}
       else if(!(e instanceof DOMException&&e.name==="AbortError"))warn("Could not start recording. Check device access or choose a different destination.");
     }
   }
 }
 if(studio&&studioSlots){
   const slots=studioSlots,available=typeof MediaRecorder!=="undefined";
   return <>
    {slots.dock&&createPortal(<button type="button" className={"record-dock-button record-dock-record"+(active?" is-recording":"")} disabled={!available||working||hasTake||(!active&&blocked)} onClick={active?stop:start} aria-label={active?"Stop and preview":"Start recording"} title={active?"Stop and preview":"Start recording"} aria-pressed={active}><span className="record-indicator" aria-hidden="true"/><span>{working?"Wait":active?"Stop":"Record"}</span></button>,slots.dock)}
    {slots.settings&&createPortal(<div className="record-storage-settings">
      {width>0&&<p className="record-muted">{width} × {height}{settings?.frameRate?" · "+Math.round(settings.frameRate)+" fps":""}</p>}
      {picker&&!active&&!take&&<label className="record-check"><input type="checkbox" checked={disk} disabled={working} onChange={e=>toDisk(e.target.checked)}/><span>Save directly to a file<span className="record-help">Recommended for longer talks.</span></span></label>}
      <p className="record-help">{disk?(take?"Recording saved to the file you chose.":"Choose a new file and keep this page open until saving finishes."):take?"Save your take before leaving this screen.":temporary?"Record to temporary device storage. Keep this tab open and save the video when you finish.":"Recording stays in memory. Limit: 160 MB or 15 minutes."}</p>
      {!disk&&!temporary&&!take&&width>0&&<p className="record-help">Estimated time at this quality: {Math.min(900,Math.floor(1280000000/(bitrate+128000)))} seconds. Actual time varies by encoder.</p>}
     </div>,slots.settings)}
    {slots.playback&&take&&createPortal(<video className="record-playback-video" src={take.url} controls playsInline onLoadedMetadata={e=>{const v=e.currentTarget;if(!v.videoWidth||!v.videoHeight)setPreviewIssue("The preview could not decode the video. Save the original before retaking.")}} onError={()=>setPreviewIssue("This browser could not play the recording. Save the original before retaking; check it in a local video player.")}/>,slots.playback)}
    {slots.review&&take&&createPortal(<div className="record-review">
      <div className="record-review-actions">
       <button type="button" className="record-plain-action" onClick={()=>{if(discard){setTake(null);clearTemporary()}ask(!discard)}}><Trash2/>{discard?"Confirm discard":"Retake"}</button>
       {navigator.canShare?.({files:[take.file]})&&<button type="button" className="record-plain-action" onClick={()=>void navigator.share({files:[take.file]}).catch(e=>{if(e.name!=="AbortError")warn("Save the file and share it from your device.")})}><Share2/>Share file</button>}
       <a className="record-save" href={take.url} download={take.file.name}><Download/>{disk?"Save another copy":"Save video"}</a>
      </div>
      <p className="record-help">{(take.file.size/1e6).toFixed(1)} MB · {take.file.name.split(".").pop()?.toUpperCase()} · {take.file.size>18000000?"Large file. Save it, upload to your Drive and send your organizer a private link.":"Save and attach to email, or share through your device."}</p>
     </div>,slots.review)}
    {slots.notice&&createPortal(<>{!available&&<p role="alert">Local recording is unavailable in this browser.</p>}{previewIssue&&<p role="alert">{previewIssue}</p>}{error&&<p role="alert">{error}</p>}{working&&<p role="status">{active?"Preparing the recording.":"Preparing or saving your video. Keep this page open."}</p>}</>,slots.notice)}
   </>;
 }
 if(typeof MediaRecorder==="undefined")return <p className="text-xs text-ink-2">Local recording is unavailable in this browser.</p>;
 return <section className={studio?"rounded-2xl border border-white/15 bg-white/5 p-4 [&_.text-ink-2]:text-white/70 [&_button]:text-white [&_button]:bg-white/10 [&_a]:bg-amber-200 [&_a]:text-black":"rounded-2xl border border-line bg-surface p-4"}>
   <div className="flex items-center justify-between gap-2"><b className="text-sm">{studio?"Stage recording":"Camera rehearsal"}</b><span className="text-xs text-ink-2">{active?"● "+Math.floor(time/60)+":"+String(time%60).padStart(2,"0"):"On this device"}</span></div>
   {width>0&&<p className="mt-2 font-mono text-xs text-ink-2">{width} × {height} {settings?.frameRate?" · "+Math.round(settings.frameRate)+" fps":""}</p>}
   {picker&&!active&&!take&&<label className="mt-2 flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" checked={disk} disabled={working} onChange={e=>toDisk(e.target.checked)}/>Record directly to a file · longer talks</label>}
   <p className="my-2 text-xs leading-relaxed text-ink-2">{disk?(take?"Recording saved to the file you chose.":"Choose a new file and keep this page open until saving finishes.") :take?"Save your take before leaving this screen.":temporary?"Record the stage and microphone to temporary device storage. Keep this tab open and save the file when you finish.":studio?"The video includes the stage above and your microphone. Keep this tab open. In-memory limit of 160 MB or 15 minutes.":"Only your camera and mic. Up to 15 minutes or about 160 MB. Higher resolutions reach the size limit sooner. Nothing uploads automatically."}</p>
   {!disk&&!temporary&&!take&&width>0&&<small className="mb-3 block text-ink-2">Estimated time at this quality · {Math.min(900,Math.floor(1280000000/(bitrate+128000)))} seconds. Actual time varies by encoder.</small>}
   {take?<><video className="mb-3 aspect-video w-full rounded-xl bg-black" src={take.url} controls playsInline onLoadedMetadata={e=>{const v=e.currentTarget;if(!v.videoWidth||!v.videoHeight)setPreviewIssue("The preview could not decode the video. Save the original before retaking.")}} onError={()=>setPreviewIssue("This browser could not play the recording. Save the original before retaking; check it in a local video player.")}/>
   {previewIssue&&<p role="alert" className="mb-2 text-sm text-bad">{previewIssue}</p>}
   <div className="flex flex-wrap gap-2"><Button size="sm" render={<a href={take.url} download={take.file.name}/> }><Download/>{disk?"Save another copy":"Save video"}</Button>
   {navigator.canShare?.({files:[take.file]})&&<Button size="sm" variant="outline" onClick={()=>void navigator.share({files:[take.file]}).catch(e=>{if(e.name!=="AbortError")warn("Save the file and share it from your device.")})}><Share2/>Share file</Button>}
   <Button size="sm" variant="ghost" onClick={()=>{if(discard){setTake(null);clearTemporary()}ask(!discard)}}><Trash2/>{discard?"Confirm discard":"Retake"}</Button></div>
   {studio&&<p className="mt-3 text-sm">{(take.file.size/1e6).toFixed(1)} MB · {take.file.name.split(".").pop()?.toUpperCase()} · {take.file.size>18000000?"Large file. Save it, upload to your Drive and send your organizer a private link.":"Save and attach to email, or share through your device."}</p>}</>:
   <Button size="sm" variant="outline" className={studio?"w-full !min-h-11 !bg-amber-200 !text-black":undefined} disabled={working||(!active&&blocked)} onClick={active?stop:start}>{working?"Please wait…":active?<><Square/>Stop and preview</>:<><Circle className="text-bad"/>{studio?"Start recording":"Record privately"}</>}</Button>}
   {error&&<p role="alert" className="mt-2 text-xs text-bad">{error}</p>}
 </section>;
}
