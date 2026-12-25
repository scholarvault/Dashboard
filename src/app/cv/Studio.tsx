import { Scan, isScannable } from "./Scan";

import { saveFile } from "@/lib/zip";
import { useEffect, useRef, useState } from "react";
import { FileUp, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetPopup, SheetTitle } from "@/components/ui/sheet";
import { toast } from "@/components/hairline/toast-stack";
import { readAttachment } from "@/chat/attachments";
import { createVersion, SECTION, updateVersion, updateMaster, cvState, useCv, useCvOwner, isCvOwner, type Item, type Version } from "./cv";
import { validateCvBackup } from "./backup-validation";
import { extractRows, candidateKey, importTextToRich, type Candidate } from "./intake";
import { DropZoneMembrane } from "@/components/hairline/drop-zone-membrane";
import { AvatarCropper } from "@/components/hairline/avatar-cropper";

export type Portrait = { image: string; radius: number };
export type Library = { entries: Item[]; photos: Record<string, Portrait> };
export function useLibrary(owner: string | null) {
  const key = owner === "demo" ? "sv:cv:library:1:demo" : owner ? "sv:cv:library:2:" + encodeURIComponent(owner) : null;
  function read(): Library {
    try {
      const value = JSON.parse(key ? localStorage.getItem(key) ?? "null" : "null");
      if (value?.photos && Array.isArray(value.entries)) return value;
    } catch { /* Storage may be disabled. */ }
    return { entries: [], photos: {} };
  }
  const [snapshot,set] = useState(() => ({key, data:read()}));
  useEffect(() => {
    const refresh = (event: StorageEvent) => { if (event.key === key || event.key === null) set({key,data:read()}); };
    window.addEventListener("storage",refresh);
    return () => window.removeEventListener("storage",refresh);
  }, [key]);
  const data = snapshot.key === key ? snapshot.data : read();
  function save(patch: Partial<Library>) {
    if (!key || !isCvOwner(owner)) return false;
    const next = {...read(), ...patch};
    try { localStorage.setItem(key, JSON.stringify(next)); }
    catch { toast.error("Storage full or unavailable. No changes saved."); return false; }
    set({key,data:next});
    return true;
  }
  function recoverLegacy(email:string) {
    if(!owner||owner==="demo"||!isCvOwner(owner)||!email)return false;
    try { const prev=JSON.parse(localStorage.getItem("sv:cv:library:1:"+email)??"null"); const valid=validateCvBackup({master:{},versions:[],library:prev});if(!valid?.library)return false;return save(valid.library); }catch{return false;}
  }
  return { ...data, save, recoverLegacy, owner, owns:()=>isCvOwner(owner) };
}
type Store = ReturnType<typeof useLibrary>;
const field = "min-w-0 w-full rounded-lg border border-line bg-paper px-2 py-2 text-ink text-sm";
const fingerprint = (row: Candidate | Item) => candidateKey(row);
type Chat = {initial?:File;cv:boolean;close:()=>void;attach:(text:string)=>void;capacity:number};
export function ChatIntake(chat:Chat){
  useCv();
  const store=useLibrary(useCvOwner());
  return <Intake store={store} items={[]} chat={chat}/>;
}
export function Intake({store,v,items,chat,launch}:{chat?:Chat;store:Store; v?:Version; items:Item[]; launch?:{onDismiss:()=>void;focus:React.RefObject<HTMLElement|null>}}) {
  const [open,show] = useState(!!chat||!!launch);
  const [source,setSource]=useState<File>();
  const [locked,lock]=useState(false);
  const [plain,setPlain]=useState(!!chat&&!chat.cv);
  const [text,setText]=useState("");
  const [ready,setReady]=useState(false);
  const initial=chat?.initial;
  useEffect(()=>{if(initial)void load(initial)},[initial]);
  const [rows,setRows] = useState<Candidate[]>([]);
  const [busy,setBusy] = useState(false);
  const [note,message] = useState("");
  const [picked,pick] = useState<string[]>([]);
  const [manual,setManual] = useState("");
  const request = useRef(0);
  const ids = v?.libraryIds ?? [];
  const seen = new Set([...items,...store.entries].map(fingerprint));
  const chosen = rows.filter(r => {
    if (!r.selected || !r.section || !r.title.trim() || (r.section==="summary"&&!r.detail?.trim()) || seen.has(fingerprint(r))) return false;
    seen.add(fingerprint(r)); return true;
  });
  const selected = store.entries.filter(e => picked.includes(e.id));
  const total = chosen.length + selected.length;
  function review(text:string) {
    const found = extractRows(text);
    setRows(found);
    message(found.length ? "Review each proposed entry. Nothing is selected. Check dates, groupings and descriptions against the source." : "No recognized sections. Paste entries below with a heading like Education or Publications on its own line.");
    setManual(text);
  }
  async function load(file:File) {
    const id = ++request.current;
    setBusy(true); message(""); setRows([]); setManual("");
    setReady(false);setSource(isScannable(file)?file:undefined);setText("");
    if(/\.(png|jpe?g|webp)$/i.test(file.name)){setBusy(false);return}
    const result = await readAttachment(file,{preserveLines:true});
    if (request.current !== id) return;
    setBusy(false);
    setText(result.text);
    if (result.error) message(isScannable(file)?"No readable text found on this device.":result.error);
    else {setManual(result.text);if(!plain)review(result.text)}
  }
  function close() {
    if(locked)return;
    setReady(false);setSource(undefined);setText("");chat?.close();
    request.current++; show(false); setBusy(false); setRows([]); pick([]); message(""); setManual("");
  }
  function apply() {
    if(!store.owns())return toast.error("Account changed. Open import again.");
    const summary = chosen.filter(r=>r.section==="summary").map(r=>r.detail?.trim()).filter(Boolean).join("\n\n");
    if(summary && v?.summary.trim() && !window.confirm("Replace the current CV summary with the selected imported summary?"))return;
    const additions:Item[] = chosen.filter(r=>r.section&&r.section!=="summary").map(r => ({ id:"import-"+crypto.randomUUID(), section:r.section as Item["section"], title:r.title.trim(), year:r.year, sub:r.sub?.trim()||undefined,tags:r.tags?.map(t=>t.trim()).filter(Boolean),importedDetail:r.detail?.trim()||undefined,from:"You" }));
    if (additions.length && !store.save({entries:[...store.entries,...additions]})) return;
    const version = v ?? createVersion("faculty","Academic CV");
    const include = [...selected,...additions];
    const sections = include.map(e=>e.section);
    if(summary)sections.push("summary");
    const keys = include.map(e=>e.id);
    const details={...version.details};for(const entry of include)if(entry.importedDetail&&!details[entry.id])details[entry.id]=importTextToRich(entry.importedDetail);
    if(summary){const rich=importTextToRich(summary);updateMaster({summaries:[{id:"import-"+crypto.randomUUID(),tag:"Imported CV",text:rich},...cvState().master.summaries]});}
    updateVersion(version.id,{libraryIds:[...new Set([...ids,...keys])],order:[...new Set([...version.order,...sections])],details, ...(summary?{summary:importTextToRich(summary)}:{}),
      hidden:version.hidden.filter(k=>!sections.includes(k)),off:version.off.filter(k=>!keys.includes(k))});
    close(); toast.success("Entries added to this CV");if(chat)window.location.assign("/research/cv");
  }
  return <>
    {!chat && !launch && <button type="button" className="flex w-full items-center gap-3 rounded-xl border border-line bg-surface p-3 text-left shadow-card hover:bg-sunken" onClick={()=>show(true)}>
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-wash text-brand-ink"><FileUp size={17}/></span>
      <span className="flex-1 text-sm font-medium">Import a CV<span className="block text-xs font-normal text-ink-2">PDF, Word or text · Review before adding</span></span>
      {store.entries.length>0 && <span className="text-xs text-ink-2">{store.entries.length} saved</span>}
    </button>}
    <Sheet open={open} onOpenChange={on=>on?show(true):close()} onOpenChangeComplete={on=>{if(!on)launch?.onDismiss()}}>
      <SheetPopup finalFocus={launch?.focus} showCloseButton={false} className="sv-cv-editor max-w-lg overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-4 py-2"><SheetTitle>{plain?"Read document":"Import to Master CV"}</SheetTitle>
          <Button variant="ghost" disabled={locked} aria-label="Close import" onClick={close}><X/></Button></div>
        <div className="relative min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 text-sm">
          <p className="text-xs leading-relaxed text-ink-2">Readable PDFs, DOCX and TXT open free on this device. Scanned pages and photos need a paid scan. CV entries are saved in this browser only.</p>
          {chat&&!ready&&<div className="flex gap-2">{["Read text","Build CV"].map((label,i)=><Button key={label} size="sm" variant={plain===(i===0)?"default":"outline"} disabled={locked} onClick={()=>{setPlain(i===0);if(i===1&&text)review(text)}}>{label}</Button>)}</div>}
          <DropZoneMembrane localOnly multiple={false} maxFiles={1} maxSize={20*1024*1024} disabled={busy||locked} accept=".pdf,.docx,.txt,.jpg,.jpeg,.png,.webp" title={plain?"Choose a document":"Choose an existing CV"} hint="PDF, image, DOCX or TXT · Review before adding" onUpload={async(file)=>{await load(file)}}/>
          {source&&!busy&&(!plain||!text)&&<Scan key={source.name+source.lastModified+plain} file={source} mode={plain?"parse":"extract"} lock={lock} onResult={(result,cost)=>{
            setReady(true);setSource(undefined);
            if(plain){setText(result.text);message("")}
            else {setText(result.text);setManual(result.text);const parsed=extractRows(result.text);setRows(parsed.length?parsed:result.entries.map(r=>({...r,selected:false})));message("Review the extracted details before selecting entries.")}
            toast.success("Scan complete · "+cost+" credits");
          }}/>}
          {plain ? !ready&&!text&&!manual ? <p role="status" className="text-xs">{note}</p> : <>
            <textarea className={field} rows={9} aria-label="Document text" value={text} onChange={e=>setText(e.target.value)}/>
            <Button size="sm" variant="outline" onClick={()=>saveFile("document.txt", new Blob([text],{type:"text/plain"}))}>Save full text</Button>
            <p className="text-xs">Attach up to {chat?.capacity} characters. Sending a chat message is billed separately.</p>
          </> : <fieldset className="min-w-0 space-y-3" disabled={locked}>
          <p role="status" className="text-xs text-ink-2">{note}</p>
          {!busy && <details open={rows.length===0} className="space-y-2 rounded-lg border border-line p-2"><summary className="cursor-pointer text-xs font-medium">Source text / paste corrections</summary><div className="space-y-2 mt-2">
            <textarea aria-label="Paste CV" className={field} rows={3} placeholder={"Education\n2023 MSc in Physics\nAwards\n2025 Research fellowship"} value={manual} onChange={e=>setManual(e.target.value)} maxLength={30000}/>
            <Button size="sm" variant="outline" disabled={!manual.trim()} onClick={()=>{if(rows.some(r=>r.selected)&&!window.confirm("Rebuild proposals from source text? Current selections and edits will be reset."))return;review(manual)}}>Review source text</Button>
          </div></details>}
          {rows.map((r,i)=>{
            const change=(patch:Partial<Candidate>)=>setRows(old=>old.map((row,j)=>i===j?{...row,...patch}:row));
            return <div className="space-y-2 rounded-xl border border-line p-3" key={i}>
              <label className="flex items-center gap-2"><input type="checkbox" className="size-5 accent-brand" checked={r.selected} onChange={e=>change({selected:e.target.checked})}/>Include entry {i+1}</label>
              {r.sourceHeading&&<p className="text-xs text-ink-3">Source heading: {r.sourceHeading}</p>}
              {r.section!=="summary"&&<textarea aria-label={"Entry "+(i+1)} className={field} rows={2} value={r.title} onChange={e=>change({title:e.target.value})}/>}
              <div className="flex gap-2"><select aria-label="Section" className={field} value={r.section} onChange={e=>change({section:e.target.value as Item["section"]})}>
                <option value="">Choose section</option>{Object.entries(SECTION).map(([k,name])=><option key={k} value={k}>{name}</option>)}
              </select>{r.section!=="summary"&&r.section!=="skills"&&r.section!=="languages"&&<input aria-label="Year" className={field+" max-w-28"} value={r.year} onChange={e=>change({year:e.target.value})}/>}</div>
              {r.section==="skills"?<label className="block text-xs">Skills (comma-separated)<input aria-label="Skills" className={field} value={(r.tags??[]).join(", ")} onChange={e=>change({tags:e.target.value.split(",")})}/></label>:r.section!=="summary"&&<label className="block text-xs">Organisation / context<input className={field} value={r.sub??""} onChange={e=>change({sub:e.target.value})}/></label>}
              {r.section!=="skills"&&<label className="block text-xs">{r.section==="summary"?"Summary":"Description / bullets"}<textarea className={field} rows={r.detail?4:2} value={r.detail??""} onChange={e=>change({detail:e.target.value})}/></label>}
              {r.selected&&!chosen.includes(r)&&<p className="text-xs text-warn">Select a section and fill the entry; duplicates are skipped.</p>}
            </div>
          })}
          {store.entries.length>0 && <h3 className="font-medium">Saved in this browser</h3>}
          {store.entries.map(e=><div key={e.id} className="flex items-center gap-2 border-t border-line pt-2">
            <label className="flex min-w-0 flex-1 items-center gap-2 [overflow-wrap:anywhere]"><input type="checkbox" className="size-4 shrink-0" disabled={ids.includes(e.id)} checked={ids.includes(e.id)||picked.includes(e.id)} onChange={ev=>pick(ev.target.checked?[...picked,e.id]:picked.filter(id=>id!==e.id))}/>{e.title}</label>
            <Button size="sm" variant="ghost" aria-label="Remove saved entry" onClick={()=>{if(confirm("Remove this entry from every local version?"))store.save({entries:store.entries.filter(x=>x.id!==e.id)})}}><Trash2/></Button>
          </div>)}
          </fieldset>}
        </div>
        <div className="border-t border-line p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{plain&&chat?<Button className="w-full" disabled={locked||!text.slice(0,chat.capacity).trim()} onClick={()=>{chat.attach(text.slice(0,chat.capacity));close()}}>{text.length>chat.capacity?"Attach first "+chat.capacity+" characters":"Attach to Ask AI"}</Button>:<Button className="w-full" disabled={!total||busy||locked} onClick={apply}>Add {total} to {v?"this CV":"a new CV"}</Button>}</div>
      </SheetPopup>
    </Sheet>
  </>;
}

export function Picture({store,v}:{store:Store;v:Version}) {
  const photo=store.photos[v.id];
  function save(next?:Portrait){const photos={...store.photos};if(next)photos[v.id]=next;else delete photos[v.id];if(!store.save({photos}))throw new Error("Photo could not be saved");}
  return <div className="space-y-2"><AvatarCropper name="CV portrait" value={photo?.image??null} outputType="image/jpeg" outputSize={360} outputQuality={0.86} maxSize={10*1024*1024} shape={photo?.radius===50?"circle":"square"} onSave={async blob=>{
    const data=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result));reader.onerror=reject;reader.readAsDataURL(blob)});
    save({image:data,radius:photo?.radius??14});return data;
  }} onRemove={()=>save()} hint="Saved privately in this browser; included in PDF and Word."/>
  {photo&&<div className="grid grid-cols-3 gap-1 rounded-xl bg-sunken p-1">{([["Circle",50],["Rounded",14],["Square",0]] as const).map(([label,radius])=><button type="button" key={label} className="rounded-lg py-2 text-xs aria-pressed:bg-surface aria-pressed:shadow-sm" aria-pressed={photo.radius===radius} onClick={()=>save({...photo,radius})}>{label}</button>)}</div>}
  </div>
}
