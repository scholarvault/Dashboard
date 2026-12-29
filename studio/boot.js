function navigate(){
 const hash=location.hash.slice(1).split('/')
 editing=config.embedded||hash[0]==='studio'
 const requested=(editing?hash[1]:hash[0])||(config.embedded?'index':'')||location.pathname.split('/').pop().replace(/\.html$/,'')||'index'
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
q('pages').onchange=()=>location.hash='studio/'+q('pages').value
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
window.addEventListener('storage',ev=>{if(ev.key===reportKey)receipts();if(ev.key===key){draft={...defaults,...seed,...read()};feed=null;badge=null;loadControls();render()}})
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
if(config.embedded){
 q('view').textContent='Hide controls'
 q('view').onclick=()=>{document.body.classList.toggle('focusSite');q('view').textContent=document.body.classList.contains('focusSite')?'Show controls':'Hide controls'}
}
loadControls()
if(deviceHistory){
 q('versions').querySelector('small').textContent='Keep the latest five designs on this device. Dates, prices and speakers come from Organizer when you reopen.'
 for(const version of deviceHistory){
  if(version.design?.editionSlug!==slug)continue
  snapshots.push(version)
  q('checkpoints').add(new Option(new Date(version.saved).toLocaleString()))
 }
 if(snapshots.length){
  q('revert').disabled=false
  applyDesign(snapshots[0].design)
  for(const k of controls)draft[k]=q(k).type==='checkbox'?q(k).checked:q(k).value
 }
 addEventListener('message',ev=>{
  if(ev.source===parent&&ev.data?.type==='studio:saved')q('versionNote').textContent=ev.data.ok?'Saved on this device.':'Device storage unavailable. Download the design before closing.'
 })
}
navigate()
if(config.followPublished===true)refresh()

q('visit').onchange=()=>{
 const id=q('visit').value
 if(!id)return
 if(route!=='index'){location.hash='studio/index';addEventListener('hashchange',jump,{once:true})}
 else jump()
 function jump(){q(id)?.scrollIntoView({block:'start'});q('visit').value=''}
}
