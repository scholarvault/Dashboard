function navigate(){
 const hash=location.hash.slice(1).split('/')
 editing=!liveSite&&(config.embedded||hash[0]==='studio')
 const requested=(editing?hash[1]:hash[0])||(config.embedded||liveSite?'index':'')||location.pathname.split('/').pop().replace(/\.html$/,'')||'index'
 route=Object.hasOwn(titles,requested)?requested:(location.protocol==='file:'||location.href.startsWith('about:')||location.protocol==='blob:'?'index':'404')
 document.body.classList.toggle('editing',editing)
 if(!editing){art.style.maxWidth='';q('examples').checked=false}
 render();window.scrollTo(0,0)
}
function saveLocal(event){
 if(feed&&(!event||Object.hasOwn(fields,event.target.id)||event.target.id==='name')){feed=null;badge=null;source='Local override'}
 persist();render()
}
q('examples').onchange=render
q('pages').onchange=()=>{openSiteView();location.hash='studio/'+q('pages').value}
q('view').onclick=()=>window.open(location.href.split('#')[0]+'#'+route,'_blank','noopener')
q('reset').onclick=()=>{if(confirm('Restore the initial edition and discard local edits?')){draft={...defaults,...seed};loadControls();saveLocal()}}
document.querySelector('aside').addEventListener('input',ev=>{
 if(!controls.includes(ev.target.id))return
 saveLocal(ev)
})
document.querySelector('aside').addEventListener('click',ev=>{if(ev.target.closest('#tiles,#swatches'))saveLocal(ev)})
q('next').addEventListener('click',saveLocal)
const restore=q('restore').onchange
q('restore').onchange=async ev=>{await restore(ev);saveLocal()}
document.addEventListener('click',ev=>{
 const a=ev.target.closest('a[href^="#"]')
 if(!a)return
 ev.preventDefault()
 const hash=(editing?'studio/':'')+a.getAttribute('href').slice(1)
 if(location.hash==='#'+hash)navigate();else location.hash=hash
})
window.addEventListener('hashchange',navigate)
window.addEventListener('storage',ev=>{if(liveSite)return;if(ev.key===reportKey)receipts();if(ev.key===key){draft={...defaults,...seed,...read()};feed=null;badge=null;loadControls();render()}})
async function refresh(){
 q('sync').textContent='Checking published edition…'
 try{
 const response=await fetch('https://app.scholarvault.in/api/public/conference/'+slug+'?website=1',{credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(7000)})
 if(!response.ok)throw Error(response.status===404?'Edition unpublished':'Feed unavailable')
 const data=await response.json()
 if(data.slug!==slug||['draft','archived'].includes(data.status)||!['tracks','fees','people','websitePeople'].every(k=>Array.isArray(data[k])))throw Error('Unexpected edition')
 badge=null
 try{
 const check=await fetch(api+'trust-badge',{credentials:'omit',signal:AbortSignal.timeout(5000)})
 if(check.ok){const b=await check.json();badge=assessment(b)}
 }catch{}
 feed=data;source='Organizer · published website data'
 }catch(err){feed=null;badge=null;source=(err.message||'Offline')+' · Local draft'}
 render()
}
q('pull').onclick=refresh
const hosted=config.embedded&&config.parentOrigin&&parent!==window
let editY=0,previewY=0
function setSiteView(preview){
 const active=document.body.classList.contains('siteOnly')
 if(active!==preview){
  if(active)previewY=scrollY
  else editY=scrollY
  document.body.classList.toggle('siteOnly',preview)
  window.scrollTo({top:preview?previewY:editY,behavior:'instant'})
  window.dispatchEvent(new Event('resize'))
 }
 parent.postMessage({type:'studio:mode',preview},config.parentOrigin)
}
function openSiteView(){
 if(hosted&&matchMedia('(max-width:800px)').matches)setSiteView(true)
}
if(config.embedded){
 const jump=document.createElement('select')
 jump.setAttribute('aria-label','Go to editor area')
 jump.id='editorArea'
 jump.innerHTML='<option value="">Go to…</option><option value="pages">Pages</option><option value="writing">Page text</option><option value="composer">Sections & images</option><option value="phoneHeaders">Phone header</option><option value="layout">Hero layout</option><option value="tiles">Backgrounds</option><option value="importBrief">Import brief</option><option value="preview">Preview site</option>'
 q('studioBar').prepend(jump)
 jump.onchange=()=>{
  if(!jump.value)return
  if(hosted&&jump.value==='preview'){setSiteView(true);jump.value='';return}
  document.body.classList.remove('focusSite')
  q('view').textContent='Hide controls'
  const el=jump.value==='preview'?art:q(jump.value)
  const details=el.closest('details')
  if(details)details.open=true
  el.scrollIntoView({block:'start'})
  jump.value=''
 }
 q('view').textContent='Hide controls'
 q('view').onclick=()=>{document.body.classList.toggle('focusSite');q('view').textContent=document.body.classList.contains('focusSite')?'Show controls':'Hide controls'}
}
loadControls()
if(liveSite){
 applyDesign(config.siteDesign)
 for(const k of controls)draft[k]=q(k).type==='checkbox'?q(k).checked:q(k).value
 for(const el of document.querySelectorAll('aside,#studioBar,#choice,#jump')){el.hidden=true;el.inert=true}
 if(!config.simulation)fetch(api+'trust-badge',{credentials:'omit'}).then(r=>r.ok?r.json():null).then(data=>{
  badge=assessment(data)
  const section=q('section-trust-charter')
  if(badge&&section){
   const placeholder=section.querySelector('.badge-pending')
   if(placeholder)placeholder.outerHTML=badgeView()
  }
 }).catch(()=>{})
}
if(deviceHistory){
 q('versions').querySelector('small').textContent='Keep the latest five designs on this device. Dates, prices and speakers come from Organizer when you reopen.'
 for(const version of deviceHistory){
  if(version.design?.editionSlug!==slug)continue
  snapshots.push(version)
  q('checkpoints').add(new Option(new Date(version.saved).toLocaleString()))
 }
 if(snapshots.length&&!config.sharedDesign){
  q('revert').disabled=false
  applyDesign(snapshots[0].design)
  for(const k of controls)draft[k]=q(k).type==='checkbox'?q(k).checked:q(k).value
 }
 addEventListener('message',ev=>{
  if(ev.source===parent&&ev.data?.type==='studio:saved')q('versionNote').textContent=ev.data.ok?'Saved on this device.':'Device storage unavailable. Download the design before closing.'
 })
}
if(config.sharedDesign){
 applyDesign(config.sharedDesign)
 for(const k of controls)draft[k]=q(k).type==='checkbox'?q(k).checked:q(k).value
 q('revert').disabled=!snapshots.length
}
navigate()
if(config.followPublished===true)refresh()

q('visit').onchange=()=>{
 const id=q('visit').value
 if(!id)return
 if(route!=='index'){location.hash='studio/index';addEventListener('hashchange',jump,{once:true})}
 else jump()
 function jump(){openSiteView();q(id)?.scrollIntoView({block:'start'});q('visit').value=''}
}

if(hosted){
 document.body.classList.add('hosted')
 setSiteView(matchMedia('(max-width:800px)').matches)
 addEventListener('message',event=>{
  if(event.origin!==config.parentOrigin||event.source!==parent)return
  if(event.data?.type==='studio:mode'){setSiteView(event.data.preview===true);return}
  if(event.data?.type==='studio:export'){q('export').click();return}
  const port=event.ports[0]
  if(!port)return
  if(event.data.type==='studio:collect')port.postMessage(designData())
  if(event.data.type==='studio:restore'&&event.data.design?.editionSlug===slug){
   applyDesign(event.data.design)
   persist();render();syncZone()
   port.postMessage(true)
  }
 })
}
