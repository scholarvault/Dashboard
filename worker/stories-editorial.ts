/** Editorial workflow: discoveries are metadata candidates, never public until a verified administrator approves.
 * All database access uses the existing Worker service-role client. No client-supplied identity is trusted.
 */
import type { Context, Hono } from 'hono';
import type { SupabaseClient } from '@supabase/supabase-js';
import { discoverStories, STORY_SOURCES, type StoryCandidate } from './stories-ingest';
import { summarizeStoryCandidate } from './stories-summary';
// Existing Worker uses Hono<{Bindings: Env; Variables: Vars}>; following the local mount pattern.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type C=Context<any>;
type Helpers={isPlatformAdmin:(c:C)=>Promise<boolean>};
const TABLE='story_editorial_items', HEALTH='story_source_health', PREF='story_reader_preferences', SUGGESTIONS='story_source_suggestions', CONTROLS='story_source_controls';
const COVERS=new Set(['campus','code','compute','lab','library','models','research','venture']);
const STORY_REGIONS=new Set(['Global','India','United States','Asia','Indonesia']);
const PAGES=new Set(['cite','venue','ask','studio','cv','polish','map','integrity','numbers']);
const ID=/^[a-z0-9-]{1,72}$/;
const LOOPBACK=new Set(['localhost','127.0.0.1','[::1]']);
const ALLOWED_FIELDS=['title','category','region','topics','source','url','cover','intro','points','action','page','date','originalTitle','sourcePublishedAt','editorNotes'] as const;
const keys=['interests','read','saved','hidden','followed'] as const;
type PrefKey=typeof keys[number];
export type StoryPreferences={region:string;interests:string[];read:string[];saved:string[];hidden:string[];followed:string[];briefing:{day:string;ids:string[]}};
export const defaultStoryPreferences=():StoryPreferences=>({region:'Profile',interests:[],read:[],saved:[],hidden:[],followed:[],briefing:{day:'',ids:[]}});
const plainObject=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const validText=(x:unknown,max:number,allowEmpty=false):x is string=>typeof x==='string'&&x.length<=max&&(allowEmpty||x.trim().length>0)&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]|<\/?[A-Za-z][^>]*>/.test(x);
const str=(x:unknown,max:number,allowEmpty=false)=>{if(!validText(x,max,allowEmpty))throw Error('Invalid text field.');return x.trim();};
const list=(x:unknown,max:number,length:number)=>{if(!Array.isArray(x)||x.length>length)throw Error('Invalid list.');return [...new Set(x.map(y=>str(y,max)))];};
const time=(x:unknown):string|null=>{if(x===null||x===undefined||x==='')return null;if(typeof x!=='string'||x.length>45||!Number.isFinite(Date.parse(x)))throw Error('Invalid date.');return new Date(x).toISOString();};
const day=(x:unknown,empty=false):string=>{if(empty&&x==='')return '';if(typeof x!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(x)||!Number.isFinite(Date.parse(x+'T00:00:00Z'))||new Date(x+'T00:00:00Z').toISOString().slice(0,10)!==x)throw Error('Invalid briefing day.');return x;};
const cap=(key:PrefKey)=>key==='interests'||key==='followed'?200:2000;
export function canonicalStoryUrl(raw:unknown):string {
  const src=str(raw,2048);let u:URL;try{u=new URL(src);}catch{throw Error('Use a valid HTTPS source URL.');}
  if(u.protocol!=='https:'||u.username||u.password||u.port||!u.hostname.includes('.')||/^(?:\d{1,3}\.){3}\d{1,3}$/.test(u.hostname)||u.hostname.endsWith('.local')||u.hostname.endsWith('.internal')||u.hostname.endsWith('.localhost')||u.hostname==='localhost')throw Error('Use a public HTTPS source URL.');
  u.hash='';for(const k of [...u.searchParams.keys()])if(/^utm_/i.test(k)||/^(fbclid|gclid|msclkid|mc_cid|mc_eid|igshid)$/i.test(k))u.searchParams.delete(k);
  u.searchParams.sort();if(u.pathname!=='/')u.pathname=u.pathname.replace(/\/+$/,'');if(u.hostname==='doi.org')u.pathname=u.pathname.toLowerCase();if(u.hostname==='arxiv.org'&&u.pathname.startsWith('/abs/'))u.pathname=u.pathname.replace(/v\d+$/,'');return u.href;
}
async function storyId(canonical:string){const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical));return 'story-'+Array.from(new Uint8Array(digest).slice(0,16),b=>b.toString(16).padStart(2,'0')).join('');}
export function normalizeEditorial(raw:unknown, partial=false):Record<string,unknown>{
  if(!plainObject(raw)||Object.keys(raw).some(k=>!(ALLOWED_FIELDS as readonly string[]).includes(k)))throw Error('Invalid editorial fields.');
  const out:Record<string,unknown>={};
  const check=(name:string,fn:(v:unknown)=>unknown,target=name)=>{if(name in raw)out[target]=fn(raw[name]);};
  check('title',x=>str(x,500));check('originalTitle',x=>str(x,500),'original_title');check('category',x=>{const s=str(x,80);if(['For you','Saved'].includes(s))throw Error('Choose a story category.');return s;});check('region',x=>{const s=str(x,80);if(!STORY_REGIONS.has(s))throw Error('Choose a supported editorial region.');return s;});check('topics',x=>list(x,120,20));check('source',x=>str(x,160));check('url',x=>{const u=canonicalStoryUrl(x);out.canonical_url=u;return str(x,2048);});check('cover',x=>{const s=str(x,80);if(!COVERS.has(s))throw Error('Choose a local cover.');return s;});check('intro',x=>str(x,1200,true));check('points',x=>list(x,1200,8));check('action',x=>str(x,160,true));check('page',x=>{if(x===null||x==='')return null;const p=str(x,20);if(!PAGES.has(p))throw Error('Choose a known tool.');return p;});check('date',x=>x===null||x===''?null:str(x,80));check('sourcePublishedAt',time,'source_published_at');check('editorNotes',x=>str(x,3000,true),'editor_notes');
  if(!partial){for(const k of ['title','category','region','source','url','cover'])if(!(k in out))throw Error('Complete the required story fields.');out.original_title??=out.title;out.topics??=[];out.intro??='';out.points??=[];out.action??='';out.editor_notes??='';}
  return out;
}
// A source title can contain mathematical symbols, but editorial text is always rendered as text (not publisher HTML).
const canApprove=(r:Record<string,unknown>)=>['title','category','region','source','url','cover','intro','action','original_title'].every(k=>typeof r[k]==='string'&&String(r[k]).trim())&&Array.isArray(r.points)&&r.points.length>0;
export function transitionStory(row:Record<string,unknown>,action:unknown,actor:string,when?:unknown,now=new Date().toISOString()):Record<string,unknown>{
  const from=row.status;
  if(action==='approve'&&(from==='pending'||from==='draft')){if(!canApprove(row))throw Error('Fill in the title, source, cover, summary, points and action before approval.');return {status:'approved',approved_by:actor,approved_at:now,scheduled_for:null};}
  if(action==='schedule'&&from==='approved'){const date=time(when);if(!date||date<=now)throw Error('Choose a future publication time.');return {status:'scheduled',scheduled_for:date};}
  if(action==='publish'&&from==='approved')return {status:'published',published_at:now,scheduled_for:null};
  if(action==='archive'&&from!=='archived')return {status:'archived',scheduled_for:null};
  if(action==='reopen'&&(from==='archived'||from==='published'))return {status:'draft',approved_by:null,approved_at:null,scheduled_for:null,published_at:null};
  throw Error('That transition is not allowed; refresh and review the current status.');
}
const fmtDate=(s:unknown)=>typeof s==='string'&&Number.isFinite(Date.parse(s))?new Date(s).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}):undefined;
function storyDto(r:Record<string,unknown>){return {id:r.id,title:r.title,category:r.category,region:r.region,topics:r.topics??[],source:r.source,url:r.url,cover:r.cover,intro:r.intro,points:r.points??[],action:r.action,...(r.page?{page:r.page}:{}),date:r.date??fmtDate(r.source_published_at)??fmtDate(r.published_at),publishedAt:r.published_at??null,originalTitle:r.original_title??r.title,sourcePublishedAt:r.source_published_at??null};}
const editorialDto=(r:Record<string,unknown>)=>({...storyDto(r),originalTitle:r.original_title,sourceKey:r.source_key,canonicalUrl:r.canonical_url,status:r.status,sourcePublishedAt:r.source_published_at??null,scheduledFor:r.scheduled_for??null,approvedBy:r.approved_by??null,approvedAt:r.approved_at??null,updatedAt:r.updated_at,createdAt:r.created_at,editorNotes:r.editor_notes??''});
function healthDtos(rows:Record<string,unknown>[],disabled=new Set<string>()){const m=new Map(rows.map(r=>[r.source_key,r]));return STORY_SOURCES.map(s=>{const r=m.get(s.id);return {key:s.id,name:s.name,url:s.url,enabled:!disabled.has(s.id),status:disabled.has(s.id)?'skipped':r?.status??'never',checkedAt:r?.checked_at??null,lastSuccessAt:r?.last_success_at??null,error:r?.error??null,candidateCount:r?.candidate_count??0};});}
const dbOf=(c:C)=>c.get('db') as SupabaseClient|undefined;
const actorOf=(c:C)=>{const uid=c.get('userId');return typeof uid==='string'&&uid&&uid!=='local-dev'?uid:null;};
const writeAllowed=(c:C)=>{const u=new URL(c.req.url),origin=c.req.header('origin');return !LOOPBACK.has(u.hostname)&&(!origin||origin===u.origin);};
const privateResponse=(c:C)=>c.header('Cache-Control','private, no-store');
async function jsonBody(c:C){const len=Number(c.req.header('content-length')??0);if(len>1_500_000)throw Error('Request too large.');const raw=await c.req.text();if(raw.length>1_500_000)throw Error('Request too large.');const body=JSON.parse(raw);if(!plainObject(body))throw Error('Invalid request.');return body;}
const errorText=(e:unknown)=>e instanceof Error?e.message:'Invalid request.';
export function normalizePrefsPatch(raw:unknown){
  if(!plainObject(raw)||Object.keys(raw).some(k=>!['initialize','operations'].includes(k)))throw Error('Invalid preference patch.');
  let initialize:Partial<StoryPreferences>|null=null;
  if('initialize'in raw){if(!plainObject(raw.initialize)||Object.keys(raw.initialize).some(k=>!['region',...keys,'briefing'].includes(k)))throw Error('Invalid initial preferences.');const init=raw.initialize;const out:Partial<StoryPreferences>={};if('region'in init)out.region=str(init.region,80);for(const key of keys)if(key in init)out[key]=list(init[key],120,cap(key));if('briefing'in init){if(!plainObject(init.briefing))throw Error('Invalid briefing.');out.briefing={day:day(init.briefing.day,true),ids:list(init.briefing.ids,120,3)};}initialize=out;}
  const ops=raw.operations??[];if(!Array.isArray(ops)||ops.length>100||(!initialize&&!ops.length))throw Error('Invalid preference operations.');
  const operations=ops.map(o=>{if(!plainObject(o)||Object.keys(o).some(k=>!['field','op','value','day'].includes(k)))throw Error('Invalid operation.');const f=o.field,op=o.op;if(f==='region'&&op==='set')return {field:f,op,value:str(o.value,80)};if(f==='briefing'&&op==='add')return {field:f,op,value:str(o.value,120),day:day(o.day)};if((keys as readonly unknown[]).includes(f)&&(op==='add'||op==='remove'))return {field:f,op,value:str(o.value,120)};throw Error('Invalid operation.');});
  return {initialize,operations};
}

