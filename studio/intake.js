const editionId=config.slug||(!config.embedded&&new URLSearchParams(location.search).get('edition'))||'icahcr-2027'
const slug=/^[a-z0-9]+(-[a-z0-9]+)*$/.test(editionId)&&editionId.length<=96?editionId:'local-draft'
const clinical=slug==='icahcr-2027',key='scholarvault:studio:'+slug+':v1'
const liveSite=config.publicSite===true
const api=(liveSite?location.origin:'https://app.scholarvault.in')+'/api/conferences/'+slug+'/'
const target={
 'submit-paper':['guest/submissions','Abstracts'],
 register:['guest/registrations','Registrations'],
 'speaker-form':['applications','Requests','speaker'],
 'committee-form':['applications','Requests','committee'],
 newsletter:['leads','Requests','newsletter'],
 'interest-form':['leads','Requests','interest'],
 contact:['leads','Requests','contact'],
 brochure:['leads','Requests','brochure_download'],
 media:['leads','Requests','media_kit'],
 awards:['leads','Requests','award_nomination']
}
function intake(kind){
 const [path,destination,source]=target[kind]
 const input=(key,label,type='text',rules='required')=>'<label>'+esc(label)+(type==='area'?'<textarea rows="4"':'<input type="'+type+'"')+' name="'+key+'" '+rules+'>'+(type==='area'?'</textarea>':'')+'</label>'
 const options=(name,label,items)=>'<label>'+label+'<select required name="'+name+'"><option value="">Choose…</option>'+items.map((v,i)=>'<option value="'+esc(v.id||'preview-'+i)+'">'+esc(v.name)+'</option>').join('')+'</select></label>'
 const e=edition(),abstract=kind==='submit-paper',reg=kind==='register',application=path==='applications'
 const institution=input('institution','Institution'),country=input('country','Country')
 let fields=input(abstract?'author_name':application?'full_name':'name','Name','text','required minlength="2"')+input(abstract?'author_email':application?'institutional_email':'email',application?'Institutional email':'Email','email')
 if(abstract)fields+=institution+country+'<div data-sv-contact></div>'+options('track_id','Research track',feed?.tracks||e.tracks.map(name=>({name})))+input('title','Manuscript title','text','required minlength="5" maxlength="500"')+input('abstract','Abstract'+(e.abstractWords?' · '+e.abstractWords.min+'–'+e.abstractWords.max+' words':''),'area','required minlength="50" maxlength="10000"')+input('paper','Optional supporting PDF or DOCX','file','accept=".pdf,.docx"')+input('keywords','3–8 keywords, comma separated')+input('coauthors','Co-authors (optional)','area','maxlength="3000"')+input('ethics_confirmed','I confirm authorship, co-author permission and research ethics compliance.','checkbox','required value="true"')
 else if(reg)fields+=institution+country+input('phone','Phone with calling code','tel','required minlength="7" maxlength="30"')+input('city','City (optional)','text','')+options('category_id','Registration category',e.fees.map(f=>({...f,name:f.name+' · '+f.currency+' '+f.amount})))+input('submission_reference','Paper reference (optional)','text','')+input('coupon_code','Concession code (optional)','text','')
 else if(application)fields+=institution+country+input('bio','Short biography · at least 40 characters','area','required minlength="40"')+input('expertise','Expertise','text','required minlength="10"')+input('profile_url','Public profile (optional)','url','')+input('proposed_contribution',source==='speaker'?'Proposed talk':'Review interests','area',source==='speaker'?'required minlength="20"':'required')+input('profile_consent','I consent to sharing my professional profile for this application.','checkbox','required value="true"')
 else if(['contact','interest','award_nomination'].includes(source))fields+=input('institution','Institution (optional)','text','')+input('message',source==='contact'?'Your question':source==='interest'?'Area of interest':'Nominee and supporting evidence','area')
 if(liveSite&&!config.simulation){
  if(reg||abstract){
   const open=reg?feed.open?.registration&&e.fees.length:feed.open?.abstracts&&e.tracks.length
   const starts=reg?e.registrationOpens:e.submissionOpens
   const ends=reg?e.registrationCloses:e.submissionCloses
   const action=reg?'register':'submit'
   if(!open||feed.status==='completed'||Date.parse(starts)>Date.now()||Date.parse(ends)<Date.now())return para(reg?'Registration is currently closed.':'Abstract submissions are currently closed.')
   return '<div class="panel">'+para(reg?'Review the selected edition and fees on ScholarVault before paying.':'Submit as a guest or sign in to keep your paper in your account.')+'<a class="button" href="/c/'+slug+'/'+action+'">'+(reg?'Continue to registration':'Start submission')+' →</a> <a class="outline" href="/c/'+slug+'/guest/access">Access an existing record</a></div>'
  }
  if(feed.status==='completed'&&kind!=='contact')return para('This edition has ended.')
  return '<form class="panel" data-kind="'+kind+'">'+fields+'<button class="button" type="submit">'+(kind==='newsletter'?'Subscribe':kind==='brochure'?'Get brochure':application?'Submit application':'Send request')+'</button><output aria-live="polite"></output></form>'
 }
 const closed=reg&&!e.fees.length||!!feed&&((reg&&(!feed.open?.registration||Date.parse(e.registrationOpens)>Date.now()))||(abstract&&(!feed.open?.abstracts||Date.parse(e.submissionOpens)>Date.now())))
 return '<form class="panel" data-kind="'+kind+'"><small>Preview → Organizer / '+destination+'</small>'+para('Use sample data only. This checks the form locally. No upload, payment or message will be sent.')+fields+'<button class="button" '+(closed?'disabled':'')+'>'+(closed?'Not open':'Check '+destination.toLowerCase()+' delivery')+'</button><output aria-live="polite"></output></form>'
}
function prepare(form){
 const [path,destination,source]=target[form.dataset.kind],data=new FormData(form)
 if(path==='guest/submissions'){
 const count=new Set(String(data.get('keywords')).split(',').map(s=>s.trim()).filter(Boolean)).size
 if(count<3||count>8)throw Error('Enter 3–8 distinct keywords.')
 const words=data.get('abstract').trim().split(/\s+/).length,limits=feed?.abstractWords
 if(limits&&(words<limits.min||words>limits.max))throw Error('Check the word count for this edition.')
 const file=data.get('paper')
 if(!file?.name)data.delete('paper')
 else if(!/\.(pdf|docx)$/i.test(file.name)||file.size>20971520||file.size===0)throw Error('Select a non-empty PDF or DOCX up to 20 MB.')
 }
 if(path.startsWith('guest/'))data.set('attempt_id',form.dataset.attempt||=crypto.randomUUID())
 const obj=Object.fromEntries(data)
 if(path==='guest/registrations'){
 const f=edition().fees[form.elements.category_id.selectedIndex-1]
 if(!f)throw Error('Select a pass.')
 if(f.type==='presenter'&&!obj.submission_reference.trim())throw Error('Enter your accepted and verified paper reference.')
 if(!/^[+0-9 ()-]+$/.test(obj.phone))throw Error('Check your phone number.')
 obj.currency=f.currency.trim().toUpperCase()
 if(obj.currency==='INR'&&!/^(91)?[6-9][0-9]{9}$/.test(obj.phone.replace(/\D/g,'')))throw Error('Check the Indian phone number.')
 }
 if(path==='applications'){obj.application_type=source;obj.profile_consent=data.has('profile_consent')}
 if(path==='leads')obj.source=source
 return {destination,request:new Request(api+path,{method:'POST',credentials:path.startsWith('guest/')?'include':'omit',redirect:'error',
 headers:path==='guest/submissions'?{}:{'Content-Type':'application/json'},
 body:path==='guest/submissions'?data:JSON.stringify(obj)})}
}
// Same wire format as Organizer. Preview has no network submission transport.
async function checkPacket(kind,request){
 const [path,destination,source]=target[kind]
 if(request.url!==api+path||request.method!=='POST')throw Error('Wrong conference or form route.')
 const data=path==='guest/submissions'?Object.fromEntries(await request.formData()):await request.json()
 if(path==='applications'&&(data.application_type!==source||!data.profile_consent||!data.institutional_email))throw Error('Check your application and consent.')
 if(path==='leads'&&(data.source!==source||!data.email))throw Error('Check your enquiry.')
 if(path.startsWith('guest/')&&!data.attempt_id)throw Error('Missing submission identifier.')
 if(path==='guest/submissions'&&(!data.track_id||!data.author_email||data.ethics_confirmed!=='true'))throw Error('Check your abstract and declaration.')
 if(path==='guest/registrations'&&(!data.category_id||!['INR','USD','MYR'].includes(data.currency)))throw Error('Check the registration category and currency.')
 return kind+' → '+destination+' · '+new URL(request.url).pathname
}
// Only the local receiver is installed in Studio. A published site must explicitly
// supply its authenticated HTTP transport. No query string or draft can switch it.
async function deliver(kind,request,receiver){
 const receipt=await checkPacket(kind,request.clone())
 const response=await receiver(request)
 if(!response.ok)throw Error('Organizer did not confirm receipt. Check the form before retrying.')
 const result=await response.json()
 const guest=target[kind][0].startsWith('guest/')
 if(guest?result.ok!==true||!result.data?.reference:result.received!==true)throw Error('No receipt returned.')
 return {receipt,reference:result.data?.reference,duplicate:!!(result.duplicate||result.data?.existing)}
}
async function previewReceiver(request){
 const path=new URL(request.url).pathname
 if(path.includes('/guest/')){
  const id=path.endsWith('/submissions')?(await request.formData()).get('attempt_id'):(await request.json()).attempt_id
  return Response.json({ok:true,data:{reference:'local-'+id}})
 }
 return Response.json({received:true})
}
const reportKey=key+':checks'
let recent=''
function historyText(){try{return localStorage.getItem(reportKey)||recent}catch{return recent}}
function receipts(){
 const list=q('checks')
 if(!list)return
 list.textContent=historyText()||'No local form checks yet.'
}
document.addEventListener('submit',async ev=>{
 ev.preventDefault()
 const form=ev.target,output=form.querySelector('output')
 if(!output||form.ariaBusy==='true'||form.querySelector('button.button:disabled'))return
 form.ariaBusy='true'
 try{
 const req=prepare(form)
 if(liveSite&&!config.simulation){
  const kind=form.dataset.kind
  if(!['applications','leads'].includes(target[kind]?.[0]))throw Error('Continue on ScholarVault.')
  const result=await deliver(kind,req.request,request=>fetch(request))
  output.textContent=result.duplicate?'We already have this application.':'Received by the conference team.'
  form.querySelector('button.button').disabled=true
  if(kind==='brochure')location.hash='brochure-doc'
  return
 }
 // Preview transport deliberately records only routing metadata, never the submitted payload.
 const {receipt}=await deliver(form.dataset.kind,req.request,previewReceiver)
 output.textContent='Local check passed. '+receipt+'. Nothing was sent.'
 recent=(receipt+'\n'+historyText()).split('\n').slice(0,12).join('\n');try{localStorage.setItem(reportKey,recent)}catch{}receipts()
 }catch(err){output.textContent=err.message}finally{form.ariaBusy="false"}
})
function badgeView(){
 if(!badge)return '<p class="badge-pending">No public assessment is available for this edition.</p>'
 return '<a class="panel badgeCard" target="_blank" rel="noopener" href="https://app.scholarvault.in/verify/conference-trust/'+slug+'"><b>'+esc(badge.label)+'</b> · '+esc(badge.score)+'/100 · '+esc(date(badge.assessedAt))+' · View evidence ↗</a>'
}
function assessment(b){
 return b?.conference?.slug===slug&&['verified','assessed'].includes(b.state)&&Number.isFinite(b.score)&&b.score>=0&&b.score<=100?b:null
}
let badge=assessment(config.assessment)
