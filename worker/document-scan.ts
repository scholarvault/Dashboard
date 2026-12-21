import JSZip from "jszip";
import {cvSections,maxScanBytes,maxScanPages,scanRates,type ScanMode,type ScanOutput,type ScanEntry} from "../src/lib/scan-price";

const schema = {type:"object", properties:{
  entries:{type:"array", description:"Academic CV entries in document order. Only include explicit evidence. Exclude contact details and personal identifiers. Never invent a qualification or date.",
    items:{type:"object",properties:{
      section:{type:"string",enum:cvSections},
      title:{type:"string",description:"Complete entry including role and institution or original publication citation and DOI. Preserve names as written."},
      year:{type:"string",description:"Date range or year as printed. Leave blank if absent."}
    }}
  }
}};
type Meter = {
  affordable:(n:number)=>Promise<boolean>;
  reserve:(paise:number)=>Promise<{release:()=>void}|{status:number;error:string}>;
  debit:(n:number)=>Promise<boolean>;
  record:(mode:ScanMode,paise:number,charged:number)=>Promise<void>;
};
const inFlight = new Set<string>();
const recent = new Map<string,number>();
const fail = (error:string,status=400)=>Response.json({error},{status});
const clean = (s:unknown)=>typeof s==="string"?s.trim():"";
type Result = {
  result?:{entries?:ScanEntry[]};
  documents?:{pages?:{blocks?:{text?:string}[]}[]}[];
};
export function readResult(mode:ScanMode,data:Result,pages:number):ScanOutput|null {
  if(mode==="extract"){
    const entries=(data.result?.entries??[]).filter(r=>r&&cvSections.includes(r.section)&&clean(r.title))
      .map(r=>({section:r.section,title:clean(r.title),year:clean(r.year)}));
    return entries.length?{entries,text:""}:null;
  }
  const scanned=(data.documents??[]).flatMap(d=>d.pages??[]);
  if(scanned.length!==pages)return null;
  const text=scanned.map(p=>(p.blocks??[]).map(b=>clean(b.text)).filter(Boolean).join("\n")).join("\n\n").trim();
  return text?{text,entries:[]}:null;
}
async function sarvam(files:File[],mode:ScanMode,key:string,signal:AbortSignal) {
  const root="https://api.sarvam.ai/doc-ai/v1/job/";
  const api=async(path:string,body?:FormData)=>{
    const res=await fetch(root+path,{method:body?"POST":"GET",body,signal,redirect:"error",headers:{"api-subscription-key":key}});
    if(!res.ok)throw Error("Provider unavailable");
    return res.json() as Promise<{status:string;job_id:string}&Result>;
  };
  const form=new FormData();
  const zip=new JSZip();
  for(const [i,file] of files.entries()){
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(bytes[0]!==255||bytes[1]!==216||bytes[2]!==255||bytes.at(-2)!==255||bytes.at(-1)!==217)throw Error("Invalid image");
    zip.file("page-"+String(i+1).padStart(3,"0")+".jpg",bytes);
  }
  if(files.length===1)form.append("file",files[0],"page.jpg");
  else form.append("file",new Blob([await zip.generateAsync({type:"arraybuffer"})],{type:"application/zip"}),"pages.zip");
  form.set("language","en-IN");
  form.set("output_format","json");
  if(mode==="extract"){form.set("mode","basic");form.set("schema",JSON.stringify(schema))}
  const job=await api(mode,form);
  if(!job.job_id)throw Error("No job");
  const id=encodeURIComponent(job.job_id);
  for(let i=0;i<42;i++){
    await new Promise(resolve=>setTimeout(resolve,i<4?1500:3000));
    if(signal.aborted)throw Error("Cancelled");
    const {status}=await api(id+"/status");
    if(status==="completed")return readResult(mode,await api(id+"/results"),files.length);
    if(["failed","rejected","partially_completed","cancelled","expired"].includes(status))return null;
  }
  return null;
}
export async function documentScan(req:Request,user:string,key:string|undefined,meter:Meter,run=sarvam) {
  if(!key)return fail("Document scanning is unavailable.",503);
  if(!user)return fail("Sign in first.",401);
  if(Number(req.headers.get("content-length"))>maxScanBytes+65536)return fail("Choose a smaller document.",413);
  const form=await req.formData().catch(()=>null);
  const mode=form?.get("mode");
  const id=String(form?.get("requestId")??"");
  if(!form||!(mode==="parse"||mode==="extract")||!/^[-a-f0-9]{36}$/i.test(id))return fail("Invalid scan request.");
  const files=form.getAll("page");
  if(!files.length||files.length>maxScanPages||!files.every((f):f is File=>typeof f!=="string"&&f.type==="image/jpeg"&&f.size>0)
    ||files.reduce((n,f)=>n+f.size,0)>maxScanBytes)return fail("Choose up to 20 pages under 10 MB.");
  const cost=files.length*scanRates[mode], paise=files.length*(mode==="extract"?100:50);
  if(form.get("acceptedCredits")!==String(cost))return fail("Review the updated credit price.",409);
  const trace=user+":"+id;
  for(const [k,until] of recent)if(until<Date.now())recent.delete(k);
  if(inFlight.has(user)||recent.has(trace))return fail("This scan is already running or was recently submitted.",409);
  inFlight.add(user);
  let release:(()=>void)|undefined, submitted=false, settled=false;
  try {
    if(!await meter.affordable(cost))return fail("Add credits to scan these pages.",402);
    const permit=await meter.reserve(paise);
    if("error" in permit)return fail(permit.error,permit.status);
    release=permit.release;
    submitted=true;
    const result=await run(files,mode,key,AbortSignal.any([req.signal,AbortSignal.timeout(135000)]));
    if(!result||req.signal.aborted)return fail("No usable result. No credits charged.",422);
    recent.set(trace,Date.now()+600000);
    let paid=false;
    try {paid=await meter.debit(cost)}
    catch {return fail("Payment status unknown. Check your balance before retrying.",503)}
    if(!paid)return fail("Balance changed. Add credits to continue.",402);
    settled=true;
    return Response.json({...result,charged:cost},{headers:{"Cache-Control":"no-store"}});
  }catch{return fail("Could not complete this scan. No credits charged.",502)}
  finally{
    if(submitted)await meter.record(mode,paise,settled?cost:0).catch(()=>{});
    release?.();inFlight.delete(user);
  }
}
