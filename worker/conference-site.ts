import {attachAddress,domainTable,validLabel} from './studio-domain.ts'
import type { SupabaseClient } from '@supabase/supabase-js'

// Connect the custom domain in Cloudflare only after publication. The original
// aihealth hostname stays on the archive. No hostname fallback to arbitrary slugs.
export const siteHosts:Readonly<Record<string,string>>={'aihealth2027.scholarvault.in':'icahcr-2027'}
export function domainTarget(url:URL,resolved?:string){
 const slug=resolved??(Object.hasOwn(siteHosts,url.hostname)?siteHosts[url.hostname]:null)
 if(!slug)return null
 if(url.pathname==='/')return {slug,kind:'site'}
 if([ '/trust-badge','/applications','/leads'].some(path=>url.pathname==='/api/conferences/'+slug+path))return {slug,kind:'api'}
 if(['/submit','/register','/guest/access'].some(path=>url.pathname==='/c/'+slug+path))return {slug,kind:'app'}
 return {slug,kind:'missing'}
}
const table='conference_site_versions'
const statuses=['published','submission_open','registration_open','review','live','completed']
const allowed=new Set(('content preset layout texture accent dark run respond depth world profiles passesOn speed density navigation phoneMenu phoneHeader story highlight buttonStyle entrance trackMode audience laser veil cell radius coverage zoom intensity photo strength focusX focusY tagline background order sections').split(' '))
const photo=(s:unknown)=>typeof s==='string'&&/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(s)?s:''
const clean=(s:unknown,max:number)=>typeof s==='string'?s.slice(0,max):''
export function siteDesign(value:unknown,slug:string){
 if(!value||typeof value!=='object')return null
 const raw=value as Record<string,unknown>
 if(raw.editionSlug!==slug||!/^#[0-9a-f]{6}$/i.test(String(raw.accent))||typeof raw.layout!=='string')return null
 const design:Record<string,unknown>={editionSlug:slug}
 for(const [k,v] of Object.entries(raw)){
  if(!allowed.has(k))continue
  if(k==='content'&&v&&typeof v==='object'){
   const c=v as Record<string,unknown>
   const hero=c.hero as Record<string,unknown>|undefined
   const pages:Record<string,unknown>={},labels:Record<string,string>={}
   for(const [id,page] of Object.entries(c.pages||{}))if(/^[a-z0-9-]{1,48}$/.test(id)&&page&&typeof page==='object')pages[id]={title:clean(page.title,160),body:clean(page.body,6000),closing:clean(page.closing,1600)}
   for(const [id,label] of Object.entries(c.labels||{}))if(/^[a-z-]{1,48}$/.test(id))labels[id]=clean(label,90)
   design.content={hero:{headline:clean(hero?.headline,160),theme:clean(hero?.theme,240),quote:clean(hero?.quote,360),eyebrow:clean(hero?.eyebrow,110)},pages,labels}
  }else if(k==='photo')design.photo=photo(v)
  else if(k==='order')design.order=Array.isArray(v)?v.filter(x=>typeof x==='string'&&/^[a-z-]{1,50}$/.test(x)).slice(0,60):[]
  else if(k==='sections'){
   const sections:Record<string,unknown>={}
   for(const [id,item] of Object.entries(v||{})){
    if(!/^[a-z-]{1,50}$/.test(id)||!item||typeof item!=='object')continue
    sections[id]={treatment:clean(item.treatment,20),reference:clean(item.reference,2000),notes:clean(item.notes,500),title:clean(item.title,110),copy:clean(item.copy,1400),alt:clean(item.alt,180),image:photo(item.image),hidden:item.hidden===true}
   }
   design.sections=sections
  }else if(typeof v==='boolean'||typeof v==='number')design[k]=v
  else if(typeof v==='string')design[k]=clean(v,k==='tagline'?250:64)
 }
 return design
}
type Edition={id:string;slug:string;status?:unknown;starts_at?:unknown}
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}})
export async function manageSite(req:Request,db:SupabaseClient,edition:Edition,userId:string,access?:{admin:boolean;token?:string}){
 const fail=()=>reply({error:'Website storage is unavailable. Your local design is unchanged.'},503)
 const query=()=>db.from(table).select('revision,action,created_at').eq('conference_edition_id',edition.id).order('revision',{ascending:false})
 const latest=await query().limit(15)
 if(latest.error)return fail()
 const revision=latest.data[0]?.revision??0
 const binding=access?await db.from(domainTable).select('label,connected').eq('conference_edition_id',edition.id).maybeSingle():null
 if(binding?.error)return fail()
 const label=binding?.data?.label as string|undefined
 const connected=binding?.data?.connected===true
 const domain={label,connected,preview:new URL(req.url).hostname!=='app.scholarvault.in',admin:!!access?.admin,canBind:!!(access?.admin&&access.token&&new URL(req.url).origin==='https://app.scholarvault.in')}
 const version=(id:number)=>db.from(table).select('design').eq('conference_edition_id',edition.id).eq('revision',id).maybeSingle()
 if(req.method==='GET'){
  const check=new URL(req.url).searchParams.get('checkAddress')
  if(check!==null){
   if(!access?.admin)return reply({error:'Platform administrator required.'},403)
   if(!validLabel(check))return reply({error:'This name is reserved or invalid. Choose another.'},400)
   if(label&&label!==check)return reply({error:'This edition already has a reserved address.'},409)
   if(connected)return reply({available:true,connected:true})
   const taken=await db.from(domainTable).select('label').eq('label',check).maybeSingle()
   if(taken.error)return fail()
   if(taken.data&&!label)return reply({available:false})
   try{return reply({available:await attachAddress(check,access.token||'',!!label,null)})}
   catch{return reply({error:'Cloudflare could not check this address. Verify domain and DNS permissions.'},503)}
  }
  const id=Number(new URL(req.url).searchParams.get('revision')||revision)
  if(!id)return reply({...domain,revision,history:[],design:null})
  const row=await version(id)
  const live=await query().neq('action','draft').limit(1)
  if(row.error||live.error)return fail()
  if(!row.data)return reply({error:'Version not found.'},404)
  return reply({...domain,revision,history:latest.data,design:row.data.design,published:live.data[0]?.action==='publish'?live.data[0].revision:null})
 }
 if(!req.headers.get('content-type')?.includes('application/json'))return reply({error:'JSON required.'},415)
 const body=await req.text()
 if(new TextEncoder().encode(body).length>2700000)return reply({error:'Reduce image sizes before saving.'},413)
 let input
 try{input=JSON.parse(body)}catch{return reply({error:'Invalid request.'},400)}
 if(!input||!['draft','publish','offline'].includes(input.action))return reply({error:'Unknown action.'},400)
 const conflict=()=>reply({error:'A newer version exists. Reopen Studio before saving.'},409)
 if(input.revision!==revision)return conflict()
 if(input.action==='publish'&&(!statuses.includes(String(edition.status))||!edition.starts_at))return reply({error:'Set the event date and publish the edition in Organizer first.'},409)
 if(input.action!=='draft'&&new URL(req.url).hostname!=='app.scholarvault.in'&&!['localhost','127.0.0.1'].includes(new URL(req.url).hostname))return reply({error:'Publish from the production Organizer workspace.'},403)
 const design=siteDesign(input.design,edition.slug)
 if(!design)return reply({error:'Check the design and edition.'},400)
 if(input.action==='publish'&&(input.label||label)){
  const requested=input.label||label
  if(!validLabel(requested)||label&&label!==requested)return reply({error:'Choose a valid, unreserved address. Existing addresses stay with their edition.'},400)
  if(!connected&&!access?.admin)return reply({error:'A platform admin must connect the first address.'},403)
  if(!connected){
   if(new URL(req.url).origin!=='https://app.scholarvault.in'||!access?.token)return reply({error:'Connect addresses in the production admin workspace.'},403)
   const reserve=async()=>{
    const claim=await db.from(domainTable).insert({label:requested,conference_edition_id:edition.id,created_by:userId})
    if(claim.error&&claim.error.code!=='23505')throw Error('Reservation failed')
    return !claim.error
   }
   try{
    if(!await attachAddress(requested,access.token,!!label,reserve))return reply({error:'Address unavailable. Reopen Studio to check the reservation.'},409)
   }catch{return reply({error:'Could not connect the address. Check Cloudflare configuration and retry.'},503)}
   const saved=await db.from(domainTable).update({connected:true}).eq('label',requested).eq('conference_edition_id',edition.id)
   if(saved.error)return fail()
  }
 }
 const result=await db.from(table).insert({conference_edition_id:edition.id,revision:revision+1,action:input.action,design,created_by:userId})
 if(result.error)return result.error.code==='23505'?conflict():fail()
 return reply({revision:revision+1,action:input.action,label:label||(input.action==='publish'?input.label:undefined)})
}
const escape=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
export function renderSite(template:string,slug:string,design:unknown,record:Record<string,unknown>,origin:string){
 const safe=siteDesign(design,slug)
 if(!safe||record.slug!==slug||!statuses.includes(String(record.status))||!Array.isArray(record.websitePeople)||!Array.isArray(record.tracks)||!Array.isArray(record.fees))return null
 for(const section of Object.values((safe.sections||{}) as Record<string,Record<string,unknown>>)){
  delete section.reference;delete section.notes
 }
 const branded=new URL(origin).hostname.endsWith('.scholarvault.in')&&!['app.scholarvault.in','preview.app.scholarvault.in'].includes(new URL(origin).hostname)
 const canonical=branded?origin+'/':origin+'/events/'+slug
 const seed={slug,publicSite:true,simulation:origin==='https://preview.app.scholarvault.in',origin,siteDesign:safe,record,name:record.name,short:record.short||record.name,description:record.description||'',subtitle:record.organization||'ScholarVault'}
 const json=JSON.stringify(seed).replaceAll('<','\\u003c')
 return template.replace(/<title>[^<]*<\/title>/,()=>'<title>'+escape(String(record.name))+' · ScholarVault</title><link rel="canonical" href="'+canonical+'"><meta name="description" content="'+escape(String(record.description||record.name).slice(0,160))+'">')
 .replace('noindex,nofollow',branded||origin==='https://app.scholarvault.in'?'index,follow':'noindex,nofollow')
 .replace('{"studioRuntime":true}',()=>json)
}
export function showcase(template:string){
 // Public preview contains only synthetic content and never reads unpublished data.
 const slug='icahcr-2027'
 const tracks=['Clinical AI validation, diagnostics and medical imaging','Generative AI in clinical workflows and drug research','Privacy, ethics, reproducibility and patient safety','Digital health, public health and equitable healthcare']
 return renderSite(template,slug,{editionSlug:slug,layout:'split',accent:'#006958',background:'Silk waves',tagline:'Responsible AI: From Research Evidence to Clinical Impact',entrance:'expand',trackMode:'accordion'},{
  slug,short:'ICAHCR 2027',name:'AI in Healthcare & Clinical Research',mode:'Virtual',status:'submission_open',
  organization:'ScholarVault · Second edition',announcement:{title:'Test website · Dates and fees are unconfirmed. Forms are simulated.'},
  tracks:tracks.map((name,i)=>({name,id:'demo-'+i})),websitePeople:[],fees:[{name:'Sample pass',currency:'INR',amount:100,id:'sample'}],open:{registration:true,abstracts:true}
 },'https://preview.app.scholarvault.in')
}
export async function serveSite(request:Request,slug:string,db:SupabaseClient,asset:Fetcher,feed:()=>Promise<Response>){
 const unavailable=(status=503)=>new Response(status===404?'Conference site unavailable.':'Please try again shortly.',{status,headers:{'Cache-Control':'no-store'}})
 try{
  const ed=await db.from('conference_editions').select('id,status').eq('slug',slug).maybeSingle()
  if(ed.error)return unavailable()
  if(!ed.data||!statuses.includes(ed.data.status))return unavailable(404)
  const row=await db.from(table).select('design,action').eq('conference_edition_id',ed.data.id).neq('action','draft').order('revision',{ascending:false}).limit(1).maybeSingle()
  if(row.error)return unavailable()
  if(row.data?.action!=='publish')return unavailable(404)
  const origin=new URL(request.url).origin
  const [runtime,res]=await Promise.all([asset.fetch(new Request(origin+'/studio-runtime.txt')),feed()])
  if(!runtime.ok||!res.ok)return unavailable()
  const template=await runtime.text()
  if(!template.includes('{"studioRuntime":true}'))return unavailable()
  const page=renderSite(template,slug,row.data.design,await res.json(),origin)
  if(!page)return unavailable()
  return new Response(request.method==='HEAD'?null:page,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'strict-origin-when-cross-origin','Content-Security-Policy':"default-src 'none'; base-uri 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src data: https:; connect-src 'self'; form-action 'none'; frame-ancestors 'none'"}})
 }catch{return unavailable()}
}
