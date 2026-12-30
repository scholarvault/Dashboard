// Run with Node 24 and PGlite installed outside the project. No remote credentials.
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {manageSite,serveSite,domainTarget,showcase} from '../worker/conference-site.ts'
const {PGlite}=createRequire(resolve(process.argv[2]||'.','package.json'))('@electric-sql/pglite')
const pg=new PGlite()
const read=path=>readFileSync(path,'utf8')
await pg.exec('create role anon; create role authenticated; create role service_role bypassrls;'+
 'create table conference_editions(id uuid primary key default gen_random_uuid(),series_id uuid,organization_id uuid,name text,short_name text,slug text unique,year int,delivery_mode text,timezone text,currency text,status text,created_by text);'+
 'create table conference_members(conference_edition_id uuid,user_id text,role text,status text);'+
 'create table conference_tracks(conference_edition_id uuid,name text,code text,sort_order int,is_active boolean);'+
 "insert into conference_editions(slug,status,created_by,series_id,organization_id) values('icahcr-2026','completed','test',gen_random_uuid(),gen_random_uuid());"+
 "insert into conference_members select id,'test','chair','active' from conference_editions;")
const migration=name=>read('supabase/migrations/pending/20261230_'+name+'.sql')
await pg.exec(read('supabase/migrations/20261230131209_studio_versions.sql'))
await pg.exec(read('supabase/migrations/20261230131215_studio_domains.sql'))
await pg.exec(migration('icahcr_draft'))
await assert.rejects(pg.exec(migration('icahcr_draft')),/existing 2027/)
await pg.exec('rollback')
const one=async sql=>(await pg.query(sql)).rows[0]
assert.equal((await one('select count(*)::int n from conference_tracks')).n,4)
assert.equal((await one('select count(*)::int n from conference_members')).n,2)
assert.equal((await one("select count(*)::int n from conference_editions where status='draft'")).n,1)
for(const role of ['anon','authenticated']){
 await pg.exec('set role '+role)
 await assert.rejects(pg.query('select * from conference_site_versions'),/permission denied/)
 await pg.exec('reset role')
}
const ed=await one("select * from conference_editions where slug='icahcr-2027'")
const db={from(table){
 assert(['conference_site_versions','conference_editions'].includes(table))
 let columns,where=[],values=[],sort='',limit=''
 function result(single){
  const sql='select '+columns+' from '+table+' where '+where.join(' and ')+sort+limit
  return pg.query(sql,values).then(r=>({data:single?r.rows[0]:r.rows}))
 }
 return {select(s){columns=s;return this},eq(k,v){where.push(k+'=$'+values.push(v));return this},neq(k,v){where.push(k+'!=$'+values.push(v));return this},
 order(k){sort=' order by '+k+' desc';return this},limit(n){limit=' limit '+n;return this},maybeSingle(){return result(true)},then(ok,fail){return result(false).then(ok,fail)},
 async insert(o){
 try{await pg.query('insert into conference_site_versions(conference_edition_id,revision,action,created_by,design) values($1,$2,$3,$4,$5)',[o.conference_edition_id,o.revision,o.action,o.created_by,JSON.stringify(o.design)]);return {}}
 catch(error){return {error}}
 }}
}}
const host='https://aihealth2027.scholarvault.in'
assert.equal(domainTarget(new URL('https://aihealth.scholarvault.in')),null)
assert.equal(domainTarget(new URL(host)).slug,'icahcr-2027')
assert.equal(domainTarget(new URL(host+'/api/conferences/icahcr-2027/leads')).kind,'api')
assert.equal(domainTarget(new URL(host+'/c/icahcr-2027/submit')).kind,'app')
assert.equal(domainTarget(new URL(host+'/c/svacs-2027/register')).kind,'missing')
const origin='http://127.0.0.1:5381',slug=ed.slug
const design={editionSlug:slug,layout:'split',background:'Silk waves',accent:'#1764c1',tagline:'Public design',privateNote:'secret fixture',sections:{tracks:{title:'Programmes'}}}
const post=(action,revision,d=design)=>manageSite(new Request(origin,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,revision,design:d})}),db,ed,'test')
const get=(id='')=>manageSite(new Request(origin+'?revision='+id),db,ed,'test').then(r=>r.json())
const template=read('dist/client/studio-runtime.txt')
if(process.argv[3])writeFileSync(process.argv[3]+'.preview',showcase(template))
assert(showcase(template).includes('"simulation":true'))
const record={slug,status:'submission_open',name:'AI in Healthcare and Clinical Research',short:'ICAHCR 2027',mode:'Virtual',websitePeople:[{role:'speaker',name:'Sample Speaker'}],tracks:[{name:'Clinical AI',id:'abc'}],fees:[{currency:'MYR',amount:120,name:'Sample pass'}],announcement:{title:'Sample notice'},open:{registration:true,abstracts:true},starts:'2027-08-01'}
const serve=()=>serveSite(new Request(origin+'/events/'+slug),slug,db,{fetch:async()=>new Response(template)},async()=>Response.json(record))
assert.equal((await get()).revision,0)
assert.equal((await post('draft',0)).status,200)
assert.equal((await post('publish',1)).status,409)
assert.equal((await serve()).status,404)
ed.status='submission_open';ed.starts_at=record.starts
await pg.exec("update conference_editions set status='submission_open' where slug='icahcr-2027'")
assert.equal((await serve()).status,404)
assert.equal((await post('draft',1,{...design,editionSlug:'other'})).status,400)
assert.equal((await post('publish',1)).status,200)
assert.equal((await post('draft',1)).status,409)
assert.equal((await post('draft',2,{...design,tagline:'Private draft'})).status,200)
const response=await serve(),html=await response.text()
assert.equal(response.status,200)
assert(!html.includes('Private draft')&&!html.includes('secret fixture')&&html.includes('Public design'))
assert.equal((await get()).published,2)
assert.equal((await post('offline',3)).status,200)
assert.equal((await serve()).status,404)
assert.equal((await post('publish',4,(await get(2)).design)).status,200)
assert.equal((await serve()).status,200)
assert.equal((await one('select count(*)::int n from conference_tracks')).n,4)
if(process.argv[3])writeFileSync(process.argv[3],html)
const claim="insert into conference_site_domains(label,conference_edition_id,created_by) select $1,id,'test' from conference_editions where slug=$2"
await pg.query(claim,['icahcr2027',slug])
await assert.rejects(pg.query(claim,['icahcr2027','icahcr-2026']),/duplicate key/)
await assert.rejects(pg.query(claim,['othername',slug]),/duplicate key/)
await pg.close()
console.log('PASS local PostgreSQL migrations, role isolation, duplicate guard, stale writes, publish, draft isolation, offline and rollback')