export async function runStoryDiscovery(db:SupabaseClient,options:{summaryKey?:string;discover?:typeof discoverStories}={}){
  const discover=options.discover??discoverStories;
  // Compile-time source registry only, no user-supplied destinations. Metadata remains private pending review.
  const config=await db.from(CONTROLS).select('source_key,enabled');if(config.error)throw Error('Could not load source settings.');
  const disabled=new Set((config.data??[]).filter(x=>x.enabled===false).map(x=>x.source_key));
  const {candidates,health}=await discover(STORY_SOURCES.filter(s=>!disabled.has(s.id)).map(s=>s.id));const seen=new Set<string>();const rows:Record<string,unknown>[]=[];const candidatesById=new Map<string,StoryCandidate>();
  for(const item of candidates){try{if(disabled.has(item.sourceId)||!STORY_SOURCES.some(s=>s.id===item.sourceId))continue;const canonical=canonicalStoryUrl(item.url);if(seen.has(canonical))continue;const normalized=normalizeEditorial({title:item.title,originalTitle:item.title,category:item.category,region:item.region,topics:item.topics,source:item.source,url:item.url,cover:item.cover,intro:item.intro,points:item.points,action:item.action,sourcePublishedAt:item.publishedAt});seen.add(canonical);const id=await storyId(canonical);candidatesById.set(id,item);rows.push({...normalized,id,source_key:item.sourceId,status:'pending'});}catch{/* malformed discovery is skipped, not published */}}
  let inserted=0;let newRows:{id:string;updated_at:string}[]=[];
  // PostgREST ignoreDuplicates means collisions never reset the editor's existing text or status.
  if(rows.length){const result=await db.from(TABLE).upsert(rows,{onConflict:'canonical_url',ignoreDuplicates:true}).select('id,updated_at');if(result.error)throw new Error('Could not store discovered drafts.');newRows=result.data??[];inserted=newRows.length;}
  if(health.length){const result=await db.rpc('story_record_source_health',{p_rows:health.map(h=>({source_key:h.sourceId,status:h.status,checked_at:h.checkedAt,error:h.error?.slice(0,400)??null,candidate_count:h.count}))});if(result.error)throw new Error('Could not save source health.');}
  // Optional paid enrichment is bounded to six just-inserted candidates, only when a scheduled caller
  // supplied a key. Conflict-ignored rows are never charged or changed. A concurrent editor wins CAS.
  let enriched=0;
  if(options.summaryKey){
    const eligible=newRows.filter(row=>Boolean(candidatesById.get(row.id)?.evidence));
    const selected:typeof newRows=[];
    // A small daily budget should not be consumed entirely by one prolific US/global feed.
    for(const region of ['India','Indonesia','Asia','United States','Global']){
      const row=eligible.find(r=>candidatesById.get(r.id)?.region===region);
      if(row)selected.push(row);
    }
    for(const row of eligible){if(selected.length>=6)break;if(!selected.some(r=>r.id===row.id))selected.push(row);}
    for(const row of selected){
      const candidate=candidatesById.get(row.id);if(!candidate)continue;
      try{const summary=await summarizeStoryCandidate(candidate,options.summaryKey);if(!summary)continue;const patch=normalizeEditorial(summary,true);const saved=await db.from(TABLE).update(patch).eq('id',row.id).eq('status','pending').eq('updated_at',row.updated_at).select('id').maybeSingle();if(!saved.error&&saved.data)enriched++;}catch{/* fallback draft remains reviewable */}
    }
  }
  const result=await db.from(HEALTH).select('*');if(result.error)throw new Error('Could not load source health.');return {inserted,total:rows.length,enriched,sources:healthDtos(result.data??[],disabled)};
}
export async function publishScheduledStories(db:SupabaseClient){const now=new Date().toISOString();const r=await db.from(TABLE).update({status:'published',published_at:now,scheduled_for:null}).eq('status','scheduled').not('approved_at','is',null).not('approved_by','is',null).lte('scheduled_for',now).select('id');if(r.error)throw new Error('Could not promote due approved stories.');return {published:r.data?.length??0};}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function registerStoryRoutes(app:Hono<any>,helpers:Helpers){
  const admin=async(c:C)=>Boolean(actorOf(c)&&await helpers.isPlatformAdmin(c).catch(()=>false));
  // Publicly visible fields only; future/draft/archived rows never leak through the feed.
  app.get('/research/stories/feed',async(c:C)=>{
    privateResponse(c);const actor=actorOf(c);if(!actor)return c.json({error:'Sign in first.'},401);const db=dbOf(c);if(!db)return c.json({error:'Stories unavailable.'},503);
    const cols='id,title,category,region,topics,source,url,cover,intro,points,action,page,date,original_title,source_published_at,published_at', now=new Date().toISOString();
    const [r,prefs]=await Promise.all([db.from(TABLE).select(cols).eq('status','published').lte('published_at',now).order('published_at',{ascending:false}).order('id').limit(60),db.from(PREF).select('preferences').eq('user_id',actor).maybeSingle()]);
    if(r.error)return c.json({error:'Stories unavailable.'},503);
    const latest=r.data??[], ids=new Set(latest.map(s=>s.id));
    const savedRaw=prefs.error?[]:prefs.data?.preferences?.saved;
    const saved=Array.isArray(savedRaw)?[...new Set(savedRaw.filter((id:unknown):id is string=>typeof id==='string'&&ID.test(id)&&!ids.has(id)))].slice(-100):[];
    let older:Record<string,unknown>[]=[];
    if(saved.length){const q=await db.from(TABLE).select(cols).in('id',saved).eq('status','published').lte('published_at',now).order('published_at',{ascending:false}).limit(100);if(!q.error)older=q.data??[];}
    return c.json({stories:[...latest,...older].map(storyDto),updatedAt:latest[0]?.published_at??null});
  });
  app.get('/me/story-preferences',async(c:C)=>{privateResponse(c);const actor=actorOf(c);if(!actor)return c.json({error:'Sign in first.'},401);const db=dbOf(c);if(!db)return c.json({error:'Preferences unavailable.'},503);const r=await db.from(PREF).select('preferences,initialized').eq('user_id',actor).maybeSingle();if(r.error)return c.json({error:'Preferences unavailable.'},503);return c.json(r.data??{preferences:defaultStoryPreferences(),initialized:false});});
  app.patch('/me/story-preferences',async(c:C)=>{privateResponse(c);const actor=actorOf(c);if(!actor)return c.json({error:'Sign in first.'},401);if(!writeAllowed(c))return c.json({error:'Story preference writes require an authenticated non-local request.'},403);const db=dbOf(c);if(!db)return c.json({error:'Preferences unavailable.'},503);let patch;try{patch=normalizePrefsPatch(await jsonBody(c));}catch(e){return c.json({error:errorText(e)},400);}const r=await db.rpc('story_patch_preferences',{p_user_id:actor,p_initialize:patch.initialize,p_operations:patch.operations});if(r.error)return c.json({error:r.error.code==='22023'?'Invalid preference update.':'Preferences unavailable.'},r.error.code==='22023'?400:503);return c.json(r.data);});
  app.get('/admin/stories',async(c:C)=>{privateResponse(c);if(!await admin(c))return c.json({error:'Administrator access required.'},403);const db=dbOf(c);if(!db)return c.json({error:'Editorial unavailable.'},503);const raw=c.req.query('offset')??'0';if(!/^\d{1,7}$/.test(raw))return c.json({error:'Invalid queue page.'},400);const offset=Number(raw),size=250;const [a,b,cfg]=await Promise.all([db.from(TABLE).select('*').order('updated_at',{ascending:false}).order('id').range(offset,offset+size),db.from(HEALTH).select('*'),db.from(CONTROLS).select('source_key,enabled')]);if(a.error||b.error||cfg.error)return c.json({error:'Editorial unavailable.'},503);const records=a.data??[];return c.json({items:records.slice(0,size).map(editorialDto),sources:healthDtos(b.data??[],new Set((cfg.data??[]).filter(x=>x.enabled===false).map(x=>x.source_key))),nextOffset:records.length>size?offset+size:null});});
  app.post('/admin/stories',async(c:C)=>{privateResponse(c);if(!await admin(c)||!writeAllowed(c))return c.json({error:'Administrator write access required.'},403);const db=dbOf(c);if(!db)return c.json({error:'Editorial unavailable.'},503);let data;try{const b=await jsonBody(c);if(Object.keys(b).some(k=>k!=='story'))throw Error('Invalid create request.');data=normalizeEditorial(b.story);}catch(e){return c.json({error:errorText(e)},400);}const r=await db.from(TABLE).insert({...data,id:await storyId(String(data.canonical_url)),source_key:'manual',status:'draft'}).select('*').single();if(r.error)return c.json({error:r.error.code==='23505'?'This original source already exists.':'Could not save draft.'},r.error.code==='23505'?409:503);return c.json({item:editorialDto(r.data)},201);});
  app.post('/admin/stories/discover',async(c:C)=>{privateResponse(c);if(!await admin(c)||!writeAllowed(c))return c.json({error:'Administrator write access required.'},403);const db=dbOf(c);if(!db)return c.json({error:'Editorial unavailable.'},503);try{return c.json(await runStoryDiscovery(db));}catch{return c.json({error:'Discovery could not be completed.'},503);}});
  app.post('/me/story-source-suggestions',async(c:C)=>{
    privateResponse(c);const actor=actorOf(c);if(!actor)return c.json({error:'Sign in first.'},401);
    if(!writeAllowed(c))return c.json({error:'An authenticated request is required.'},403);
    const db=dbOf(c);if(!db)return c.json({error:'Source suggestions unavailable.'},503);
    let url:string,reason:string;try{const b=await jsonBody(c);if(Object.keys(b).some(k=>!['url','reason'].includes(k)))throw Error('Invalid suggestion.');url=canonicalStoryUrl(b.url);reason=str(b.reason,500);}catch(e){return c.json({error:errorText(e)},400);}
    const r=await db.rpc('story_suggest_source',{p_user_id:actor,p_url:url,p_reason:reason});
    if(r.error)return c.json({error:r.error.code==='22023'?'Daily suggestion limit reached.':'Could not save your suggestion.'},r.error.code==='22023'?429:503);
    return c.json({submitted:true},201);
  });
  app.get('/admin/stories/source-suggestions',async(c:C)=>{
    privateResponse(c);if(!await admin(c))return c.json({error:'Administrator access required.'},403);
    const db=dbOf(c);if(!db)return c.json({error:'Source suggestions unavailable.'},503);
    const r=await db.from(SUGGESTIONS).select('id,url,reason,status,created_at,reviewed_at').order('created_at',{ascending:false}).limit(100);
    if(r.error)return c.json({error:'Source suggestions unavailable.'},503);
    return c.json({items:r.data??[]});
  });
  app.patch('/admin/stories/source-suggestions/:id',async(c:C)=>{
    privateResponse(c);const actor=actorOf(c);if(!actor||!await admin(c)||!writeAllowed(c))return c.json({error:'Administrator write access required.'},403);
    const db=dbOf(c);if(!db)return c.json({error:'Source suggestions unavailable.'},503);
    const id=c.req.param('id')??'';let status:string;
    try{const b=await jsonBody(c);if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)||Object.keys(b).some(k=>k!=='status')||!['approved','declined'].includes(String(b.status)))throw Error('Invalid review.');status=String(b.status);}catch(e){return c.json({error:errorText(e)},400);}
    const r=await db.from(SUGGESTIONS).update({status,reviewed_by:actor,reviewed_at:new Date().toISOString()}).eq('id',id).eq('status','pending').select('id').maybeSingle();
    if(r.error)return c.json({error:'Could not review suggestion.'},503);
    return r.data?c.json({reviewed:true}):c.json({error:'Suggestion already reviewed.'},409);
  });
  app.patch('/admin/stories/source-controls/:key',async(c:C)=>{
    privateResponse(c);const actor=actorOf(c);if(!actor||!await admin(c)||!writeAllowed(c))return c.json({error:'Administrator write access required.'},403);
    const db=dbOf(c);if(!db)return c.json({error:'Source settings unavailable.'},503);
    const key=c.req.param('key')??'';let enabled:boolean;
    try{const b=await jsonBody(c);if(!STORY_SOURCES.some(s=>s.id===key)||Object.keys(b).some(k=>k!=='enabled')||typeof b.enabled!=='boolean')throw Error('Invalid source setting.');enabled=b.enabled;}catch(e){return c.json({error:errorText(e)},400);}
    const r=await db.from(CONTROLS).upsert({source_key:key,enabled,changed_by:actor,changed_at:new Date().toISOString()},{onConflict:'source_key'});
    return r.error?c.json({error:'Could not change source setting.'},503):c.json({enabled});
  });
  const current=async(c:C,db:SupabaseClient,id:string,expected:unknown)=>{if(!ID.test(id)||typeof expected!=='string'||!Number.isFinite(Date.parse(expected)))return {response:c.json({error:'Invalid story or revision.'},400)};const r=await db.from(TABLE).select('*').eq('id',id).maybeSingle();if(r.error)return {response:c.json({error:'Editorial unavailable.'},503)};if(!r.data)return {response:c.json({error:'Story not found.'},404)};if(r.data.updated_at!==expected)return {response:c.json({error:'Story changed. Refresh before editing.'},409)};return {row:r.data};};
  const save=async(c:C,db:SupabaseClient,row:Record<string,unknown>,data:Record<string,unknown>)=>{const r=await db.from(TABLE).update(data).eq('id',row.id).eq('updated_at',row.updated_at).eq('status',row.status).select('*').maybeSingle();if(r.error)return c.json({error:r.error.code==='23505'?'This original source already exists.':'Could not save story.'},r.error.code==='23505'?409:503);return r.data?c.json({item:editorialDto(r.data)}):c.json({error:'Story changed. Refresh before editing.'},409);};
  app.patch('/admin/stories/:id',async(c:C)=>{privateResponse(c);if(!await admin(c)||!writeAllowed(c))return c.json({error:'Administrator write access required.'},403);const db=dbOf(c);if(!db)return c.json({error:'Editorial unavailable.'},503);let body,data;try{body=await jsonBody(c);if(Object.keys(body).some(k=>!['expectedUpdatedAt','story'].includes(k)))throw Error('Invalid edit request.');data=normalizeEditorial(body.story,true);if(!Object.keys(data).length)throw Error('No edits supplied.');}catch(e){return c.json({error:errorText(e)},400);}const record=await current(c,db,c.req.param('id')??'',body.expectedUpdatedAt);if(record.response)return record.response;const row=record.row!;if(!['draft','pending','approved','scheduled'].includes(row.status))return c.json({error:'Reopen before editing this story.'},409);if(['approved','scheduled'].includes(row.status))Object.assign(data,{status:'pending',approved_by:null,approved_at:null,scheduled_for:null});return save(c,db,row,data);});
  app.post('/admin/stories/:id/action',async(c:C)=>{privateResponse(c);const actor=actorOf(c);if(!actor||!await admin(c)||!writeAllowed(c))return c.json({error:'Administrator write access required.'},403);const db=dbOf(c);if(!db)return c.json({error:'Editorial unavailable.'},503);let body;try{body=await jsonBody(c);if(Object.keys(body).some(k=>!['expectedUpdatedAt','action','scheduledFor'].includes(k)))throw Error('Invalid action.');}catch(e){return c.json({error:errorText(e)},400);}const record=await current(c,db,c.req.param('id')??'',body.expectedUpdatedAt);if(record.response)return record.response;let data;try{data=transitionStory(record.row!,body.action,actor,body.scheduledFor);}catch(e){return c.json({error:errorText(e)},409);}return save(c,db,record.row!,data);});
}
export const mountStoriesEditorial=registerStoryRoutes;
