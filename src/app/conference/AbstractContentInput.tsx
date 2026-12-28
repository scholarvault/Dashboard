import { useEffect, useRef, useState } from "react";
import { GoogleDrivePicker } from "@/app/files/GoogleDrivePicker";
import { useQuery } from "@tanstack/react-query";
import { FileText, FolderOpen, Library, Upload, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useAccountScope, useTokenGetter, useGetBytes } from "@/app/api";
import type { RealVault } from "@/app/real/researcher";
import { validateAbstractAttachment } from "./abstract-attachment";

export type AbstractMethod = "paste" | "upload";
export const countAbstractWords = (text:string) => text.trim() ? text.trim().split(/\s+/u).length : 0;

export function extractedAbstract(text: string) {
  const normalized = text.replace(/\r\n?/g,"\n").trim();
  const heading = /(?:^|\n)\s*abstract\s*(?::|[—–-]|\n)\s*/i.exec(normalized);
  const start = heading ? normalized.slice(heading.index + heading[0].length) : normalized;
  const end = /(?:^|\n)\s*(?:key\s*words?|index terms|references|introduction)\s*(?::|[—–-]|\n)/i.exec(start);
  return (end ? start.slice(0,end.index) : start).trim();
}

export function useAbstractContent(text:string,setText:(text:string)=>void,initialMode:AbstractMethod="paste") {
  const [mode,setMode] = useState<AbstractMethod>(initialMode);
  const [file,setFile] = useState<File|null>(null);
  const [vaultId,setVaultId] = useState<string|null>(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const job = useRef(0);
  const pasted = useRef(initialMode==="paste"?text:"");
  function switchMode(next:AbstractMethod) {
    if (next === mode) return;
    ++job.current; setBusy(false);setError("");setFile(null);setVaultId(null);
    if(next==="upload"){pasted.current=text;setText("");}else setText(pasted.current);
    setMode(next);
  }
  function remove() { ++job.current; setFile(null);setVaultId(null);setBusy(false);setError("");setText(""); }
  function reset(){remove();pasted.current="";setMode("paste");}
  async function choose(next:File,sourceId:string|null=null) {
    const id=++job.current;
    setFile(null);setVaultId(null);setText("");setError("");
    const issue=validateAbstractAttachment(next);
    if(issue){setBusy(false);setError(issue);return;}
    setBusy(true);
    try {
      const {readAttachment}=await import("@/chat/attachments");
      const result=await readAttachment(next,{preserveLines:true});
      if(id!==job.current)return;
      const body=extractedAbstract(result.text);
      if(result.error||!body||result.truncated) {
        setError(result.truncated?"The document is too long to extract safely. Choose an abstract-only PDF or DOCX.":"We couldn't read the abstract. Choose a text-based PDF/DOCX, or use Paste abstract.");
        return;
      }
      setFile(next);setVaultId(sourceId);setText(body);
    } catch {if(id===job.current)setError("Couldn't read this document. Please choose another file.");}
    finally{if(id===job.current)setBusy(false);}
  }
  return {mode,file,vaultId,busy,error,switchMode,remove,reset,choose};
}
export type AbstractContentState=ReturnType<typeof useAbstractContent>;
export function abstractContentProblem(state:AbstractContentState,text:string,limits:{min:number;max:number}|null) {
  if(state.busy)return "Wait for the document to finish loading.";
  if(state.mode==="upload"&&!state.file)return "Choose a PDF or DOCX containing your abstract.";
  if(state.error)return state.error;
  const n=countAbstractWords(text);
  if(text.trim().length<50||text.trim().length>10000)return "Enter an abstract of 50 to 10,000 characters.";
  if(limits&&(n<limits.min||n>limits.max))return `This conference requires ${limits.min}–${limits.max} words. Your abstract has ${n}.`;
  return undefined;
}

/** Reusable private Vault selector, scoped to the current account. Only requested files are downloaded. */
function VaultFileChooser({onChoose,onError,disabled}:{onChoose:(file:File,id:string)=>void;onError:(message:string)=>void;disabled:boolean}){
  const account=useAccountScope(), token=useTokenGetter(), getBytes=useGetBytes();
  const [loading,setLoading]=useState(false); const job=useRef(0), locked=useRef(false); useEffect(()=>()=>{++job.current;locked.current=false;},[account]);
  const q=useQuery({queryKey:["file-picker-vault",account],enabled:account!=="signed-out",queryFn:async()=>{
    const t=await token();if(!t)throw Error("Sign in to select a Vault document.");
    const r=await fetch("/api/real/researcher/vault",{headers:{Authorization:`Bearer ${t}`}});
    if(!r.ok)throw Error("Couldn't open your Vault.");
    return await r.json() as RealVault;
  }});
  const files=q.data?.documents.filter(d=>/\.(pdf|docx)$/i.test(d.name)&&d.size>0&&d.size<=20*1024*1024)??[];
  async function select(d:RealVault["documents"][number]){
    if(disabled||locked.current)return;
    const id=++job.current; locked.current=true;setLoading(true);
    try{
      const b=await getBytes(`/real/researcher/vault/${encodeURIComponent(d.id)}/file`);
      if(id!==job.current)return;
      if(b.byteLength!==d.size)throw Error("The Vault file changed. Reopen the picker.");
      onChoose(new File([b],d.name,{type:/\.pdf$/i.test(d.name)?"application/pdf":"application/vnd.openxmlformats-officedocument.wordprocessingml.document"}),d.id);
    }catch(err){if(id===job.current)onError(err instanceof Error?err.message:"Couldn't open this file.");}
    finally{if(id===job.current){locked.current=false;setLoading(false);}}
  }
  return <div className="mt-2 rounded-lg border border-line bg-surface p-2">
    {q.isLoading?<p className="p-2 text-xs text-ink-3">Opening your Vault…</p>:q.error?<p className="p-2 text-xs text-bad">Couldn't open your Vault. Browse files instead.</p>:!files.length?<p className="p-2 text-xs text-ink-3">No eligible PDF or DOCX files in your Vault yet.</p>:<div className="max-h-48 space-y-1 overflow-y-auto">{files.map(d=><button type="button" disabled={disabled||loading} className="flex w-full min-w-0 items-center gap-2 rounded-md p-2 text-left text-xs hover:bg-sunken disabled:opacity-60" key={d.id} onClick={()=>void select(d)}><FileText className="size-4 shrink-0"/><span className="min-w-0 flex-1 truncate">{d.name}</span></button>)}</div>}
  </div>;
}
export function ResearchFilePicker({onChoose,onError,allowVault,disabled}:{onChoose:(file:File,id?:string|null)=>void;onError:(message:string)=>void;allowVault:boolean;disabled:boolean}){
  const input=useRef<HTMLInputElement>(null),account=useAccountScope();
  const [vault,setVault]=useState(false),[googleVersion,setGoogleVersion]=useState(0);
  const source=useRef<"vault"|"google"|"local"|null>(null);
  function local(){source.current="local";setVault(false);setGoogleVersion(v=>v+1);}
  function toggleVault(){source.current=vault?null:"vault";setVault(!vault);setGoogleVersion(v=>v+1);}
  return <div className="rounded-xl border border-dashed border-line-strong bg-paper p-3" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();if(disabled)return;const f=e.dataTransfer.files;if(f.length!==1){onError("Choose one document.");return;}local();onChoose(f[0]);}}>
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={()=>{local();input.current?.click()}}><FolderOpen className="size-4"/> Browse files</Button>
      {allowVault&&<Button type="button" variant="outline" size="sm" disabled={disabled} aria-expanded={vault} onClick={toggleVault}><Library className="size-4"/> Research Vault</Button>}
      {allowVault&&<GoogleDrivePicker key={`${account}:${googleVersion}`} disabled={disabled} onStart={()=>{source.current="google";setVault(false);}} onChoose={f=>{if(source.current==="google"&&!disabled){setVault(false);onChoose(f);}}} onError={msg=>{if(source.current==="google")onError(msg);}}/>}
    </div>
    <input ref={input} hidden type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f&&source.current==="local"&&!disabled)onChoose(f);}}/>
    <p className="mt-2 text-xs text-ink-3">PDF or DOCX, up to 20 MB.</p>
    {vault&&allowVault&&<VaultFileChooser key={account} onChoose={(file,id)=>{if(source.current==="vault"&&!disabled){setVault(false);onChoose(file,id);}}} onError={msg=>{if(source.current==="vault")onError(msg);}} disabled={disabled}/>}
  </div>;
}
export function AbstractContentInput({state,text,setText,limits,allowVault=false}:{state:AbstractContentState;text:string;setText:(v:string)=>void;limits:{min:number;max:number}|null;allowVault?:boolean}){
  const n=countAbstractWords(text);
  const clipped=!!limits&&(n<limits.min||n>limits.max);
  const [pickerError,setPickerError]=useState("");
  return <div className="flex flex-col gap-2">
    <p className="text-sm font-medium">Abstract <span className="font-normal text-ink-3">· Choose one method</span></p>
    <div role="radiogroup" aria-label="Abstract submission method" className="grid grid-cols-2 gap-2">
      {(["paste","upload"] as const).map(m=><button type="button" key={m} role="radio" aria-checked={state.mode===m} onClick={()=>{setPickerError("");state.switchMode(m)}} className={cn("flex items-center justify-center gap-2 rounded-lg border px-2 py-3 text-sm font-medium",state.mode===m?"border-brand bg-brand-wash/50 text-ink":"border-line text-ink-2")}>{m==="paste"?<FileText className="size-4"/>:<Upload className="size-4"/>}{m==="paste"?"Paste abstract":"Upload file"}</button>)}
    </div>
    {state.mode==="upload"&&<>
      {!state.file&&!state.busy&&text.trim()&&<p className="text-xs text-ink-3">Your draft was restored. Select the original file again before sending.</p>}
      {state.file?<div className="flex min-w-0 items-center gap-2 rounded-lg border border-line p-3 text-xs"><FileText className="size-4 shrink-0"/><span className="min-w-0 flex-1 truncate">{state.file.name}</span><Button type="button" variant="ghost" size="sm" onClick={state.remove}>Remove</Button></div>:<ResearchFilePicker onChoose={(f,id)=>{setPickerError("");void state.choose(f,id)}} onError={setPickerError} allowVault={allowVault} disabled={state.busy}/>}
      {state.busy&&<p role="status" className="flex items-center gap-2 text-xs text-ink-3"><Loader2 className="size-4 animate-spin"/> Reading your document…</p>}
      {(state.error||pickerError)&&<p role="alert" className="text-xs text-bad">{state.error||pickerError}</p>}
    </>}
    {(state.mode==="paste"||state.file)&&<>
      {state.mode==="upload"&&<p className="text-xs text-ink-3">Review the extracted abstract below. Correct any extraction mistakes; your original file will be retained.</p>}
      <Textarea aria-label={state.mode==="upload"?"Confirm extracted abstract":"Abstract"} rows={7} value={text} onChange={e=>setText(e.target.value)} maxLength={10000} placeholder="Background, objective, methods, results and implications."/>
      <p className={cn("text-xs",clipped&&n?"text-warn":"text-ink-3")}>{n} words{limits?` · ${limits.min}–${limits.max} required`:""}</p>
    </>}
    <p className="text-xs text-ink-3">{state.mode==="paste"?"Your text becomes a review PDF automatically. No upload needed.":"We extract the text from your document. You do not need to paste it again."}</p>
  </div>;
}
