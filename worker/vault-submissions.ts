/** Private conference originals exposed in the Vault as immutable links.
 * Never clone, claim, mutate or issue a public URL for a manuscript. */
import type {SupabaseClient} from "@supabase/supabase-js";
import {myPaper,myPaperRows} from "./paper-access.ts";

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BUCKET="conference-submissions";
const MIME={pdf:"application/pdf",docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document"} as const;
export const LINKED_VAULT_COLUMNS="id,conference_edition_id,submission_number,submitted_at,edition:conference_editions(name,short_name),versions:conference_submission_versions(id,version_number,original_filename,mime_type,file_size,checksum,storage_bucket,storage_path,created_at)";

type VersionRow={id?:unknown;version_number?:unknown;original_filename?:unknown;mime_type?:unknown;file_size?:unknown;checksum?:unknown;storage_bucket?:unknown;storage_path?:unknown;created_at?:unknown};
type PaperRow={id?:unknown;conference_edition_id?:unknown;submission_number?:unknown;submitted_at?:unknown;edition?:{name?:unknown;short_name?:unknown}|null;versions?:VersionRow[]};
type Env=Parameters<typeof myPaper>[2];
export type LinkedVaultSummary={id:string;name:string;type:"pdf"|"docx";category:"Sent copy";size:number;sha:string|null;folder:null;createdAt:string;updatedAt:string;sent:{reference:string;edition:string;version:number}};

export function linkedVaultVersionId(id:string){
 const v=id.startsWith("sent-")?id.slice(5):"";
 return UUID.test(v)?v:null;
}
function fileFor(p:PaperRow,v:VersionRow){
 if(typeof p.id!=="string"||!UUID.test(p.id)||typeof p.conference_edition_id!=="string"||!UUID.test(p.conference_edition_id)||typeof v.id!=="string"||!UUID.test(v.id)||v.storage_bucket!==BUCKET||typeof v.storage_path!=="string")return null;
 const parts=v.storage_path.split("/");
 // All canonical native guest, HTML guest and account versions are stored
 // beneath the edition and that specific submission. Don't trust arbitrary paths.
 if(parts[0]!==p.conference_edition_id||!parts.slice(1,-1).includes(p.id)||parts.some(x=>!x||x==="."||x===".."||x.includes("\\")))return null;
 const type=v.mime_type===MIME.pdf?"pdf":v.mime_type===MIME.docx?"docx":null;
 const number=Number(v.version_number),size=Number(v.file_size);
 if(!type||!Number.isInteger(number)||number<1||!Number.isSafeInteger(size)||size<1||size>50*1024*1024)return null;
 const raw=String(v.original_filename??"").replace(/[\\/\x00-\x1f\x7f]/g," ").trim().slice(0,180);
 const name=raw&&raw.toLowerCase().endsWith("."+type)?raw:`abstract-v${number}.${type}`;
 const time=typeof v.created_at==="string"&&Number.isFinite(Date.parse(v.created_at))?v.created_at:typeof p.submitted_at==="string"?p.submitted_at:null;
 if(!time||!Number.isFinite(Date.parse(time)))return null;
 const ref=typeof p.submission_number==="string"?p.submission_number:"";
 if(!ref||!/^[a-z0-9_-]{4,100}$/i.test(ref))return null;
 const sha=typeof v.checksum==="string"&&/^[0-9a-f]{64}$/i.test(v.checksum)?v.checksum.toLowerCase():null;
 const doc:LinkedVaultSummary={id:`sent-${v.id}`,name,type,category:"Sent copy",size,sha,folder:null,createdAt:time,updatedAt:time,sent:{reference:ref,edition:String(p.edition?.short_name||p.edition?.name||"Conference"),version:number}};
 return {doc,storagePath:v.storage_path,mime:MIME[type]};
}
/** Internal shape helper. Only consume rows returned by the paper access resolver. */
export function linkedVaultDocuments(papers:PaperRow[]){
 const out=new Map<string,LinkedVaultSummary>();
 for(const p of papers)for(const v of Array.isArray(p.versions)?p.versions:[]){
  const f=fileFor(p,v);if(f)out.set(f.doc.id,f.doc);
 }
 return [...out.values()].sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt)||a.id.localeCompare(b.id));
}
export async function listLinkedVaultDocuments(db:SupabaseClient,userId:string,env:Env,origin:string){
 const r=await myPaperRows(db,userId,env,origin,LINKED_VAULT_COLUMNS);
 return {data:r.error?[]:linkedVaultDocuments(r.data),error:r.error};
}
/** A guessed version ID cannot authorize itself. First resolve the paper,
 * independently check current account/verified guest access, and only use
 * the matching immutable version from that authorized submission. */
export async function findLinkedVaultVersion(db:SupabaseClient,userId:string,env:Env,origin:string,id:string,readPaper:typeof myPaper=myPaper){
 const versionId=linkedVaultVersionId(id);
 if(!userId||!versionId)return {data:null,error:null};
 const lookup=await db.from("conference_submission_versions").select("submission_id").eq("id",versionId).maybeSingle();
 if(lookup.error)return {data:null,error:lookup.error};
 if(!lookup.data?.submission_id)return {data:null,error:null};
 const access=await readPaper(db,userId,env,origin,LINKED_VAULT_COLUMNS,{id:lookup.data.submission_id});
 if(access.error)return {data:null,error:access.error};
 const p=access.data as PaperRow|null;
 if(!p||p.id!==lookup.data.submission_id)return {data:null,error:null};
 const v=(Array.isArray(p.versions)?p.versions:[]).find(x=>x.id===versionId);
 return {data:v?fileFor(p,v):null,error:null};
}
export function vaultAttachmentDisposition(name:string){
 const safe=name.replace(/[\\/"\x00-\x1f\x7f]/g," ").trim().slice(0,180)||"document";
 const ascii=safe.replace(/[^\x20-\x7e]/g,"_");
 const encoded=encodeURIComponent(safe).replace(/['()*]/g,c=>"%"+c.charCodeAt(0).toString(16).toUpperCase());
 return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}
