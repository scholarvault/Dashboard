import {useEffect,useRef,useState} from "react";
import {PDFDocument,PDFTextField,PDFCheckBox,degrees} from "pdf-lib";
import * as pdfjs from "pdfjs-dist";
import worker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import {ToolWindow} from "../ToolWindow";
import {ChevronLeft,ChevronRight,Highlighter,PenLine,Type,Undo2,RotateCw} from "lucide-react";

pdfjs.GlobalWorkerOptions.workerSrc=worker;
type Mark={kind:"text"|"ink"|"highlight";points:number[][];text:string;size:number};
function paint(c:HTMLCanvasElement,marks:Mark[]){
 const ctx=c.getContext("2d")!;
 ctx.clearRect(0,0,c.width,c.height);
 for(const m of marks){
   const [[x,y]]=m.points,[u,v]=m.points.at(-1)!;
   ctx.fillStyle="#174d93";ctx.strokeStyle="#174d93";ctx.lineCap="round";ctx.lineJoin="round";
   if(m.kind==="text"){ctx.font=m.size+"px sans-serif";ctx.fillText(m.text,x,y)}
   else if(m.kind==="highlight"){ctx.fillStyle="#ffbf185c";ctx.fillRect(Math.min(x,u),Math.min(y,v),Math.abs(x-u),Math.max(m.size,Math.abs(y-v)))}
   else{ctx.beginPath();ctx.lineWidth=m.size/7;ctx.moveTo(x,y);for(const [a,b] of m.points)ctx.lineTo(a,b);ctx.stroke()}
 }
}
type Field={name:string;value:string|boolean};
type Page={id:number;rotation:number;marks:Mark[]};
export default function VaultPdf({name,bytes,save,close}:{name:string;bytes:ArrayBuffer;save?:(f:File)=>Promise<void>;close:()=>void}){
 const [doc,setDoc]=useState<pdfjs.PDFDocumentProxy>();
 const [pages,setPages]=useState<Page[]>([]),[index,go]=useState(0),[fields,setFields]=useState<Field[]>([]);
 const [tool,choose]=useState<Mark["kind"]>("highlight"),[text,setText]=useState(""),[size,setSize]=useState(14);
 const [dirty,change]=useState(false),[error,warn]=useState(""),[busy,wait]=useState(false),[ready,show]=useState(false);
 const page=pages[index], base=useRef<HTMLCanvasElement>(null),overlay=useRef<HTMLCanvasElement>(null),draft=useRef<Mark|null>(null);
 useEffect(()=>{
   const task=pdfjs.getDocument({data:new Uint8Array(bytes.slice(0))});
   let live=true;
   Promise.all([task.promise,PDFDocument.load(bytes)]).then(([pdf,source])=>{
     if(!live)return;
     const form:Field[]=[];
     for(const f of source.getForm().getFields()){
       if(f.isReadOnly())continue;
       if(f instanceof PDFTextField&&!f.isPassword())form.push({name:f.getName(),value:f.getText()||""});
       if(f instanceof PDFCheckBox)form.push({name:f.getName(),value:f.isChecked()});
     }
     setFields(form);setPages(Array.from({length:pdf.numPages},(_,id)=>({id,marks:[],rotation:0})));setDoc(pdf);
   }).catch(()=>{if(live)warn("This PDF could not be edited. Use an unlocked, unsigned copy.")});
   return()=>{live=false;void task.destroy()};
 },[bytes]);
 const id=page?.id;
 useEffect(()=>{
   if(!doc||id===undefined)return;
   let live=true,job:pdfjs.RenderTask|undefined;
   show(false);draft.current=null;
   void doc.getPage(id+1).then(async p=>{
     if(!live)return;
     const raw=p.getViewport({scale:1,rotation:0});
     const viewport=p.getViewport({scale:Math.min(2,2100/Math.max(raw.width,raw.height)),rotation:0});
     for(const c of [base.current!,overlay.current!]){c.width=Math.round(viewport.width);c.height=Math.round(viewport.height)}
     base.current!.dataset.width=String(raw.width);job=p.render({canvas:base.current!,viewport});
     await job.promise;if(live)show(true);
   }).catch(()=>{if(live)warn("This page could not be displayed.")});
   return()=>{live=false;job?.cancel()};
 },[doc,id]);
 useEffect(()=>{if(ready&&page&&overlay.current)paint(overlay.current,page.marks)},[page,ready]);
 const update=(patch:Partial<Page>)=>{change(true);setPages(pages.map(p=>p.id===id?{...p,...patch}:p))};
 async function finish(upload:boolean){
   if(!doc||busy)return;
   wait(true);warn("");
   try{
     const pdf=await PDFDocument.load(bytes);
     for(const {name,value} of fields){
       const form=pdf.getForm();
       if(typeof value==="string"){
         const input=form.getTextField(name);if(value!==(input.getText()||""))input.setText(value);
       }else{const check=form.getCheckBox(name);if(value!==check.isChecked()){if(value)check.check();else check.uncheck()}}
     }
     for(const item of pages){
       const target=pdf.getPage(item.id);
       target.setRotation(degrees((target.getRotation().angle+item.rotation)%360));
       if(!item.marks.length)continue;
       const {x,y,width,height}=target.getCropBox();
       const scale=Math.min(2,2100/Math.max(width,height));
       const c=document.createElement("canvas");c.width=Math.round(width*scale);c.height=Math.round(height*scale);
       paint(c,item.marks);
       target.drawImage(await pdf.embedPng(c.toDataURL()),{x,y,width,height});
     }
     for(let i=pdf.getPageCount()-1;i>=0;i--)if(!pages.some(p=>p.id===i))pdf.removePage(i);
     const file=new File([new Uint8Array(await pdf.save())],name.replace(/\.pdf$/i,"-edited.pdf"),{type:"application/pdf"});
     if(upload&&save)await save(file);
     else{const a=document.createElement("a");a.href=URL.createObjectURL(file);a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)}
     change(false);
   }catch(e){warn(e instanceof Error?e.message:"Could not save this PDF.")}
   finally{wait(false)}
 }
 const point=(e:React.PointerEvent<HTMLCanvasElement>)=>{
   const c=e.currentTarget,r=c.getBoundingClientRect();return [(e.clientX-r.left)*c.width/r.width,(e.clientY-r.top)*c.height/r.height];
 };
 return <ToolWindow caption="Research Vault · Edit a copy" title={name} close={()=>{if(!busy&&(!dirty||confirm("Discard unsaved changes?")))close()}}>
   <nav>
    <button aria-pressed={tool==="highlight"} onClick={()=>choose("highlight")}><Highlighter size={16}/>Highlight</button>
    <button aria-pressed={tool==="ink"} onClick={()=>choose("ink")}><PenLine size={16}/>Draw</button>
    <button aria-pressed={tool==="text"} onClick={()=>choose("text")}><Type size={16}/>Add text</button>
    <button disabled={!page?.marks.length} onClick={()=>update({marks:page.marks.slice(0,-1)})}><Undo2 size={16}/>Undo</button>
    <button disabled={!page} onClick={()=>update({rotation:(page.rotation+90)%360})}><RotateCw size={16}/>Rotate on export {page?.rotation||0}°</button>
    {tool==="text"&&<><input aria-label="Text to place" placeholder="Type, then tap the page" maxLength={300} value={text} onChange={e=>setText(e.target.value)}/><select aria-label="Text size" value={size} onChange={e=>setSize(Number(e.target.value))}>{[10,12,14,18,24,32].map(n=><option key={n} value={n}>{n} pt</option>)}</select></>}
   </nav>
   {error&&<p role="alert">{error}</p>}
   <main key={id}>
    {fields.length>0&&<details className="mx-auto mb-4 max-w-3xl rounded-xl bg-surface p-3"><summary>Fill form · {fields.length} fields · applied on export</summary>
    {fields.map((f,i)=><label key={f.name} className="my-2 flex flex-wrap items-center gap-2">{f.name}
     <input {...(typeof f.value==="boolean"?{type:"checkbox",checked:f.value}:{value:f.value})} onChange={e=>{change(true);setFields(fields.map((a,j)=>i===j?{...a,value:typeof f.value==="boolean"?e.target.checked:e.target.value}:a))}}/></label>)}</details>}
    {!ready&&!error&&<p role="status">Opening page…</p>}
    <div className="relative mx-auto max-w-3xl bg-white shadow-lg" style={{visibility:ready?"visible":"hidden"}}>
      <canvas ref={base} className="block h-auto w-full"/>
      <canvas ref={overlay} className="absolute inset-0 size-full cursor-crosshair" style={{touchAction:tool==="text"?"pan-y":"none"}}
       onPointerDown={e=>{
        if(!ready||busy||!e.isPrimary||e.button!==0)return;
        if(tool==="text"&&!text.trim()){warn("Type a note first.");return}
        warn("");e.currentTarget.setPointerCapture(e.pointerId);
        draft.current={kind:tool,points:[point(e)],text,size};
        draft.current.size=size*e.currentTarget.width/Number(base.current!.dataset.width||612);
       }}
       onPointerMove={e=>{const m=draft.current;if(!m||!e.isPrimary)return;
        if(m.kind==="text")m.points=[point(e)];else m.points.push(point(e));paint(e.currentTarget,[...page.marks,m])}}
       onPointerCancel={e=>{draft.current=null;paint(e.currentTarget,page.marks)}}
       onPointerUp={e=>{if(draft.current&&e.isPrimary){update({marks:[...page.marks,draft.current]});draft.current=null}}}/>
    </div>
   </main>
   <footer>
    <button disabled={index===0||busy} aria-label="Previous page" onClick={()=>go(index-1)}><ChevronLeft size={16}/></button>
    <span>{pages.length?index+1:0} / {pages.length}</span>
    <button disabled={index>=pages.length-1||busy} aria-label="Next page" onClick={()=>go(index+1)}><ChevronRight size={16}/></button>
    <button disabled={pages.length<2||busy} onClick={()=>{if(confirm("Remove this page from the edited copy?")){change(true);go(Math.min(index,pages.length-2));setPages(pages.filter(x=>x.id!==id))}}}>Remove page</button>
    <button className="ml-auto" disabled={!ready||busy} onClick={()=>void finish(false)}>Download copy</button>
    {save&&<button className="primary" disabled={!ready||busy} onClick={()=>void finish(true)}>{busy?"Saving…":"Save to Vault"}</button>}
    <small className="w-full">Marks are added over the original. They do not redact text. Editing can invalidate digital signatures.</small>
   </footer>
 </ToolWindow>
}
