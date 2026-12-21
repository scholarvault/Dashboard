import { Scan, isScannable } from "./Scan";
import { useDemo } from "@/app/demo";
import { useViewer } from "@/app/conference/viewer";
import { saveFile } from "@/lib/zip";
import { useEffect, useRef, useState } from "react";
import { FileUp, ImagePlus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetPopup, SheetTitle } from "@/components/ui/sheet";
import { toast } from "@/components/hairline/toast-stack";
import { readAttachment } from "@/chat/attachments";
import { createVersion, SECTION, updateVersion, type Item, type Version } from "./cv";
import { extractRows, type Candidate } from "./intake";

export type Portrait = { image: string; radius: number };
type Library = { entries: Item[]; photos: Record<string, Portrait> };
export function useLibrary(owner: string) {
  const key = "sv:cv:library:1:" + owner;
  function read(): Library {
    try {
      const value = JSON.parse(localStorage.getItem(key) ?? "null");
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
    const next = {...read(), ...patch};
    try { localStorage.setItem(key, JSON.stringify(next)); }
    catch { toast.error("Storage full or unavailable. No changes saved."); return false; }
    set({key,data:next});
    return true;
  }
  return { ...data, save };
}
type Store = ReturnType<typeof useLibrary>;
const field = "min-w-0 w-full rounded-lg border border-line bg-paper px-2 py-2 text-ink text-sm";
const fingerprint = (row: Candidate | Item) => row.title.trim().replace(/\s+/g," ").toLowerCase();
type Chat = {initial?:File;cv:boolean;close:()=>void;attach:(text:string)=>void;capacity:number};
export function ChatIntake(chat:Chat){
  const [demo]=useDemo();
  const viewer=useViewer();
  const store=useLibrary(demo?"demo":viewer.email||"guest");
  return <Intake store={store} items={[]} chat={chat}/>;
}
export function Intake({store,v,items,chat}:{chat?:Chat;store:Store; v?:Version; items:Item[]}) {
  const [open,show] = useState(!!chat);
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
    if (!r.selected || !r.title.trim() || seen.has(fingerprint(r))) return false;
    seen.add(fingerprint(r)); return true;
  });
  const selected = store.entries.filter(e => picked.includes(e.id));
  const total = chosen.length + selected.length;
  function review(text:string) {
    const found = extractRows(text);
    setRows(found);
    message(found.length ? "Select the lines to keep. Check dates and join any split references before saving." : "No recognized sections. Paste entries below with a heading like Education or Publications on its own line.");
    setManual(found.length ? "" : text);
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
    const additions:Item[] = chosen.map(r => ({ id:"import-"+crypto.randomUUID(), section:r.section, title:r.title.trim(), year:r.year, from:"You" }));
    if (additions.length && !store.save({entries:[...store.entries,...additions]})) return;
    const version = v ?? createVersion("faculty","Academic CV");
    const include = [...selected,...additions];
    const sections = include.map(e=>e.section);
    const keys = include.map(e=>e.id);
    updateVersion(version.id,{libraryIds:[...ids,...keys],order:[...new Set([...version.order,...sections])],
      hidden:version.hidden.filter(k=>!sections.includes(k)),off:version.off.filter(k=>!keys.includes(k))});
    close(); toast.success("Entries added to this CV");if(chat)window.location.assign("/research/cv");
  }
  return <>
    {!chat && <button type="button" className="flex w-full items-center gap-3 rounded-xl border border-line bg-surface p-3 text-left shadow-card hover:bg-sunken" onClick={()=>show(true)}>
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-wash text-brand-ink"><FileUp size={17}/></span>
      <span className="flex-1 text-sm font-medium">Import a CV<span className="block text-xs font-normal text-ink-2">PDF, Word or text · Review before adding</span></span>
      {store.entries.length>0 && <span className="text-xs text-ink-2">{store.entries.length} saved</span>}
    </button>}
    <Sheet open={open} onOpenChange={on=>on?show(true):close()}>
      <SheetPopup showCloseButton={false} className="sv-cv-editor max-w-lg overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-4 py-2"><SheetTitle>{plain?"Read document":"Import to Master CV"}</SheetTitle>
          <Button variant="ghost" disabled={locked} aria-label="Close import" onClick={close}><X/></Button></div>
        <div className="relative min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 text-sm">
          <p className="text-xs leading-relaxed text-ink-2">Readable PDFs, DOCX and TXT open free on this device. Scanned pages and photos need a paid scan. CV entries are saved in this browser only.</p>
          {chat&&!ready&&<div className="flex gap-2">{["Read text","Build CV"].map((label,i)=><Button key={label} size="sm" variant={plain===(i===0)?"default":"outline"} disabled={locked} onClick={()=>{setPlain(i===0);if(i===1&&text)review(text)}}>{label}</Button>)}</div>}
          <label className="relative grid cursor-pointer justify-items-center gap-1 rounded-xl border border-dashed border-line-strong bg-paper p-5 focus-within:ring-2">
            <FileUp className="mb-1 text-brand"/><b>{busy?"Reading…":plain?"Choose a document":"Choose an existing CV"}</b>
            <span className="text-xs text-ink-2">PDF, image, DOCX or TXT · First 30,000 characters</span>
            <input aria-label="Choose an existing CV" className="absolute inset-0 size-full cursor-pointer opacity-0" type="file" accept=".pdf,.docx,.txt,.jpg,.jpeg,.png,.webp" disabled={busy||locked} onChange={e=>{const f=e.target.files?.[0];if(f)void load(f);e.target.value=""}}/>
          </label>
          {source&&!busy&&(!plain||!text)&&<Scan key={source.name+source.lastModified+plain} file={source} mode={plain?"parse":"extract"} lock={lock} onResult={(result,cost)=>{
            setReady(true);setSource(undefined);
            if(plain){setText(result.text);message("")}
            else {setText("");setRows(result.entries.map(r=>({...r,selected:false})));message("Review the extracted details before selecting entries.")}
            toast.success("Scan complete · "+cost+" credits");
          }}/>}
          {plain ? !ready&&!text&&!manual ? <p role="status" className="text-xs">{note}</p> : <>
            <textarea className={field} rows={9} aria-label="Document text" value={text} onChange={e=>setText(e.target.value)}/>
            <Button size="sm" variant="outline" onClick={()=>saveFile("document.txt", new Blob([text],{type:"text/plain"}))}>Save full text</Button>
            <p className="text-xs">Attach up to {chat?.capacity} characters. Sending a chat message is billed separately.</p>
          </> : <fieldset className="min-w-0 space-y-3" disabled={locked}>
          <p role="status" className="text-xs text-ink-2">{note}</p>
          {!rows.length && !busy && <div className="space-y-2">
            <textarea aria-label="Paste CV" className={field} rows={3} placeholder={"Education\n2023 MSc in Physics\nAwards\n2025 Research fellowship"} value={manual} onChange={e=>setManual(e.target.value)} maxLength={30000}/>
            <Button size="sm" variant="outline" disabled={!manual.trim()} onClick={()=>review(manual)}>Review pasted text</Button>
          </div>}
          {rows.map((r,i)=>{
            const change=(patch:Partial<Candidate>)=>setRows(old=>old.map((row,j)=>i===j?{...row,...patch}:row));
            return <div className="space-y-2 rounded-xl border border-line p-3" key={i}>
              <label className="flex items-center gap-2"><input type="checkbox" className="size-5 accent-brand" checked={r.selected} onChange={e=>change({selected:e.target.checked})}/>Include entry {i+1}</label>
              <textarea aria-label={"Entry "+(i+1)} className={field} rows={2} value={r.title} onChange={e=>change({title:e.target.value})}/>
              <div className="flex gap-2"><select aria-label="Section" className={field} value={r.section} onChange={e=>change({section:e.target.value as Item["section"]})}>
                {Object.entries(SECTION).filter(([k])=>!["skills","languages","summary"].includes(k)).map(([k,name])=><option key={k} value={k}>{name}</option>)}
              </select><input aria-label="Year" className={field+" max-w-28"} value={r.year} onChange={e=>change({year:e.target.value})}/></div>
              {r.selected&&!chosen.includes(r)&&<p className="text-xs text-warn">Blank or duplicate entry skipped.</p>}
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

export function Picture({store,v}:{store:Store; v:Version}) {
  const photo = store.photos[v.id];
  const [source,load] = useState<File>();
  const [x,pan] = useState(50);
  const [y,tilt] = useState(50);
  const [zoom,scale] = useState(1);
  const [radius,shape] = useState(photo?.radius ?? 50);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready,setReady] = useState(false);
  const [bitmap,setBitmap] = useState<ImageBitmap>();
  useEffect(()=>{
    if (!source) return;
    let cancelled=false;
    let image:ImageBitmap|undefined;
    createImageBitmap(source).then(img=>{
      if(cancelled) {img.close();return;}
      image=img;setBitmap(img);
    }).catch(()=>{if(!cancelled){toast.error("Choose a readable JPEG, PNG or WebP.");load(undefined)}});
    return ()=>{cancelled=true;image?.close()};
  },[source]);
  useEffect(()=>{
    const ctx=canvas.current?.getContext("2d");
    if(!bitmap||!ctx||!bitmap.width)return;
    const size=Math.min(bitmap.width,bitmap.height)/zoom;
    ctx.fillStyle="#fff";ctx.fillRect(0,0,360,360);
    ctx.drawImage(bitmap,(bitmap.width-size)*x/100,(bitmap.height-size)*y/100,size,size,0,0,360,360);
    setReady(true);
  },[bitmap,x,y,zoom]);
  function clear(){load(undefined);setBitmap(undefined);setReady(false);scale(1);pan(50);tilt(50)}
  function save(next?:Portrait){
    const photos={...store.photos};
    if(next)photos[v.id]=next;else delete photos[v.id];
    if(store.save({photos})){clear();toast.success(next?"Photo updated":"Photo removed")}
  }
  return <div className="space-y-3">
    <div className="flex items-center gap-3">
      {source?<canvas className="size-24 shrink-0" ref={canvas} width={360} height={360} style={{borderRadius:radius+"%"}}/>:
        photo?<img src={photo.image} alt="CV portrait" className="size-16" style={{borderRadius:photo.radius+"%"}}/>:<ImagePlus className="size-10 rounded-xl bg-sunken p-2" />}
      <div><label className="relative inline-block cursor-pointer rounded-lg border border-line px-3 py-2 text-xs font-medium focus-within:ring-2">
        {photo||source?"Replace photo":"Upload photo"}
        <input aria-label="Upload photo" type="file" accept="image/png,image/jpeg,image/webp" className="absolute inset-0 size-full opacity-0" onChange={e=>{
          const file=e.target.files?.[0];e.target.value="";if(!file)return;
          if(file.size>10000000||!/^image\/(png|jpeg|webp)$/.test(file.type))return toast.error("Choose JPEG, PNG or WebP under 10 MB");
          clear();load(file);
        }}/>
      </label><p className="mt-1 text-xs text-ink-2">Local preview and PDF only. Saved on this browser for this version.</p></div>
    </div>
    {(photo||source)&&<div className="grid grid-cols-3 gap-1 rounded-xl bg-sunken p-1">
      {([["Circle",50],["Rounded",14],["Square",0]] as const).map(([name,r])=><button key={name} className="rounded-lg py-2 text-xs aria-pressed:bg-surface aria-pressed:shadow-sm" aria-pressed={r===(source?radius:photo.radius)} onClick={()=>{shape(r);if(!source)save({...photo,radius:r})}}>{name}</button>)}
    </div>}
    {source?<><div className="space-y-2">{([["Zoom",zoom,scale,1,3],["Horizontal",x,pan,0,100],["Vertical",y,tilt,0,100]] as const).map(([name,value,set,min,max])=><label key={name} className="flex items-center gap-2 text-xs"><span className="w-20">{name}</span><input className="min-w-0 flex-1 accent-brand" type="range" min={min} max={max} step={min?0.05:1} value={value} onChange={e=>set(+e.target.value)}/></label>)}</div>
    <Button size="sm" disabled={!ready} onClick={()=>save({image:canvas.current!.toDataURL("image/jpeg",0.86),radius})}>Use photo</Button>
    <Button size="sm" variant="ghost" onClick={()=>{clear();shape(photo?.radius??50)}}>Cancel</Button></>:photo&&<Button variant="ghost" size="sm" onClick={()=>save()}>Remove photo</Button>}
  </div>
}
