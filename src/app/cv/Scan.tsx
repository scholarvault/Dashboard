import { useEffect, useRef, useState } from "react";
import { ScanLine } from "lucide-react";
import { useTokenGetter } from "@/app/api";
import { useDemo } from "@/app/demo";
import { Button } from "@/components/ui/button";
import { maxScanBytes, maxScanPages, scanRates, type ScanMode, type ScanOutput } from "@/lib/scan-price";

async function openPdf(file: File) {
  const pdf = await import("pdfjs-dist");
  pdf.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  return pdf.getDocument({data:await file.arrayBuffer()});
}
const isPdf=(file:File)=>/\.pdf$/i.test(file.name);
export const isScannable=(file:File)=>/\.(pdf|png|jpe?g|webp)$/i.test(file.name);

// Each uploaded part represents one rendered page, even if the original was a multi-page PDF.
async function prepare(file: File,count:number) {
  const task=isPdf(file)?await openPdf(file):null;
  const canvas=document.createElement("canvas");
  const form=new FormData();
  let bytes=0;
  try {
    const doc=await task?.promise;
    if((doc?.numPages??1)!==count)throw Error("Reopen this file to confirm its page count.");
    for(let i=1;i<=count;i++) {
      if(doc) {
        const page=await doc.getPage(i);
        const box=page.getViewport({scale:1});
        const viewport=page.getViewport({scale:2000/Math.max(box.width,box.height)});
        canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
        await page.render({canvas,viewport}).promise;
        page.cleanup();
      } else {
        const img=await createImageBitmap(file);
        const scale=Math.min(1,2000/Math.max(img.width,img.height));
        canvas.width=Math.ceil(img.width*scale);canvas.height=Math.ceil(img.height*scale);
        const ctx=canvas.getContext("2d")!;
        ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.drawImage(img,0,0,canvas.width,canvas.height);img.close();
      }
      const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,"image/jpeg",.88));
      if(!blob)throw Error("This page could not be read.");
      bytes+=blob.size;
      if(bytes>maxScanBytes)throw Error("Rendered pages exceed 10 MB. Split this document first.");
      form.append("page",blob,"page-"+i+".jpg");
    }
    return form;
  } finally {canvas.width=canvas.height=0;await task?.destroy()}
}

export function Scan({file,mode,lock,onResult}:{file:File;mode:ScanMode;lock:(value:boolean)=>void;onResult:(value:ScanOutput,cost:number)=>void}){
  const token=useTokenGetter();
  const [demo]=useDemo();
  const [count,setCount]=useState(0);
  const [error,setError]=useState("");
  const [progress,stage]=useState("");
  const working=useRef(false);
  const price=count*scanRates[mode];
  useEffect(()=>{
    let active=true;
    async function inspect(){
      if(file.size>20*1024*1024)throw Error();
      const task=isPdf(file)?await openPdf(file):null;
      try{
        const pages=task?(await task.promise).numPages:1;
        if(active)setCount(pages);
      }finally{await task?.destroy()}
    }
    void inspect().catch(()=>{if(active)setError("Choose a readable PDF or image under 20 MB.")});
    return ()=>{active=false};
  },[file]);
  async function submit(){
    if(working.current||!price||count>maxScanPages||demo)return;
    working.current=true;lock(true);setError("");stage("Preparing pages…");
    let sent=false;
    try{
      const bearer=await token();
      const form=await prepare(file,count);
      form.set("mode",mode);form.set("acceptedCredits",String(price));form.set("requestId",crypto.randomUUID());
      stage("Reading your document… Keep this window open.");
      sent=true;
      const res=await fetch("/api/document-scan",{method:"POST",headers:{"X-SV-Document":"confirm",...(bearer?{Authorization:"Bearer "+bearer}:{})},body:form});
      const result=await res.json();
      if(!res.ok){setError(res.status===401?"Sign in to use paid scans.":result.error||"Unable to scan this file.");return}
      if(result.charged!==price||!Array.isArray(result.entries)||typeof result.text!=="string")throw Error();
      onResult(result,price);
    }catch(e){
      setError(sent?"Connection interrupted. Check your balance before retrying.":e instanceof Error?e.message:"Unable to prepare pages.");
    }finally{if(sent)window.dispatchEvent(new Event("sv:scan-wallet"));stage("");lock(false);working.current=false}
  }
  return <section className="space-y-3 rounded-2xl border border-line bg-surface p-4">
    <div className="flex items-center gap-2 font-medium"><ScanLine className="size-4 text-brand"/>{mode==="extract"?"Extract academic entries":"Read scanned text"}</div>
    <p className="break-all text-xs text-ink-2">{file.name}</p>
    {count>maxScanPages?<p>Split this document into groups of {maxScanPages} pages or fewer.</p>:count>0?<><p className="text-xs font-medium">{count} page{count===1?"":"s"} × {scanRates[mode]} credits = {price} credits</p>
      <p className="text-xs leading-relaxed text-ink-2">Confirm to send page images to Sarvam for processing. Sarvam reports an eight-day retention window. Only scan documents you have permission to share. Credits are deducted when a usable result is ready, even if you discard it.</p>
      {demo?<p className="text-xs text-ink-2">Switch off demo data and sign in to scan.</p>:
        <Button className="w-full" disabled={!!progress} onClick={()=>void submit()}>{progress?"Processing…":"Scan for "+price+" credits"}</Button>}
    </>:!error&&"Counting pages…"}
    <p aria-live="polite" className="text-xs">{progress}</p>
    {error&&<p role="alert" className="text-xs text-bad">{error}</p>}
  </section>
}
