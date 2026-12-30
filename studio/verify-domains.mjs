import assert from 'node:assert/strict'
import {validLabel,lookupDomain} from '../worker/studio-domain.ts'
import {manageSite,domainTarget} from '../worker/conference-site.ts'
for(const invalid of ['app','admin','aihealth','www','info.example','test/path','-bad','xn--fake','a'.repeat(64),'bad-','foo bar',''])assert.equal(validLabel(invalid),false)
const edition={id:'edition',slug:'icahcr-2027',starts_at:'2027-01-01',status:'published'}
const versions=[],bindings=[]
const db={from(name){
 const rows=name==='conference_site_domains'?bindings:versions
 let filter=()=>true
 const and=f=>{const prev=filter;filter=x=>prev(x)&&f(x)}
 let update
 return {select(){return this},eq(k,v){and(x=>x[k]===v);return this},order(){return this},
 update(x){update=x;return this},limit(n){return {data:rows.filter(filter).slice(0,n)}},
 maybeSingle(){return {data:rows.find(filter)}},then(done){rows.filter(filter).forEach(x=>Object.assign(x,update));done({})},
 insert(x){rows.unshift({...x,conference_editions:edition});return {}}}
}}
const original=globalThis.fetch
let calls=0,fail=true
globalThis.fetch=async(url,init)=>{
 calls++
 assert.equal(init.headers.Authorization,'Bearer fixture')
 if(init.method==='GET')return Response.json({success:true,result:url.includes('name=busy.')?[{hostname:'busy.scholarvault.in'}]:[]})
 const data=JSON.parse(init.body)
 assert.equal(data.hostname,'icahcr2027.scholarvault.in')
 assert.equal(data.service,'dashboard')
 assert.equal(bindings.length,1)
 if(fail)throw Error('timeout')
 return Response.json({success:true,result:data})
}
const publish=(label,admin=true,host='app',action='publish')=>manageSite(new Request('https://'+host+'.scholarvault.in/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({label,revision:versions.length,action,design:{editionSlug:edition.slug,accent:'#123456',layout:'split'}})}),db,edition,'fixture',{admin,token:'fixture'}).then(r=>r.status)
try{
 assert.equal(await publish('app'),400)
 assert.equal(await publish('icahcr2027',false),403)
 assert.equal(await publish('icahcr2027',true,'preview.app'),403)
 assert.equal(calls,0)
 const check=(admin,name)=>manageSite(new Request('https://preview.app.scholarvault.in/api?checkAddress='+name),db,edition,'fixture',{admin,token:'fixture'})
 assert.equal((await check(false,'icahcr2027')).status,403)
 assert.equal((await check(true,'app')).status,400)
 assert.equal((await (await check(true,'icahcr2027')).json()).available,true)
 assert.equal((await (await check(true,'busy')).json()).available,false)
 assert.equal(bindings.length,0)
 assert.equal(await publish('busy'),409)
 assert.equal(bindings.length,0)
 assert.equal(await publish('icahcr2027'),503)
 assert.equal(await lookupDomain(db,'icahcr2027'),null)
 assert.equal(versions.length,0)
 fail=false
 assert.equal(await publish('icahcr2027'),200)
 assert.equal(await lookupDomain(db,'icahcr2027'),edition.slug)
 assert.equal(domainTarget(new URL('https://icahcr2027.scholarvault.in/api/conferences/other/leads'),edition.slug).kind,'missing')
 const before=calls
 assert.equal(await publish('different'),400)
 assert.equal(await publish(undefined,false,'app','offline'),200)
 assert.equal(await publish('icahcr2027',false),200)
 assert.equal(calls,before)
 console.log('PASS admin gates, preview block, DNS conflict, failed attach and retry, routing, offline and republish')
}finally{globalThis.fetch=original}
