import type {SupabaseClient} from '@supabase/supabase-js'

const reserved=new Set(('admin api app auth accounts clerk www mail mx webmail support help login signin preview staging test dashboard pay payment billing cdn static assets status docs blog events organizer security scholarvault smtp pop imap ftp autodiscover autoconfig aihealth aihealth2027 researchintegrity2026 appliedaisummit2027 isiaisgs2026 agtech crm founder listmonk wa whatsapp-api outreach news resend sign shyam clk clk2 clkmail brevo1 brevo2').split(' '))
export const validLabel=(s:unknown):s is string=>typeof s==='string'&&/^[a-z][a-z0-9-]{1,61}[a-z0-9]$/.test(s)&&!s.includes('--')&&!reserved.has(s)
export const domainTable='conference_site_domains'
export function conferenceLabel(host:string){
 const label=host.split('.')[0]
 return host===label+'.scholarvault.in'&&validLabel(label)?label:null
}
export async function lookupDomain(db:SupabaseClient,label:string){
 if(!validLabel(label))return null
 const {data,error}=await db.from(domainTable).select('conference_editions!inner(slug)').eq('label',label).eq('connected',true).maybeSingle()
 if(error)throw Error('Domain lookup failed')
 const edition=data?.conference_editions as unknown as {slug:string}|undefined
 return edition?.slug??null
}

// A new binding uses the production Worker only. Never replace another site's DNS.
export async function attachAddress(label:string,token:string,existing:boolean,reserve:(()=>Promise<boolean>)|null,send:typeof fetch=fetch){
 if(!validLabel(label)||!token)throw Error('Invalid address configuration')
 const host=label+'.scholarvault.in'
 const zone='ec6359a12bfd8e4e0179496b873c9737'
 const domains='/accounts/363ec61736aaf93f9878217adaccfa38/workers/domains'
 const request=async(path:string,body?:object)=>{
  const response=await send('https://api.cloudflare.com/client/v4'+path,{
   method:body?'PUT':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
   redirect:'error',signal:AbortSignal.timeout(8000),body:body?JSON.stringify(body):undefined})
  if(!response.ok)throw Error('Cloudflare unavailable')
  const data=await response.json() as {success:boolean,result:unknown}
  if(!data.success)throw Error('Cloudflare rejected domain')
  return data.result
 }
 const bindings=await request(domains+'?hostname='+host)
 if(!Array.isArray(bindings))throw Error('Invalid response')
 const prior=bindings.find(x=>x.hostname===host)
 if(prior)return existing&&prior.service==='dashboard'&&prior.zone_id===zone&&prior.enabled!==false
 const records=await request('/zones/'+zone+'/dns_records?name='+host)
 if(!Array.isArray(records)||records.length)return false
 if(!reserve)return true // Read-only availability check. Never reserves or attaches.
 if(!existing&&!await reserve())return false
 const bound=await request(domains,{hostname:host,service:'dashboard',zone_id:zone}) as Record<string,unknown>
 if(bound.hostname!==host||bound.service!=='dashboard'||bound.enabled===false)throw Error('Domain not attached')
 return true
}

// Preview diagnostics use one fixed candidate and cache only a boolean.
let probe:{expires:number;result:Promise<boolean>}|undefined
export function studioReadCheck(token?:string){
 if(!token)return Promise.resolve(false)
 if(!probe||probe.expires<Date.now()){
  probe={expires:Date.now()+60000,result:attachAddress('studio-check-2027',token,false,null).then(()=>true,()=>false)}
 }
 return probe.result
}
