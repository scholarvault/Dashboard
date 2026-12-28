import {formContact,contactFields} from "../../../../../../src/lib/abstractContact";
import { createHash, createHmac } from "node:crypto";
export const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const TOKEN=/^[0-9a-f]{64}$/i;
export const hash=(v:string)=>createHash("sha256").update(v).digest("hex");
export const sign=(key:string,v:string)=>createHmac("sha256",key).update(v).digest("hex");
export class GuestError extends Error { constructor(message:string,public status=422){super(message);} }
export function normEmail(v:unknown){const e=String(v??"").trim().toLowerCase();if(e.length>254||!/^([^\s@]+)@([^\s@]+)\.([^\s@]+)$/.test(e))throw new GuestError("Enter a valid email address.");return e;}
export function string(v:unknown,min:number,max:number,label:string){const s=String(v??"").trim();if(s.length<min||s.length>max)throw new GuestError(`Enter a valid ${label}.`);return s;}
export function attempt(v:unknown){const s=String(v??"");if(!UUID.test(s))throw new GuestError("Reload the form to start a new attempt.");return s;}
function origin(v:unknown){try{const u=new URL(String(v));return u.protocol==="https:"||(u.protocol==="http:"&&["localhost","127.0.0.1"].includes(u.hostname))?u.origin:null;}catch{return null;}}
export function requestOrigin(req:Request,edition:{website_url?:unknown;allowed_embed_origins?:unknown},sameOriginOnly=false){
 const own=new URL(req.url).origin;
 const given=req.headers.get("origin");
 // Same-origin GET has no Origin; a browser mutation must prove its origin.
 if(!given&&req.method==="GET")return null;
 if(!given||origin(given)!==given)throw new GuestError("Request origin is not approved.",403);
 const allowed=new Set([own,...(sameOriginOnly?[]:[edition.website_url,...(Array.isArray(edition.allowed_embed_origins)?edition.allowed_embed_origins:[])])].map(origin).filter(Boolean));
 if(!allowed.has(given))throw new GuestError("Request origin is not approved.",403);
 return given;
}
export function cors(response:Response,allowed:string|null) {
 if (!allowed)return response;
 const h=new Headers(response.headers);h.set("Access-Control-Allow-Origin",allowed);h.set("Vary","Origin");h.set("Access-Control-Allow-Methods","GET, POST, OPTIONS");h.set("Access-Control-Allow-Headers","Content-Type");
 return new Response(response.body,{status:response.status,headers:h});
}
export function bounded(req:Request,max:number){const len=req.headers.get("content-length");if(len&&(!/^\d+$/.test(len)||Number(len)>max))throw new GuestError("Request is too large.",413);}
export function isOpen(e:Record<string,unknown>,mode:"submission"|"registration",now=Date.now()){
 const statuses=mode==="submission"?["published","submission_open","live"]:["published","submission_open","registration_open","live"];
 const opens=e[mode+"_opens_at"], closes=e[mode+"_closes_at"];
 const settings=e.settings as Record<string,unknown>|null|undefined;
 // Production guest checkout does not consult legacy paymentsEnabled; the edition and category windows remain authoritative.
 const enabled=mode==="submission"?settings?.guest_intake_enabled!==false:true;
 return enabled&&statuses.includes(String(e.status))&&(!opens||new Date(String(opens)).getTime()<=now)&&(!closes||new Date(String(closes)).getTime()>=now);
}
export function abstractWords(e:Record<string,unknown>){
 const s=e.settings as Record<string,unknown>|null|undefined;
 const config=s?.abstract_words as {min?:unknown;max?:unknown}|undefined;
 const min=Number(config?.min??s?.abstract_min_words??0),max=Number(config?.max??s?.abstract_max_words??0);
 return Number.isInteger(min)&&Number.isInteger(max)&&min>0&&max>=min&&max<=2000?{min,max}:null;
}
export function validateAbstract(form:FormData,e:Record<string,unknown>){
 const rawTitle=form.get("title"),rawAbstract=form.get("abstract");
 if(typeof rawTitle!=="string"||typeof rawAbstract!=="string")throw new GuestError("Enter a title and abstract as text.");
 const title=string(rawTitle,5,500,"title"),abstract=string(rawAbstract,50,10000,"abstract"),name=string(form.get("author_name"),2,150,"author name"),email=normEmail(form.get("author_email")),track=String(form.get("track_id")??"");
 const normalized=(v:string)=>v.trim().replace(/\s+/gu," ").toLowerCase();
 if(normalized(title)===normalized(abstract))throw new GuestError("The paper title and abstract must be different.");
 if(!UUID.test(track))throw new GuestError("Select a conference track.");
 const words=abstract.split(/\s+/u).length,limits=abstractWords(e);
 if(limits&&(words<limits.min||words>limits.max))throw new GuestError(`This conference requires ${limits.min}–${limits.max} words.`);
 const keywords=Array.from(new Set(String(form.get("keywords")??"").split(",").map(v=>v.trim()).filter(Boolean)));
 if(keywords.length<3||keywords.length>8||keywords.some(v=>v.length>60))throw new GuestError("Enter 3–8 keywords separated by commas.");
 if(form.get("ethics_confirmed")!=="true")throw new GuestError("Confirm the authorship and ethics declaration.");
 let coauthors=String(form.get("coauthors")??"").trim();
 if(coauthors.length>3000)throw new GuestError("Co-author details are too long.");
 let contact;
 try{contact=formContact(form)}catch(err){throw new GuestError((err as Error).message)}
 return {...(contact?{alternate:contactFields(contact)}:{}),title,abstract,name,email,track,keywords,coauthors,institution:string(form.get("institution"),0,250,"institution"),country:string(form.get("country"),0,100,"country"),studentGrant:form.get("student_grant")==="yes",attemptId:attempt(form.get("attempt_id"))};
}
