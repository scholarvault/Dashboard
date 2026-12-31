// ICAHCR edition preview. All write actions stay local.

const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const titles={'index':'Home',about:'About', 'call-for-papers':'Call for Papers','submit-paper':'Submit abstract',speakers:'Speakers','speaker-form':'Propose a talk','speaker-posters':'Speaker posters',committee:'Committee','committee-form':'Join the committee',agenda:'Agenda',register:'Register',awards:'Awards',blog:'Blog',contact:'Contact',announcement:'Announcements',badge:'Conference badge',brochure:'Brochure','brochure-doc':'Print brochure','call-for-papers-doc':'Print call for papers',downloads:'Downloads','interest-form':'Express interest',media:'Media kit',poster:'Conference poster',privacy:'Privacy',refund:'Refund policy',shipping:'Delivery',terms:'Terms','404':'Page not found'}
const defaults={preset:'academic',profiles:true,passesOn:true,laser:"both",respond:true,depth:true,world:true,trackMode:'rail',audience:'stack',veil:'off',cell:6,radius:105,highlight:'auto',buttonStyle:'shine',entrance:'zoom',startTime:'',ends:'',endTime:'',abstractTime:'',registrationTime:'',coverage:'full',zoom:108,intensity:82,photo:'',focusX:50,focusY:50,strength:85,run:!matchMedia('(prefers-reduced-motion: reduce)').matches,navigation:'float',phoneMenu:'drawer',phoneHeader:'flat',story:'journey',name:'AI in Healthcare & Clinical Research',tagline:'Responsible AI: From Research Evidence to Clinical Impact',layout:'split',texture:'9',accent:'#006958',density:38,dark:false,speed:0.65,
 tracks:['Clinical AI validation, diagnostics and medical imaging','Generative AI in clinical workflows and drug research','Privacy, ethics, reproducibility and patient safety','Digital health, public health and equitable healthcare'].join('\n'),
 starts:'',submissionOpens:'',registrationOpens:'',submissionCloses:'',registrationCloses:'',speakers:'',committee:'',fees:'',announcement:'',programme:'',mode:'Virtual'}
const shortName=()=>String(draft.short||slug).trim()
if(!clinical)Object.assign(defaults,{name:slug.replaceAll('-',' '),tagline:'Research, practice and new perspectives',tracks:'',texture:'3'})
defaults.short=clinical?'ICAHCR 2027':slug.replaceAll('-',' ').toUpperCase()
defaults.subtitle=clinical?'ScholarVault · 2nd edition':'ScholarVault'
const read=()=>{if(liveSite||config.embedded)return {};try{return JSON.parse(localStorage.getItem(key)||'{}')}catch{return {}}}
const {deviceHistory,...seed}=config
let draft={...defaults,...seed,...read()},feed=liveSite?config.record:null,source=config.sharedDesign?'Shared design':'Local draft',route='index',editing=false
const fields={short:'Short name and year',subtitle:'Organizer and edition',mode:'Format',starts:'Conference date',startTime:'Start time · IST',ends:'Conference end date',endTime:'End time · IST',submissionOpens:'Abstracts open',registrationOpens:'Registration opens',submissionCloses:'Abstract deadline',abstractTime:'Abstract cutoff · IST',registrationCloses:'Registration deadline',registrationTime:'Registration cutoff · IST',announcement:'Announcement',tracks:'Tracks · one per line',speakers:'Speakers · name | institution | talk | photo URL',committee:'Committee · name | institution | role',fees:'Passes · name | currency | amount',programme:'Agenda · time | session'}
q('edition').innerHTML='<b>'+esc(slug)+' · Edition</b><small id="sync"></small><details><summary>Organizer preview data</summary><small>Only on this browser. Enter public details only. Dates in the planning brief stay private until entered here.</small>'+Object.entries(fields).map(([k,label])=>'<label for="'+k+'">'+label+'</label>'+(k.endsWith('Time')?'<input type="time" id="'+k+'">':/starts|ends|Opens|Closes/.test(k)?'<input type="date" id="'+k+'">':'<textarea rows="2" id="'+k+'"></textarea>')).join('')+'<button id="pull">Refresh public feed</button><button id="reset">Restore edition defaults</button></details><details><summary>Organizer inbox · local checks</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere" id="checks" aria-live="polite"></pre></details><label for="pages">Preview page</label><select id="pages">'+Object.entries(titles).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')+'</select>'
const controls=Object.keys(defaults)
const headerChoice=q('phoneHeader')
for(const option of headerChoice.options){
 const sample=document.createElement('button')
 sample.type='button'
 sample.dataset.style=option.value
 sample.innerHTML='<i aria-hidden="true"><span></span></i>'+option.text
 sample.onclick=()=>{
  headerChoice.value=option.value
  headerChoice.dispatchEvent(new Event('input',{bubbles:true}))
 }
 q('headerSamples').append(sample)
}
function loadControls(){for(const k of controls){if(q(k).type==='checkbox')q(k).checked=!!draft[k];else q(k).value=draft[k]??''}}
function persist(){
 for(const k of controls)draft[k]=q(k).type==='checkbox'?q(k).checked:q(k).value
 if(config.embedded&&config.parentOrigin){source='Editing draft';return}
 try{localStorage.setItem(key,JSON.stringify(draft))}catch{source='Window only · storage unavailable'}
}
const lines=v=>String(v||'').split('\n').map(x=>x.trim()).filter(Boolean)
const link=(k,label=titles[k],cls='outline')=>'<a class="'+cls+'" href="#'+k+'">'+esc(label)+'</a>'
const chips=(...ids)=>'<div class="row">'+ids.map(k=>link(k)).join('')+'</div>'
const para=v=>'<p>'+esc(v)+'</p>'
const cards=(rows,style='')=>'<div class="cards '+style+'">' +rows.map(([a,b,c,img])=>'<div>'+(img&&/^https:\/\//.test(img)?'<img alt="" loading="lazy" referrerpolicy="no-referrer" src="'+esc(img)+'">':'')+'<small>'+esc(a)+'</small><b>'+esc(b)+'</b>'+(c?para(c):'')+'</div>').join('')+'</div>'
const date=v=>{if(!v||!Number.isFinite(Date.parse(v)))return 'To be confirmed'
 const plain=/^\d{4}-\d\d-\d\d$/.test(v)
 return new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'long',year:'numeric',timeZone:plain?'UTC':'Asia/Kolkata',...plain?{}:{hour:'numeric',minute:'2-digit',timeZoneName:'short'}}).format(new Date(v))}
const localPeople=(v,role)=>lines(v).map(row=>{let [name,institution,topic,photo]=row.split('|');return {name,institution,role,topic,photo}})
function edition(){
 const e=feed||draft
 const people=feed?feed.websitePeople:[...localPeople(e.speakers,'speaker'),...localPeople(e.committee,'committee')]
 const group=roles=>people.filter(p=>p.name&&roles.includes(p.role)).filter((p,i,all)=>all.findIndex(x=>x.name.trim().toLowerCase()===p.name.trim().toLowerCase()&&(x.institution||'')===(p.institution||''))===i)
 const timing={}
 if(!feed)for(const [field,time] of Object.entries({starts:'startTime',ends:'endTime',submissionCloses:'abstractTime',registrationCloses:'registrationTime'})){
  const d=e[field]||(field==='ends'&&e.endTime?e.starts:'')
  timing[field]=d&&e[time]?d+'T'+e[time]+':00+05:30':d
 }
 return {...e,...timing,tracks:feed?feed.tracks.map(t=>t.name):lines(draft.tracks),announcement:feed?[feed.announcement?.title,feed.announcement?.body].filter(Boolean).join(' · '):e.announcement,
 speakers:group(['keynote_speaker','invited_speaker','speaker','plenary_speaker','panelist','session_chair','moderator']),
 committee:group(['committee','committee_member','chair','general_chair','programme_chair','program_chair','advisory_member','track_chair','reviewer_committee']),
 fees:feed?feed.fees.filter(f=>!(Date.parse(f.opens_at)>Date.now()||Date.parse(f.closes_at)<Date.now())):lines(e.fees).map(row=>{let [name,currency,amount]=row.split('|');return {name,currency,amount}})}
}
const brandMarkup=()=>'<a href="#index" class="brand">'+q('logo').innerHTML+'<div>'+esc(shortName())+'<em>'+esc(draft.subtitle)+'</em></div></a>'
const faq=[['Can I submit a validation study?','Yes. Describe the target population, test setting, comparator, outcome measures and limits of the evidence.'],['Do I need to include patient records?','No. Exclude identifiable clinical details, patient images and private datasets from abstracts and supporting files.'],['Is my submission a registration?','No. A submission enters review. Registration is a separate step after the terms and fees are published.'],['Will my paper be indexed?','Indexing is never guaranteed. Publication conditions and review decisions will be communicated separately.'],['How do I join?','For a virtual event, use the verified registration email to sign in and check My Conferences for Virtual Stage access.']]
const form=intake
function render(){
 const brand=brandMarkup(),e=edition(),heading=feed?.name||draft.name,day=date(e.starts)
 // Illustrate empty sections without feeding sample data into forms, storage or public views.
 if(editing&&q('examples').checked){
  if(!e.speakers.length)e.speakers=['Medical imaging','Patient safety','Digital health'].map((topic,i)=>({name:'Sample speaker '+(i+1),role:'Preview only',topic}))
  if(!e.fees.length)e.fees=['Student','Faculty','Delegate'].map(name=>({name,currency:'Sample pass',amount:'· Preview only'}))
 }
 const content=draft.content||{},hero=content.hero||{},pageText=content.pages?.[route]||{}
 const block=(id,tag,title,body)=>{
  tag=content.labels?.[id]||tag
  const patch=sectionData(id)
  const custom=patch.image?'<img class="editorial-photo" alt="'+esc(patch.alt)+'" src="'+esc(patch.image)+'">':''
  if(patch.copy){
   if(id==='voices')body=para(patch.copy)
   else if(id==='faq')body=patch.copy.split(/\n\s*\n/).map(item=>{const [question,...answer]=item.split('\n');return '<details><summary>'+esc(question)+'</summary>'+para(answer.join(' '))+'</details>'}).join('')
   else if(['open-data','about-theme','partners','institutions','past-record','recognition','publication'].includes(id)&&body.startsWith('<p>'))body=para(patch.copy)+body.slice(body.indexOf('</p>')+4)
   else body=para(patch.copy)+body
  }
  title=patch.title||title
  body=custom+body
  return '<div class="block" id="section-'+id+'"><small>'+esc(tag)+'</small><h2>'+esc(title)+'</h2>'+body+'</div>'}
 const people=(kind,role)=>e[kind].length?cards(e[kind].map(p=>[p.designation||p.role.replaceAll('_',' '),p.name,[p.institution,p.topic].filter(Boolean).join(' · '),p.photo]),kind==='speakers'&&draft.profiles?'portraits':''):para('Confirmed '+role+' will appear here once announced.')
 const passes=config.simulation?para('Sample pass for testing only. Fees are not confirmed.'):e.fees.length?cards(e.fees.map(f=>[f.currency,f.name,f.currency==='Sample pass'?'Preview only':[f.currency,f.amount].join(' ')]),draft.passesOn?'badges':''):para('Registration fees, eligibility and grant terms are pending. No payment is being collected.')
 const programme=!clinical&&!e.programme&&!draft.programme?para("The programme will appear here when sessions are confirmed."):(e.programme||draft.programme)?cards(lines(e.programme||draft.programme).map(v=>v.split('|'))):cards([['Proposed · Panel','A clinical case review','Clinicians discuss what evidence would change a decision.'],['Proposed · Research','Peer-reviewed presentations','Authors present methods, results and limitations.'],['Proposed · Discussion','From model to practice','Who monitors performance after deployment?']])
 const trackCards=cards(e.tracks.map((t,i)=>['Track '+String(i+1).padStart(2,'0'),t]))
 const history='<a class="outline" href="https://aihealth.scholarvault.in/" target="_blank" rel="noopener">Explore ICAHCR 2026</a>'
 const actions=chips('submit-paper','register','interest-form')
 const B={
 'open-data':['Open scholarly data','Make research easier to verify',para('Include ORCID identifiers where possible. Cite source publications by DOI and use persistent links for public code and protocols.')],
 'about-theme':['About ICAHCR',hero.theme||draft.tagline,para('What changes when an AI model leaves a benchmark and enters a clinic? The second edition brings clinicians, researchers and engineers together to examine evidence across patient populations, settings and workflows.')+chips('about','call-for-papers')],
 tracks:['Call for papers','Research tracks',trackCards+chips('call-for-papers','submit-paper')],
 'why-submit':['Who should attend','Bring a clinical question',cards([['Clinicians','Assess clinical utility','Examine false positives, missed cases and patient outcomes.'],['Researchers','Test generalisability','Compare cohorts, datasets and external validation.'],['Health systems','Plan deployment','Discuss consent, equity and post-deployment monitoring.']])],
 institutions:['Prior edition','Institutions represented in 2026',para('Previous contributions included researchers affiliated with MAHSA University, Sunway University, Manipal and Narayana Health. These affiliations apply to prior contributors only.')+history],
 partners:['Partnerships','Host an academic session',para('Hospitals and universities can propose a clinical case discussion or a methods workshop. Confirmed 2027 partners will be announced separately.')+chips('contact')],
 journey:['Conference journey','From abstract to academic record',cards([['01','Submit','Choose a track and confirm your authors.'],['02','Review','Respond to editorial requests under the same reference.'],['03','Present','Register and attend through Virtual Stage.'],['04','Verify','Find issued letters and credentials in your account.']])],
 dates:['Milestones','Key conference dates',cards([['Abstracts open',date(e.submissionOpens)],['Abstract deadline',date(e.submissionCloses)],['Registration opens',date(e.registrationOpens)],['Registration deadline',date(e.registrationCloses)],['Conference',day]])],
 people:['Academic leadership','Speakers and committee',people('speakers','speakers')+people('committee','committee members')+chips('speakers','committee')],
 pricing:['Registration','Choose your pass',passes+chips('register','refund')],
 recognition:['Recognition','Research awards',para('Award categories and eligibility are under review.')+chips('awards')],
 'sdg-alignment':['Research priorities','Sustainable development goals',cards([['SDG 03','Good health and well-being'],['SDG 09','Industry, innovation and infrastructure'],['SDG 10','Reduced inequalities']])],
 'past-record':['Academic record','The first ICAHCR',para('On 22 August 2026, ICAHCR brought researchers together virtually. The archive lists ten proceedings papers from ten countries.')+history],
 voices:['From the 2026 keynote','Participant voices',para('“The verification framework we discussed is what African researchers have been missing. Sharp questions from the room, and a session that ran exactly to time.”')+'<b>Dr. Obioma Obikeze, MD · Healthnomics HMO, Nigeria · ICAHCR 2026</b>'],
 publication:['Publication','Review and archival pathways',para('The proposed process includes independent review and author revisions. Presentation acceptance does not guarantee publication. A publication venue, fees and indexing arrangements have yet to be confirmed.')],
 resources:['Author resources','Prepare your submission',chips('downloads','brochure','call-for-papers-doc','poster')],
 'trust-charter':['Integrity','What delegates can verify',cards([['Identity','Confirmed appointments'],['Review','Declared conflicts and revisions'],['Fees','Terms before payment']])+badgeView()+chips('badge','terms','privacy')],
 faq:['Help','Common questions',faq.map(([a,b])=>'<details><summary>'+a+'</summary>'+para(b)+'</details>').join('')],
 'contact-location':['Secretariat','Contact and access',para(shortName()+' · '+e.mode+' · '+day)+chips('contact','agenda','announcement')],
 newsletter:['Updates','Follow the call for papers',form('newsletter')]
 }
 if(!clinical){
  for(const id of ['institutions','past-record','voices','sdg-alignment'])delete B[id]
  B['about-theme']=['About '+shortName(),hero.theme||draft.tagline,para(config.description||heading)+chips('about','call-for-papers')]
  B['why-submit']=['Who should attend','Take part in the programme',cards([['Researchers','Share a study','Discuss methods, evidence and limitations.'],['Students','Present a first paper','Meet peers working on related questions.'],['Practitioners','Bring a case study','Show how research translates into practice.']])]
  B.partners=['Partnerships','Propose a session',para('Contact the organizers about a workshop or panel.')+chips('contact')]
  B.faq[2]=faq.slice(2).map(([a,b])=>'<details><summary>'+esc(a)+'</summary>'+para(b)+'</details>').join('')
  B.journey[2]=B.journey[2].replace('through Virtual Stage','using the conference joining instructions')
 }
 buildSections(B)
 const show=(...ids)=>ids.filter(id=>Object.hasOwn(B,id)).map(id=>block(id,...B[id])).join('')
 const coverImage=clinical?q('brain').innerHTML:q('stock-library').innerHTML
 q('subpage').replaceChildren();q('sections').innerHTML=show(...ordered.filter(id=>!sectionData(id).hidden))
 if(q('section-about-theme')&&!sectionData('about-theme').image)q('section-about-theme').innerHTML='<div>'+q('section-about-theme').innerHTML+'</div>'+(sectionData('about-theme').image?'':coverImage)
 syncContent()
 q('heroQuoteText').hidden=!hero.quote
 q('heroQuoteText').textContent=hero.quote||''
 q('label').textContent=hero.eyebrow||(clinical?'2nd International Conference':draft.subtitle)+'  /  '+shortName()
 q('meta').textContent=[day,e.mode,e.tracks.length+' tracks'].join('   ·   ')
 showHighlight(e)
 q('schedule').innerHTML='<small>Programme</small><b>'+esc(shortName())+'</b><span>'+esc(day)+'</span>'+link('agenda','View agenda')
 q('day').innerHTML='<small>Conference day</small><b>'+esc(e.starts?day.split(' ').slice(0,2).join(' '):'TBC')+'</b><span>'+esc(e.mode)+'</span>'
 notice(e.announcement||shortName()+' · '+day)
 q('sync').textContent=source+' · '+e.speakers.length+' speakers · '+e.committee.length+' committee · SCVS '+(badge?badge.score+'/100':'pending')+' · Preview only. Local edits never update Organizer.'
 q('menu').innerHTML=brand+'<div class="pills">'+['index','about','call-for-papers','speakers','agenda','committee','register','awards','blog','contact'].map(k=>link(k,titles[k],k===route?'active':'')).join('')+'</div><div class="row"><button aria-label="Toggle dark mode" id="theme">◐</button>'+link('register','Register','button')+'<button class="toggle" aria-expanded="false">Menu</button></div>'
 q('menu').className=''

 q('theme').onclick=()=>{q('dark').checked=!q('dark').checked;update();art.dispatchEvent(new Event('palettechange'))}
 const groups=[['Conference','index','about','agenda','speakers','committee','awards'],['Participate','submit-paper','register','interest-form','speaker-form','committee-form'],['Resources','downloads','brochure','call-for-papers','call-for-papers-doc','brochure-doc','poster'],['News','announcement','blog','media','speaker-posters','badge','contact'],['Policies','privacy','terms','refund','shipping']]
 q('links').innerHTML=brand+'<div class="map">'+groups.map(([a,...ids])=>'<div><small>'+a+'</small>'+ids.map(k=>link(k,titles[k],'')).join('')+'</div>').join('')+'</div>ScholarVault'+(liveSite?'':' · Local review copy · No registrations or payments')
 const print='<button class="button" id="print">Print or save PDF</button>'
 const guidance=para('State your objective, study design, data source, evaluation method, results and limitations. Describe ethical oversight where applicable. Omit identifiable patient information and disclose relevant use of AI.')+trackCards
 const pages={
 about:()=>show('about-theme','why-submit','past-record','voices','institutions','partners','sdg-alignment'),
 'call-for-papers':()=>guidance+actions+show('dates','publication','faq'),
 'submit-paper':()=>(liveSite?'':para('Select a research track and prepare a de-identified abstract. This local preview cannot create a paper or issue a reference.'))+form(route)+show('dates'),
 speakers:()=>people('speakers','speakers')+chips('speaker-form','speaker-posters'),
 committee:()=>people('committee','committee members')+chips('committee-form'),
 agenda:()=>para(day+' · '+e.mode)+programme+show('dates'),
 register:()=>passes+chips('refund','terms','shipping')+form(route),
 awards:()=>para('No awards have been announced. Before nominations open, the committee will need to confirm categories, evaluation criteria, reviewer eligibility and decision dates.')+chips('announcement','contact')+intake('awards'),
 blog:()=>!clinical?para(e.announcement||"Conference news will appear here.")+chips("announcement"):cards([['Methods note','What counts as external validation?','A random split within a single dataset does not establish performance at a second hospital. Report how the external site differs in population and workflow.'],['Writing guide','Describe errors, not just accuracy','Explain what a false positive or a missed case means for the people affected. Include subgroup results where supported.']])+chips('call-for-papers'),
 contact:()=>form(route)+show('faq'),
 announcement:()=>para(e.announcement||'No public announcements yet.')+show('dates'),
 badge:()=>show('trust-charter'),
 brochure:()=>coverImage+para(draft.tagline)+chips('brochure-doc','downloads')+intake('brochure')+show('tracks','people','dates','pricing'),
 'brochure-doc':()=>print+para(heading+' · '+draft.tagline)+show('tracks','dates','people','pricing','publication'),
 'call-for-papers-doc':()=>print+para(heading)+guidance+show('dates','publication'),
 downloads:()=>chips('brochure-doc','call-for-papers-doc','poster','speaker-posters')+show('publication','faq'),
 media:()=>para(shortName()+' · '+heading+' · '+draft.tagline)+chips('poster','speaker-posters','brochure-doc')+show('partners')+intake('media'),
 poster:()=>'<div class="poster-sheet"><small>'+esc(shortName())+''+(liveSite?'':' · Draft')+'</small><h3>'+esc(heading)+'</h3>'+para(draft.tagline)+'<b>'+esc(day+' · '+e.mode)+'</b></div>'+print,
 'speaker-posters':()=>people('speakers','speakers')+(e.speakers.length?print:'')+chips('speakers'),
 privacy:()=>para('Local preview forms do not transmit or retain your answers. Design settings and sample organizer fields are saved in this browser. Do not enter patient data or confidential details. The live privacy notice must be approved before intake opens.'),
 refund:()=>para('There is no active checkout in this preview. Cancellation dates, refund eligibility, processing fees and timelines await organizer approval.')+chips('contact'),
 shipping:()=>!clinical?para("Contact the organizer for delivery and access details.")+chips("contact"):para('This edition is planned as a virtual event. No physical shipping is offered. Digital attendance credentials will depend on confirmed eligibility and issuance.')+chips('contact'),
 terms:()=>para('Draft for review. Authors must have permission from all contributors, protect participant privacy and disclose conflicts. Final registration terms are pending.')+chips('refund','privacy'),
 '404':()=>para('This page could not be found.')+chips('index','contact')
 }
 if(config.simulation)q('links').insertAdjacentHTML('afterbegin','<p>Test site · Synthetic data only. Nothing will be sent or charged.</p>')
 if(liveSite){
  pages.privacy=()=>para('Your details are shared with the conference team to process your request.')+'<a href="https://www.scholarvault.in/privacy">Privacy policy</a>'
  pages.refund=()=>para('Check cancellation and refund terms with the organizer before paying.')+chips('contact')
  pages.terms=()=>para('Submit only work you have permission to share. Acceptance and registration are separate decisions.')+chips('contact','refund')
  pages.shipping=()=>para('Contact the organizers about attendance and access arrangements.')+chips('contact')
 }
 q('home').hidden=route!=='index';q('subpage').hidden=route==='index'
 if(route==='index')q('subpage').replaceChildren()
 if(route!=='index'){
 q('sections').replaceChildren()
 const copy=pageText.body?'<div class="page-prose">'+pageText.body.split(/\n\s*\n/).map(para).join('')+'</div>':''
 let body=pages[route]?pages[route]():form(route)
 if(copy){
  if(['privacy','refund','terms','shipping','blog','404'].includes(route))body=chips('contact')
  else if(['about','call-for-papers','agenda','awards','submit-paper','media','brochure-doc','call-for-papers-doc'].includes(route)&&body.startsWith('<p>'))body=body.slice(body.indexOf('</p>')+4)
  if(route==='agenda')body=show('dates')
 }
 q('subpage').innerHTML=link('index','← '+shortName(),'crumb')+'<small>'+esc(shortName())+' · '+esc(e.mode)+'</small><h2>'+esc(pageText.title||titles[route])+'</h2>'+copy+body+(pageText.closing?'<div class="page-prose">'+para(pageText.closing)+'</div>':'')
 if(q('print'))q('print').onclick=()=>window.print()
 }
 contactFields();receipts();decorate()
 document.title=(pageText.title||titles[route])+' · '+shortName()+(liveSite?'':' | Local preview')
 q('pages').value=route
 update()
 if(feed)document.querySelector('h1').textContent=hero.headline||heading
}

// A paper passes through the scanner, receives a seal and becomes a credential.
function paperPress(){
 const ticks=Array.from({length:27},(_,i)=>'<path d="M'+(50+i*8)+' 188v'+(i%5?4:9)+'"/>').join('')
 const details=Array.from({length:6},(_,i)=>'<path d="M112 '+(87+i*10)+'h'+(i%3?77:54)+'"/>').join('')
 return '<figure class="press"><svg aria-hidden="true" viewBox="0 0 460 366"><defs><linearGradient id="brass"><stop stop-color="#97612b"/><stop offset=".35" stop-color="#ffe5a1"/><stop offset="1" stop-color="#b38237"/></linearGradient></defs>'+
 '<g transform="matrix(.92 .42 -.79 .5 164 44)" stroke-linejoin="round">'+
 '<rect x="6" y="47" width="306" height="196" rx="19" fill="var(--deep)" opacity=".55"/>'+
 '<rect x="0" y="29" width="308" height="200" rx="18" fill="var(--metal)"/><path d="M0 42V14L308 14V42" fill="var(--tint)"/>'+
 '<rect width="308" height="201" rx="18" fill="var(--tint)" stroke="white" stroke-width="2"/>'+
 '<rect x="20" y="15" width="268" height="163" rx="9" fill="var(--metal)" stroke="var(--tint)" stroke-width="6"/>'+
 '<g stroke="var(--deep)" fill="none">'+ticks+'</g>'+
 '<g class="paper"><rect x="87" y="17" width="134" height="158" rx="4" fill="#b3b7bc"/><rect x="87" y="11" width="134" height="158" rx="3" fill="#fffaf0"/><path d="M111 36h86v9h-86zM111 53h64v5h-64z" fill="var(--metal)"/><g stroke="#848890" stroke-width="3">'+details+'</g><g class="seal"><circle cx="194" cy="136" r="23" fill="url(#brass)" stroke="#845720"/><path d="M182 135l10 9 15-18" stroke="#111827" stroke-width="5" fill="none"/></g></g>'+
 '<g class="scanner"><rect x="32" y="31" width="245" height="16" rx="6" fill="var(--deep)"/><rect x="32" y="23" width="245" height="15" rx="4" fill="url(#brass)"/><path d="M64 49h184" stroke="var(--accent)" stroke-width="4"/><path d="M57 26v9M252 26v9" stroke="#785529" stroke-width="4"/></g>'+
 '</g></svg><figcaption><span id="phase"></span><button type="button" id="advance">Next step ↓</button></figcaption></figure>'
}
function illustrate(el,photo,style){
 const img=q('stock-'+photo).content.firstElementChild.cloneNode()
 img.loading="eager"
 img.className=style
 el.prepend(img)
}
let dismissed=''
function notice(text){
 const bar=q('notice')
 try{dismissed=sessionStorage.getItem(key+':notice')||dismissed}catch{}
 bar.hidden=dismissed===text||!!(liveSite&&!feed.announcement)
 bar.innerHTML='<span>'+(liveSite?'':'<b>Local preview</b> · ')+esc(text)+(liveSite&&!feed.open?.abstracts?'':link('submit-paper','Submit abstract →',''))+'</span><button type="button" aria-label="Dismiss announcement">×</button>'
 bar.querySelector('button').onclick=()=>{
  dismissed=text
  try{sessionStorage.setItem(key+':notice',text)}catch{}
  bar.hidden=true
  q('menu').querySelector('.brand').focus({preventScroll:true})
  requestProgress()
 }
}
function decorate(){
 if(!q('explore')){
  q('hero').insertAdjacentHTML('beforeend','<button id="explore">Explore the conference ↓</button>')
  q('explore').onclick=()=>q('sections').scrollIntoView({behavior:animated()?'smooth':'instant'})
 }
 const journey=q('section-journey')
 if(journey){
  journey.querySelector('.cards').insertAdjacentHTML('beforebegin',paperPress())
  q('advance').onclick=()=>{
   const rows=journey.querySelectorAll('.cards>div')
   rows[(+journey.dataset.step+1)%rows.length].scrollIntoView({block:'center',behavior:animated()?'smooth':'instant'})
  }
 }
 const blocks=[...art.querySelectorAll('.block')]
 art.dataset.preset=draft.preset
 for(const b of q('designs').querySelectorAll('[data-preset]'))b.setAttribute('aria-pressed',String(b.dataset.preset===draft.preset))
 for(const block of blocks){
  const style=sectionData(block.id.slice(8)).treatment
  if(!effects.includes(style))continue
  block.dataset.treatment=style
  if(style==='laser')block.insertAdjacentHTML('afterbegin','<div class="laser-floor" aria-hidden="true"><i></i><i></i><i></i></div>')
  if(style==='spotlight')block.onpointermove=ev=>{
   if(!animated()||!draft.respond)return
   const r=block.getBoundingClientRect()
   block.style.setProperty('--spot',(ev.clientX-r.left)+'px '+(ev.clientY-r.top)+'px')
  }
 }
 art.dataset.phone=q('phoneMenu').value
 art.dataset.header=headerChoice.value
 for(const el of q('headerSamples').children)el.setAttribute('aria-pressed',String(el.dataset.style===headerChoice.value))
 const images=[[/diagnos|clinical imaging|radiolog|validation/i,'lab'],[/generative|algorithm|machine learning/i,'code'],[/privacy|security|data protection/i,'models'],[/digital health|global|public health/i,'venture']]
 for(const card of art.querySelectorAll('.cards>div')){
  if(!/^Track [0-9]/.test(card.querySelector('small')?.textContent||''))continue
  const match=images.find(([pattern])=>pattern.test(card.querySelector('b').textContent))
  if(match)illustrate(card,match[1],'track-photo')
 }
 for(const [section,photo] of [['open-data','research'],['publication','library']]){
  const el=q('section-'+section)
  if(el&&!sectionData(section).image)illustrate(el,photo,'editorial-photo')
 }
 art.dataset.nav=q('navigation').value
 art.dataset.story=animated()?q('story').value:'none'
 const menu=q('menu'),toggle=menu.querySelector('.toggle')
 menu.querySelector('.pills').id='chapters'
 menu.querySelector('.pills').insertAdjacentHTML('beforeend',link('submit-paper','Submit abstract','phone-submit'))
 menu.onfocusout=e=>{if(menu.classList.contains('open')&&e.relatedTarget&&!menu.contains(e.relatedTarget))openMenu(false)}
 toggle.setAttribute('aria-controls','chapters');setToggle(toggle,false)
 toggle.onclick=()=>openMenu(!menu.classList.contains('open'))
 menu.insertAdjacentHTML('beforeend','<i class="progress" aria-hidden="true"></i>')
 art.dataset.buttons=q('buttonStyle').value
 art.dataset.entrance=q('entrance').value
 setupParticipation()
 setupPanels()
 setupDepth()
 setupGlobe(edition().starts)
 setupChapters()
 reveal.disconnect()
 if(animated()&&q('story').value!=='none')for(const b of blocks)reveal.observe(b)
 progress()
}
function animated(){return q('run').checked&&!matchMedia('(prefers-reduced-motion: reduce)').matches}
const reveal=new IntersectionObserver(items=>items.forEach(e=>{
 if(!e.isIntersecting)return
 e.target.classList.add('arrived')
 reveal.unobserve(e.target)
}),{rootMargin:'0px 0px -5% 0px'})
function setToggle(toggle,on){
 toggle.setAttribute('aria-label',on?'Close menu':'Open menu')
 toggle.innerHTML=on?(art.dataset.phone==='drawer'?'<svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4 4l12 12M4 16L16 4"/></svg>':'Close ×'):art.dataset.phone==='drawer'?'<svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M2 5h16M2 10h16M7 15h11"/></svg>':art.dataset.phone==='list'?'Menu ⌄':'Menu ☷'
}
function openMenu(on){
 const menu=q('menu'),toggle=menu.querySelector('.toggle')
 menu.classList.toggle('open',on)
 toggle.setAttribute('aria-expanded',String(on))
 setToggle(toggle,on)
 if(on)menu.querySelector('.pills a').focus({preventScroll:true})
}
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&q('menu').classList.contains('open')){openMenu(false);q('menu').querySelector('.toggle').focus()}
})
document.addEventListener('pointerdown',e=>{if(q('menu').classList.contains('open')&&!e.target.closest('#menu'))openMenu(false)})
const clamp01=x=>Math.min(1,Math.max(x,0))
function progress(){
 const rect=art.getBoundingClientRect()
 art.style.setProperty('--progress',clamp01(-rect.top/Math.max(1,rect.height-innerHeight)))
 if(art.dataset.story==='journey'&&route==='index')updateChapters()
 const journey=q('section-journey')
 if(!journey)return
 const steps=[...journey.querySelectorAll('.cards>div')]
 const top=journey.getBoundingClientRect().top
 if(top>innerHeight&&journey.dataset.step)return
 const index=steps.reduce((m,s,i)=>s.getBoundingClientRect().top<innerHeight*.65?i:m,0)
 if(journey.dataset.step!==String(index)){
  journey.dataset.step=index
  steps.forEach((s,i)=>s.classList.toggle('selected',i===index))
  q('phase').textContent='0'+(index+1)+' / 04   ·   '+steps[index].querySelector('b').textContent
  q('advance').textContent=index===3?'Restart ↑':'Next step ↓'
 }
}
let framePending=false
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',()=>{
 art.dataset.story=animated()?q('story').value:'none'
 measureChapters()
})
function requestProgress(){
 if(framePending)return
 framePending=true
 requestAnimationFrame(()=>{framePending=false;progress()})
}
addEventListener('scroll',requestProgress,{passive:true})
addEventListener('resize',requestProgress)

// Natural vertical scrolling drives the chapters. No wheel or touch interception.
let trackGallery=null,chapterObserver=null,measureFrame=0
function setupChapters(){
 chapterObserver?.disconnect()
 trackGallery=null
 if(route!=='index')return
 const tracks=q('section-tracks'),rail=tracks?.querySelector('.cards')
 if(rail&&rail.children.length>1&&q('trackMode').value==='rail'){
  const shell=document.createElement('div')
  shell.className='track-run'
  tracks.before(shell)
  shell.append(tracks)
  const clip=document.createElement('div')
  clip.className='track-clip'
  rail.before(clip)
  clip.append(rail)
  const tools=document.createElement('div')
  tools.className='track-tools'
  tools.innerHTML='<button type="button" class="skip">Skip tracks ↓</button><span></span><button type="button" aria-label="Previous research track">←</button><button type="button" aria-label="Next research track">→</button>'
  tracks.prepend(tools)
  const [skip,prev,next]=tools.querySelectorAll('button')
  const go=y=>scrollTo({top:y,behavior:animated()?'smooth':'instant'})
  skip.onclick=()=>{const el=shell.nextElementSibling||q('links');go(scrollY+el.getBoundingClientRect().top-trackGallery.top);el.tabIndex=-1;el.focus({preventScroll:true})}
  function shift(dir){
   const g=trackGallery
   if(!g)return
   const y=scrollY+shell.getBoundingClientRect().top-g.top
   const idx=Math.round(g.fraction*(rail.children.length-1))
   go(y+g.distance*clamp01((idx+dir)/(rail.children.length-1)))
  }
  prev.onclick=()=>shift(-1);next.onclick=()=>shift(1)
  trackGallery={shell,tracks,rail,clip,prev,next,counter:tools.querySelector('span'),distance:0,fraction:0}
 }
 const quote=q('section-voices')?.querySelector('p')
 if(quote){
  const words=quote.textContent.split(' ')
  quote.replaceChildren(...words.map(w=>{const part=document.createElement('span');part.textContent=w+' ';return part}))
 }
 chapterObserver=new ResizeObserver(queueMeasure)
 for(const el of [art,q('menu'),q('hero'),trackGallery?.tracks,trackGallery?.rail])if(el)chapterObserver.observe(el)
 measureChapters()
}
function queueMeasure(){
 cancelAnimationFrame(measureFrame)
 measureFrame=requestAnimationFrame(measureChapters)
}
function measureChapters(){
 const hero=q('hero'),frame=hero.parentElement,topInset=q('menu').offsetHeight+12
 const expand=route==='index'&&art.dataset.story==='journey'&&art.dataset.entrance==='expand'
 frame.classList.toggle('expanding',expand)
 frame.style.setProperty('--hero-top',Math.min(topInset,innerHeight-hero.offsetHeight)+'px')
 const g=trackGallery
 if(g){
  const {shell,tracks,rail,clip}=g
  const active=art.dataset.story==='journey'&&innerHeight>=580
  const top=q('menu').offsetHeight+20
  shell.classList.toggle('pinned',active)
  const travel=Math.max(0,rail.scrollWidth-clip.clientWidth)
  // Restore the ordinary grid if zoom, landscape or long titles need more height.
  const fits=active&&travel>2&&tracks.offsetHeight+top<=innerHeight-4
  shell.classList.toggle('pinned',fits)
  if(!fits){rail.style.transform='';g.lastTravel=null}
  g.travel=fits?travel:0
  g.distance=fits?Math.round(travel*1.08):0
  g.top=top
  shell.style.setProperty('--run',g.distance+'px')
  shell.style.setProperty('--stick',top+'px')
 }
 requestProgress()
}
function updateChapters(){
 const vh=innerHeight,hero=q('hero'),hr=hero.getBoundingClientRect()
 if(hr.bottom>=0){
  if(art.dataset.entrance==='expand'){
   const frame=hero.parentElement.getBoundingClientRect()
   const zoom=clamp01((hr.top-frame.top)/Math.max(1,frame.height-hr.height))
   hero.style.setProperty('--crop',(14*(1-zoom))+'%')
   hero.style.setProperty('--corners',(36*(1-zoom))+'px')
  }
  const t=clamp01((q('menu').offsetHeight-hr.top)/Math.max(hr.height,1))
  hero.style.setProperty('--drift',Math.round(t*90)+'px')
  hero.style.setProperty('--zoom-in',1+t*.42)
  hero.style.setProperty('--soften',(t*6).toFixed(2)+'px')
  hero.style.setProperty('--fade-out',1-.87*t)
 }
 const g=trackGallery
 if(g?.distance){
  const r=g.shell.getBoundingClientRect()
  const t=clamp01((g.top-r.top)/g.distance)
  if(g.fraction!==t||g.lastTravel!==g.travel){
   g.fraction=t;g.lastTravel=g.travel
   const raw=t*(g.rail.children.length-1),base=Math.floor(raw)
   const mix=clamp01((raw-base-.18)/.64)
   const eased=(base+mix*mix*(3-2*mix))/(g.rail.children.length-1)
   g.rail.style.transform='translate3d('+(-eased*g.travel)+'px,0,0)'
   const n=g.rail.children.length,i=Math.round(t*(n-1))
   g.counter.textContent=String(i+1).padStart(2,'0')+' / '+String(n).padStart(2,'0')
   g.prev.setAttribute('aria-disabled',i===0)
   g.next.setAttribute('aria-disabled',i===n-1)
   g.clip.style.setProperty('--done',(100*(1+t*(n-1))/n)+'%')
  }
 }
 for(const id of ['open-data','about-theme','publication','dates','voices']){
  const el=q('section-'+id)
  if(!el)continue
  const r=el.getBoundingClientRect()
  const t=clamp01((vh-r.top)/(vh*.48+r.height*.38))
  if(el.dataset.reveal===t.toFixed(3))continue
  el.dataset.reveal=t.toFixed(3)
  el.style.setProperty('--reveal',t)
  if(id==='voices'){
   const words=el.querySelectorAll('p span')
   words.forEach((word,i)=>word.classList.toggle('read',i<t*words.length))
  }
 }
}
addEventListener('resize',queueMeasure)

// Local date-only entries stay date-only. Published ISO timestamps are instants.
function showHighlight(e){
 const box=q('spotlight'),now=Date.now()
 box.hidden=true
 box.replaceChildren()
 const precise=v=>typeof v==='string'&&v.includes('T')&&Number.isFinite(Date.parse(v))
 const labels={submissionCloses:'Abstract deadline',registrationCloses:'Registration deadline',starts:'Conference hours',announcement:'Announcement'}
 let field=draft.highlight
 if(field==='none')return
 const end=v=>precise(v)?Date.parse(v):Date.parse(v+'T23:59:59+05:30')
 const live=precise(e.starts)&&Date.parse(e.starts)<=now&&precise(e.ends)&&Date.parse(e.ends)>now
 if(field==='auto'){
  field=live?'starts':Object.keys(labels).filter(k=>k!=='announcement'&&end(e[k])>=now).sort((a,b)=>Date.parse(e[a])-Date.parse(e[b]))[0]
  if(!field&&e.announcement)field='announcement'
 }
 if(!field)return
 const v=e[field],conference=field==='starts'
 let detail=field==='announcement'?v||'No announcement yet':date(v)
 if(conference&&e.ends&&v&&e.ends!==v){
  const fmt=new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'})
  if(Date.parse(e.ends)<Date.parse(v))detail='Check the conference end date and time'
  else if(precise(v)&&precise(e.ends))detail=fmt.formatRange(new Date(v),new Date(e.ends))
  else detail+=' – '+date(e.ends)
 }
 let countdown=''
 if(field!=='announcement'&&precise(v)){
  const delta=(conference&&live?Date.parse(e.ends):Date.parse(v))-now
  const mins=Math.ceil(delta/60000)
  if(mins>0)countdown=(conference&&live?'Ends in ':conference?'Starts in ':'Closes in ')+
   (mins>=1440?Math.floor(mins/1440)+'d ':'')+Math.floor(mins%1440/60)+'h '+String(mins%60).padStart(2,'0')+'m'
  else if(!conference)countdown='Closed'
 }
 box.innerHTML='<div><small>'+esc(labels[field])+'</small><strong>'+esc(detail)+'</strong></div>'+(countdown?'<b>'+esc(countdown)+'</b>':'')
 box.hidden=false
}
setInterval(()=>{if(!document.hidden&&route==='index')showHighlight(edition())},30000)


// Natural Earth 1:110m land, public domain. Two-degree scan lines, longitude in hundredths.
const landPoints=atob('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')

function setupDepth(){
 if(!q('depth').checked)return
 for(const card of art.querySelectorAll('.cards>div:has(.track-photo)')){
  card.classList.add('depth')
  card.onpointermove=ev=>{
   if(!animated()||!q('respond').checked||ev.pointerType==='touch')return
   const box=card.getBoundingClientRect()
   const x=clamp01((ev.clientX-box.left)/box.width)-.5,y=clamp01((ev.clientY-box.top)/box.height)-.5
   card.style.setProperty('--rx',(-y*12)+'deg')
   card.style.setProperty('--ry',(x*14)+'deg')
   card.style.setProperty('--pan',(-x*18)+'px')
   card.style.setProperty('--glint',((x+.5)*100)+'%')
  }
  card.onpointerleave=()=>card.removeAttribute('style')
 }
}
let stopWorld=()=>{}
function setupGlobe(starts){
 stopWorld()
 const host=q('section-contact-location')
 if(!host||!q('world').checked)return
 const cities=[['Chennai',13,80,'Asia/Kolkata'],['Kuala Lumpur',3,102,'Asia/Kuala_Lumpur'],['Dubai',25,55,'Asia/Dubai'],['London',51,0,'Europe/London'],['Lagos',6,3,'Africa/Lagos'],['New York',41,-74,'America/New_York'],['Sydney',-34,151,'Australia/Sydney']]
 host.insertAdjacentHTML('afterbegin','<div class="world"><canvas aria-hidden="true" width="720" height="520"></canvas><div><label>Conference time in <select aria-label="Conference city">'+cities.map(([city],i)=>'<option value="'+i+'">'+city+'</option>').join('')+'</select></label><button type="button">Pause</button></div><output aria-live="polite"></output></div>')
 const panel=host.querySelector('.world'),map=panel.querySelector('canvas'),c=map.getContext('2d')
 const citiesSelect=panel.querySelector('select'),pause=panel.querySelector('button')
 const rad=Math.PI/180,dots=[]
 for(let i=0;i<landPoints.length;i+=3){
  const lon=((landPoints.charCodeAt(i)*256+landPoints.charCodeAt(i+1))/100-180)*rad
  const lat=(landPoints.charCodeAt(i+2)-90)*rad
  dots.push([Math.cos(lat)*Math.sin(lon),Math.sin(lat),Math.cos(lat)*Math.cos(lon)])
 }
 let longitude=80,drag=null,paused=!animated(),frame=0,active=false,lastTime=0
 const point=([,lat,lon])=>[Math.cos(lat*rad)*Math.sin((lon-longitude)*rad),Math.sin(lat*rad),Math.cos(lat*rad)*Math.cos((lon-longitude)*rad)]
 function paintWorld(){
  c.clearRect(0,0,720,520)
  const palette=getComputedStyle(art),s=Math.sin(longitude*rad),k=Math.cos(longitude*rad)
  c.save();c.translate(360,259)
  c.fillStyle=palette.getPropertyValue('--sea');c.strokeStyle=c.fillStyle
  c.beginPath();c.arc(0,0,234,0,Math.PI*2)
  c.globalAlpha=.08;c.fill()
  c.globalAlpha=.58;c.lineWidth=2.5;c.stroke()
  c.globalAlpha=.16;c.lineWidth=1.5
  for(const width of [85,170]){
   c.beginPath();c.ellipse(0,0,width,233,0,0,Math.PI*2);c.stroke()
  }
  for(const y of [-116,0,116]){
   const end=Math.sqrt(233**2-y**2)
   c.beginPath();c.moveTo(-end,y);c.lineTo(end,y);c.stroke()
  }
  for(const [x,y,z] of dots){
   const d=z*k+x*s
   if(d<=0)continue
   c.globalAlpha=.63+d*.35;c.fillRect(232*(x*k-z*s)-3,-232*y-3,6,6)
  }
  const chosen=citiesSelect.selectedIndex,[X,Y]=point(cities[0])
  cities.forEach((city,i)=>{
   const [x,y,z]=point(city)
   if(z<0)return
   const a=x*232,b=-y*232
   if(i&&point(cities[0])[2]>0){
    c.globalAlpha=.66;c.lineWidth=2;c.beginPath();c.moveTo(232*X,-232*Y);c.quadraticCurveTo((232*X+a)/2,Math.min(b,-232*Y)-80,a,b);c.stroke()
   }
   c.globalAlpha=1;c.beginPath();c.arc(a,b,i===chosen?10:5,0,Math.PI*2);c.fill()
   if(i===chosen){c.beginPath();c.arc(a,b,16,0,Math.PI*2);c.stroke()}
  })
  c.restore()
 }
 function loop(now){
  if(!active||paused||!animated())return
  if(now-lastTime>50){longitude+=.24;paintWorld();lastTime=now}
  frame=requestAnimationFrame(loop)
 }
 function play(next){
  paused=!next
  pause.textContent=paused?'Rotate':'Pause';pause.disabled=!animated()
  cancelAnimationFrame(frame);paintWorld()
  if(!paused&&active)frame=requestAnimationFrame(loop)
 }
 function showTime(){
  const city=cities[citiesSelect.selectedIndex]
  panel.querySelector('output').textContent=starts?.includes('T')&&Number.isFinite(Date.parse(starts))?new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:city[3]}).format(new Date(starts))+' · '+city[0]+' local time':'Start time to be confirmed'
  longitude=city[2];paintWorld()
 }
 citiesSelect.onchange=()=>{showTime();play(false)}
 pause.onclick=()=>play(paused)
 map.onpointerdown=e=>{drag=e.clientX;map.setPointerCapture(e.pointerId);play(false)}
 map.onpointermove=e=>{if(drag!==null){longitude+=(drag-e.clientX)*.55;drag=e.clientX;paintWorld()}}
 map.onlostpointercapture=()=>drag=null
 const observer=new IntersectionObserver(([entry])=>{active=entry.isIntersecting;play(!paused)})
 observer.observe(map);showTime();play(!paused)
 art.addEventListener('palettechange',paintWorld)
 stopWorld=()=>{art.removeEventListener('palettechange',paintWorld);observer.disconnect();active=false;cancelAnimationFrame(frame)}
}

function setupPanels(){
 art.dataset.audience=q('audience').value
 const tracks=q('section-tracks')?.querySelector('.cards')
 const audience=q('section-why-submit')?.querySelector('.cards')
 if(tracks&&q('trackMode').value==='accordion')expandPanels(tracks,'accordion')
 if(audience&&q('audience').value==='feature')expandPanels(audience,'showcase')
}
function expandPanels(list,kind){
 const rows=[...list.children]
 if(!rows.length)return
 list.classList.add(kind)
 function activate(i){
  rows.forEach((row,j)=>{
   row.classList.toggle('current',j===i)
   row.querySelector('button').setAttribute('aria-expanded',String(j===i))
  })
 }
 rows.forEach((row,i)=>{
  const button=document.createElement('button')
  button.type='button'
  button.textContent=row.querySelector('small').textContent
  button.setAttribute('aria-label',button.textContent+' · '+row.querySelector('b').textContent)
  row.querySelector('small').replaceWith(button)
  if(kind==='showcase')illustrate(row,['research','lab','models'][i%3],'scene')
  row.onpointerenter=ev=>{if(ev.pointerType==='mouse'&&q('respond').checked)activate(i)}
  button.onfocus=button.onclick=()=>activate(i)
  button.onkeydown=e=>{
   if(['ArrowRight','ArrowDown','ArrowLeft','ArrowUp'].includes(e.key)){
    e.preventDefault()
    rows[(i+(/Right|Down/.test(e.key)?1:-1)+rows.length)%rows.length].querySelector('button').focus()
   }
  }
 })
 activate(0)
}

function setupParticipation(){
 art.dataset.tug=String(animated()&&draft.respond)
 const form=q('subpage').querySelector('form.panel')
 if(form&&['submit-paper','register'].includes(route)&&['both',route].includes(draft.laser)){
  const light=document.createElement('div')
  light.className='laser-floor'
  light.setAttribute('aria-hidden','true')
  light.innerHTML='<i></i><i></i><i></i>'
  form.before(light)
  light.onpointermove=ev=>{
   if(!animated()||!draft.respond)return
   const r=light.getBoundingClientRect()
   light.style.setProperty('--beam',40+20*(ev.clientX-r.left)/r.width+'%')
  }
  light.onpointerleave=()=>light.style.removeProperty('--beam')
 }
 for(const card of art.querySelectorAll('.portraits>div')){
  if(!card.querySelector('img')){
   const initials=document.createElement('span')
   initials.textContent=card.querySelector('b').textContent.trim().split(/\s+/).slice(-2).map(n=>n[0]).join('')
   initials.setAttribute('aria-hidden','true')
   card.prepend(initials)
  }
  card.onpointermove=ev=>{
   if(!animated()||!draft.respond||ev.pointerType==='touch')return
   const r=card.getBoundingClientRect(),x=(ev.clientX-r.left)/r.width,y=(ev.clientY-r.top)/r.height
   card.style.setProperty('--light',x*100+'% '+y*100+'%')
   card.style.transform='perspective(900px) rotateX('+(0.5-y)*10+'deg) rotateY('+(x-.5)*12+'deg)'
  }
  card.onpointerleave=()=>card.removeAttribute('style')
 }
 for(const badge of art.querySelectorAll('.badges>div')){
  const label=document.createElement('span')
  label.textContent=shortName()
  badge.prepend(label)
  if(!animated()||!draft.respond)continue
  badge.onpointerdown=ev=>{
   if(ev.button!==0||!ev.isPrimary)return
   badge.setPointerCapture(ev.pointerId)
   badge.classList.add('held')
   badge.onpointermove=e=>{
    const dx=Math.min(1,Math.max(-1,(e.clientX-ev.clientX)/105))
    badge.style.transform='rotate('+(-14*dx)+'deg)'
   }
  }
  badge.onlostpointercapture=()=>{
   badge.onpointermove=null
   badge.classList.remove('held')
   badge.style.transform=''
  }
 }
}

function cleanSections(raw){
 const result={}
 if(raw&&typeof raw==='object')for(const [id,item] of Object.entries(raw)){
  if(!/^[a-z-]+$/.test(id)||!item)continue
  result[id]={reference:safeReference(item.reference||''),notes:String(item.notes||'').slice(0,500),treatment:effects.includes(item.treatment)?item.treatment:'',hidden:item.hidden===true,title:String(item.title||'').slice(0,110),copy:String(item.copy||'').slice(0,1400),alt:String(item.alt||'').slice(0,180),image:photoPattern.test(item.image)?item.image:''}
 }
 return result
}
let ordered=[],catalog={}
function sectionData(id){return draft.sections?.[id]||{}}
function buildSections(B){
 catalog=B
 const keys=Object.keys(B)
 ordered=[...new Set([...(Array.isArray(draft.order)?draft.order:[]),...keys])].filter(k=>keys.includes(k))
 const zone=q('zone'),id=ordered.includes(zone.value)?zone.value:ordered[0]
 if(zone.dataset.list!==ordered.join(',')){
  zone.dataset.list=ordered.join(',')
  q('list').previousElementSibling.textContent='Page order · '+(ordered.length+1)
  q('list').replaceChildren(...['Hero',...ordered.map(k=>B[k][0])].map(t=>{const li=document.createElement('li');li.textContent=t;return li}))
  zone.replaceChildren(...ordered.map((k,i)=>new Option(String(i+1).padStart(2,'0')+'   '+B[k][0],k)))
  zone.value=id
 }
 if(!q('composer').contains(document.activeElement)||document.activeElement===zone)syncZone()
 q('earlier').disabled=id===ordered[0]
 q('later').disabled=id===ordered.at(-1)
 q('locate').disabled=!!sectionData(id).hidden
 q('removeImg').disabled=!sectionData(id).image
 for(const el of q('visit').options)if(el.value.startsWith('section-'))el.disabled=!!sectionData(el.value.slice(8)).hidden
}
function syncZone(){
 const id=q('zone').value,item=sectionData(id),row=catalog[id]
 q('inspiration').value=item.reference||''
 q('inspirationNote').value=item.notes||''
 q('treatment').value=item.treatment||''
 showReference()
 q('zoneTitle').placeholder=row[1]
 q('zoneTitle').value=item.title||''
 q('zoneCopy').placeholder=row[2].startsWith('<p>')?row[2].split('</p>')[0].slice(3):'Optional introduction'
 q('zoneCopy').disabled=false
 q('zoneCopy').value=item.copy||''
 q('zoneAlt').value=item.alt||''
 q('visibleZone').checked=!item.hidden
 q('zoneNote').textContent=item.hidden?'Hidden on home. The full page is still available.':''
}
function patchZone(change,id=q('zone').value){
 draft.sections={...draft.sections,[id]:change?{...sectionData(id),...change}:{}}
 persist();render()
}
q('zone').onchange=()=>{syncZone();buildSections(catalog)}
for(const [key,field] of Object.entries({zoneTitle:'title',zoneCopy:'copy',zoneAlt:'alt'}))
 q(key).oninput=e=>patchZone({[field]:e.target.value})
q('visibleZone').onchange=e=>{patchZone({hidden:!e.target.checked});syncZone()}
q('removeImg').onclick=()=>patchZone({image:''})
q('resetZone').onclick=()=>{patchZone(null);syncZone()}
q('locate').onclick=()=>{
 openSiteView()
 const id='section-'+q('zone').value
 const go=()=>q(id)?.scrollIntoView({block:'start'})
 if(route==='index')go()
 else{addEventListener('hashchange',go,{once:true});location.hash='studio/index'}
}
for(const [key,step] of [['earlier',-1],['later',1]])q(key).onclick=()=>{
 const i=ordered.indexOf(q('zone').value),j=i+step
 if(!ordered[j])return
 const order=ordered.slice()
 ;[order[i],order[j]]=[order[j],order[i]]
 draft.order=order;persist();render()
}
q('zoneFile').onchange=async ev=>{
 const file=ev.target.files[0],id=q('zone').value
 if(!file)return
 ev.target.value=''
 try{
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>12000000)throw Error()
  const bitmap=await createImageBitmap(file),c=document.createElement('canvas')
  const ratio=Math.min(1,1200/Math.max(bitmap.width,bitmap.height))
  c.width=Math.max(1,bitmap.width*ratio);c.height=Math.max(1,bitmap.height*ratio)
  c.getContext('2d').drawImage(bitmap,0,0,c.width,c.height);bitmap.close()
  const image=c.toDataURL('image/webp',.8)
  if(image.length>550000)throw Error()
  patchZone({image},id)
  q('zoneNote').textContent='Image added. Download the design to keep a copy.'
 }catch{q('zoneNote').textContent='Try a smaller JPG, PNG or WebP image.'}
}
const snapshots=[]
q('snapshot').onclick=()=>{
 if(deviceHistory){
  const design=designData()
  parent.postMessage({type:'studio:checkpoint',design},config.parentOrigin)
  q('versionNote').textContent='Saving on this device…'
 }
 snapshots.unshift({draft:structuredClone(draft)})
 snapshots.splice(8)
 q('checkpoints').prepend(new Option(new Date().toLocaleTimeString()+' · '+draft.short))
 if(q('checkpoints').length>8)q('checkpoints').remove(8)
 q('checkpoints').selectedIndex=0;q('revert').disabled=false
}
q('revert').onclick=()=>{
 const chosen=snapshots[q('checkpoints').selectedIndex]
 if(chosen.design){applyDesign(chosen.design);persist();render()}
 else{draft=structuredClone(chosen.draft);loadControls();saveLocal()}
 syncZone()
}
q('duplicate').hidden=!!config.embedded
q('fork').onclick=()=>{
 const next=q('newSlug').value.trim().toLowerCase()
 const note=q('versionNote'),dest='scholarvault:studio:'+next+':v1'
 if(!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(next)||next.length>96||next===slug){note.textContent='Choose a different slug using letters, digits and hyphens.';return}
 try{
  if(localStorage.getItem(dest)){note.textContent='This draft already exists. Choose a new slug.';return}
  const style={}
  for(const id of [...controls,'order'])if(!Object.hasOwn(fields,id)&&!['name','tagline','photo'].includes(id))style[id]=draft[id]
  localStorage.setItem(dest,JSON.stringify(style))
  const url=new URL(location.href);url.searchParams.set('edition',next);url.hash='studio/index'
  location.assign(url)
 }catch{note.textContent='Storage unavailable. Download your design instead.'}
}

const heroFields={headline:['headline',160],theme:['conferenceTheme',240],quote:['heroQuote',360],eyebrow:['eyebrow',110]}
const contentPages=Object.keys(titles).filter(id=>id!=='index')
function normalContent(raw){
 const content={hero:{},pages:{},labels:{}}
 const get=(v,n)=>typeof v==='string'?v.slice(0,n):''
 for(const [k,[,n]] of Object.entries(heroFields))content.hero[k]=get(raw?.hero?.[k],n)
 if(!content.hero.headline)content.hero.headline=get(raw?.hero?.title,160)
 for(const k of contentPages)content.pages[k]={title:get(raw?.pages?.[k]?.title,160),body:get(raw?.pages?.[k]?.body,6000),closing:get(raw?.pages?.[k]?.closing,1600)}
 for(const [k,v] of Object.entries(raw?.labels||{}))if(/^[a-z-]+$/.test(k))content.labels[k]=get(v,90)
 return content
}
const pagePicker=q('copyPage')
pagePicker.replaceChildren(...contentPages.map(k=>new Option(titles[k],k)))
function syncContent(){
 const c=draft.content||{},id=pagePicker.value
 for(const [key,[field]] of Object.entries(heroFields))if(document.activeElement!==q(field))q(field).value=c.hero?.[key]||''
 q('headline').placeholder=draft.name
 q('conferenceTheme').placeholder=draft.tagline
 q('pageHeading').placeholder=titles[id]
 if(document.activeElement!==q('pageHeading'))q('pageHeading').value=c.pages?.[id]?.title||''
 if(document.activeElement!==q('pageEnd'))q('pageEnd').value=c.pages?.[id]?.closing||''
 if(document.activeElement!==q('pageBody'))q('pageBody').value=c.pages?.[id]?.body||''
}
function editText(group,key,val){
 const c=normalContent(draft.content)
 if(group==='hero')c.hero[key]=val
 else c.pages[pagePicker.value][key]=val
 draft.content=c;persist();render()
}
pagePicker.onchange=syncContent
q('pageView').onclick=()=>{openSiteView();location.hash='studio/'+pagePicker.value}
for(const [key,[field]] of Object.entries(heroFields))q(field).oninput=e=>editText('hero',key,e.target.value)
q('pageHeading').oninput=e=>editText('pages','title',e.target.value)
q('pageEnd').oninput=e=>editText('pages','closing',e.target.value)
q('pageBody').oninput=e=>editText('pages','body',e.target.value)
function currentCopy(empty){
 const c=normalContent(empty?null:draft.content)
 const sections=Object.fromEntries(ordered.map(id=>{
  const {title,copy,reference,notes,treatment}=empty?{}:sectionData(id)
  return [id,{label:c.labels[id]||'',title:title||'',body:copy||'',reference:reference||'',notes:notes||'',treatment:treatment||''}]
 }))
 const values=keys=>Object.fromEntries(keys.map(k=>[k,empty?'':draft[k]||'']))
 return {conference:values(['name','short','mode']),dates:values(dateFields),fees:empty?[]:parseFees(draft.fees),hero:c.hero,sections,pages:c.pages,tracks:empty?[]:lines(draft.tracks)}
}
function flattenCopy(data,prefix='',bag=new Map()){
 if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Use the template field names.')
 for(const [k,v] of Object.entries(data)){
  if(!/^[a-zA-Z0-9-]+$/.test(k))throw Error('Unknown field. Use a fresh template.')
  const path=prefix?prefix+'.'+k:k
  if(typeof v==='string'||path==='tracks'||path==='fees')bag.set(path,v)
  else if(path.split('.').length<3)flattenCopy(v,path,bag)
  else throw Error('Invalid field '+path)
 }
 return bag
}
function saveCopy(empty,md=false){
 const data=currentCopy(empty)
 const raw=md?briefMarkdown(data):JSON.stringify(empty?{instructions:briefInstructions,questions:briefQuestions,...data}:data,null,2)
 const a=document.createElement('a')
 a.download=slug+(empty?'-template':'-copy')+(md?'.md':'.json')
 a.href=URL.createObjectURL(new Blob([raw],{type:'text/plain;charset=utf-8'}));a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),2000)
}
q('sampleJson').onclick=()=>saveCopy(true)
q('sampleMd').onclick=()=>saveCopy(true,true)
q('exportCopy').onclick=()=>saveCopy(false)
function readCopy(text){
 text=text.trim().replace(/^```(?:json|markdown|md)?\s*\n/i,'').replace(/\n```$/,'')
 if(text.length>350000)throw Error('Use a file under 350 KB.')
 if(text.startsWith('{')){
  const data=JSON.parse(text)
  delete data.instructions;delete data.questions
  return flattenCopy(data)
 }
 text=text.replace(/<!--[\s\S]*?-->/g,'').trim()
 const out=new Map(),parts=text.split(/^##\s+([^\n]+)$/gm)
 if(parts.length<3||parts[0].trim())throw Error('Use JSON or start with a template heading such as ## hero.theme')
 for(let i=1;i<parts.length;i+=2){
  const path=parts[i].trim()
  if(out.has(path))throw Error('Repeated heading '+path)
  out.set(path,path==='fees'?parseFees(parts[i+1]):path==='tracks'?lines(parts[i+1]).map(t=>t.replace(/^[-*]\s+/,'')):parts[i+1].trim())
 }
 return out
}
let changeList=[],beforeCopy=null
const noteCopy=msg=>q('contentNote').textContent=msg
function clearReview(){changeList=[];q('diff').replaceChildren();q('acceptCopy').hidden=true}
function reviewCopy(raw){
 clearReview()
 try{
  const current=flattenCopy(currentCopy(false)),changes=readCopy(raw)
  for(const [path,input] of changes){
   if(!current.has(path))throw Error('Unknown field “'+path+'”. Use this edition’s template.')
   if(path==='fees'){
    if(!Array.isArray(input)||input.length>50)throw Error('Provide a list of up to 50 passes.')
    const seen=new Set()
    for(const row of input){
     if(!row||typeof row.name!=='string'||!row.name.trim()||row.name.length>120||/[|\n\r]/.test(row.name)||!['INR','USD','MYR'].includes(row.currency)||!/^\d{1,7}(\.\d{1,2})?$/.test(String(row.amount)))throw Error('Each pass needs a name, INR, USD or MYR and a non-negative amount in major units.')
     const fee={name:row.name.trim(),currency:row.currency,amount:Number(row.amount)}
     const id=feeKey(fee)
     if(seen.has(id))throw Error('Repeated pass and currency. Use a distinct category.')
     seen.add(id)
     const existing=current.get(path).filter(f=>feeKey(f)===id)
     if(existing.length>1)throw Error('Multiple passes share that name. Edit them in Organizer.')
     if(existing.length&&Number(existing[0].amount)===fee.amount)continue
     changeList.push({path,fee,old:existing.length?fee.currency+' '+existing[0].amount:'',value:fee.name+' · '+fee.currency+' '+fee.amount})
    }
    continue
   }
   if(path==='tracks'){
    if(!Array.isArray(input)||input.some(v=>typeof v!=='string'||v.length>180||/[\n\r]/.test(v)))throw Error('Tracks must be a list of short names.')
    const known=new Set(current.get(path).map(x=>x.toLowerCase()))
    for(const label of input.map(v=>v.trim()))if(label&&!known.has(label.toLowerCase())){
     known.add(label.toLowerCase());changeList.push({path,value:label,old:''})
    }
    continue
   }
   const [group,id,field]=path.split('.')
   if(group==='dates'&&input.trim()&&!validDay(input.trim()))throw Error(path+' needs YYYY-MM-DD.')
   if(path==='conference.mode'&&input.trim()&&!['Online','Virtual','Hybrid','In person'].includes(input.trim()))throw Error('Mode must be Online, Virtual, In person or Hybrid.')
   if(field==='reference'&&input.trim()&&!safeReference(input.trim()))throw Error('Use an HTTP or HTTPS reference link.')
   if(field==='treatment'&&input.trim()&&!effects.includes(input.trim()))throw Error('Unknown section treatment.')
   const max=field==='reference'?2000:field==='notes'?500:field==='closing'?1600:group==='conference'?200:group==='hero'?heroFields[id][1]:group==='pages'?(field==='body'?6000:160):field==='body'?1400:field==='title'?110:90
   const value=input.trim()
   if(value.length>max)throw Error(path+' allows '+max+' characters.')
   if(value&&value!==current.get(path))changeList.push({path,value,old:current.get(path)})
  }
  for(const item of changeList){
   const label=document.createElement('label'),box=document.createElement('input')
   box.type='checkbox';box.checked=true;item.box=box
   label.append(box,' '+(item.path==='tracks'?'Add track':item.path))
   if(item.old){const old=document.createElement('del');old.textContent=item.old;label.append(old)}
   const preview=document.createElement('span');preview.textContent=item.value;label.append(preview)
   q('diff').append(label)
  }
  q('acceptCopy').hidden=!changeList.length
  noteCopy(changeList.length?changeList.length+' proposed changes. Review before applying.':'No new content found.')
 }catch(err){clearReview();noteCopy(err.message)}
}
q('reviewCopy').onclick=()=>reviewCopy(q('pasteCopy').value)
q('trackReview').onclick=()=>reviewCopy(JSON.stringify({tracks:lines(q('newTracks').value)}))
q('pasteCopy').oninput=q('newTracks').oninput=clearReview
q('importFile').onchange=async ev=>{
 const file=ev.target.files[0];ev.target.value='';clearReview()
 if(!file)return
 if(file.size>350000)return noteCopy('Use a file under 350 KB.')
 try{reviewCopy(await file.text())}catch{noteCopy('Could not read the file.')}
}
function notifySettings(settings){
 if(config.parentOrigin&&parent!==window)parent.postMessage({type:'studio:settings',slug,settings},config.parentOrigin)
}
q('acceptCopy').onclick=()=>{
 const selected=changeList.filter(x=>x.box.checked)
 if(!selected.length)return noteCopy('Select a change first.')
 const c=normalContent(draft.content),tracks=lines(draft.tracks),sections={...draft.sections},fees=parseFees(draft.fees),settings={}
 const existing=flattenCopy(currentCopy(false))
 for(const {path,value,old,fee} of selected){
  const [group,id,key]=path.split('.')
  if(group==='fees'){
   const prior=fees.find(f=>feeKey(f)===feeKey(fee))
   if((prior?prior.currency+' '+prior.amount:'')!==old)return noteCopy('A fee changed. Review again.')
   if(prior)prior.amount=fee.amount
   else fees.push(fee)
  }else if(group==='tracks'){
   if(!tracks.some(t=>t.toLowerCase()===value.toLowerCase()))tracks.push(value)
  }else if(existing.get(path)!==old)return noteCopy('Your text changed. Review again before applying.')
  else if(group==='dates'||group==='conference')settings[id]=value
  else if(group==='hero')c.hero[id]=value
  else if(group==='pages')c.pages[id][key]=value
  else if(key==='label')c.labels[id]=value
  else sections[id]={...sections[id],[key==='body'?'copy':key]:value}
 }
 const added=selected.some(x=>x.path==='tracks')
 if(selected.some(x=>x.path==='fees'))settings.fees=fees.map(f=>[f.name,f.currency,f.amount].join('|')).join('\n')
 if(added)settings.tracks=tracks.join('\n')
 const merged={...draft,...settings}
 for(const [a,b] of [['starts','ends'],['submissionOpens','submissionCloses'],['registrationOpens','registrationCloses'],['submissionCloses','ends']]){
  if((settings[a]||settings[b])&&merged[a]&&merged[b]&&merged[a]>merged[b])return noteCopy(a+' must be on or before '+b+'.')
 }
 if(added&&tracks.length>12)return noteCopy('Choose up to 12 tracks including existing ones.')
 beforeCopy={content:draft.content,sections:draft.sections,...Object.fromEntries(Object.keys(settings).map(k=>[k,draft[k]]))}
 draft.content=c;draft.sections=sections
 for(const [k,v] of Object.entries(settings))q(k).value=v
 if(Object.keys(settings).length){feed=null;badge=null;source='Imported draft';notifySettings(settings)}
 clearReview();persist();render();syncZone()
 q('undoCopy').hidden=false
 noteCopy('Applied '+selected.length+' changes locally.'+(Object.keys(settings).length?' Review conference settings before saving.':''))
}
q('undoCopy').onclick=()=>{
 if(!beforeCopy)return
 Object.assign(draft,beforeCopy);loadControls();beforeCopy=null
 q('undoCopy').hidden=true;clearReview();persist();render();syncZone();notifySettings(null);noteCopy('Import undone.')
}

const dateFields=['submissionOpens','submissionCloses','registrationOpens','registrationCloses','starts','ends']
const validDay=s=>/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s
const feeKey=f=>f.name.trim().toLowerCase()+'|'+f.currency
const parseFees=s=>lines(s).map(row=>{
 const [name,currency,amount,...extra]=row.split('|').map(x=>x.trim())
 if(extra.length||!name||!currency||!amount)throw Error('Use one pass per line as Name | INR | 2500.')
 return {name,currency,amount}
})
const briefInstructions=[
 'You are helping an organizer prepare a ScholarVault conference website. Ask for missing facts in one short list. Return the completed template with matching field names, as a single file. Leave unknown items blank. Never guess dates, prices, policies, affiliations, speakers, accreditation, indexing, awards or verification claims.',
 'Use only organizer-approved facts. Write original plain text in the requested language. No HTML, scripts, invented quotations or private contact lists. Blank fields keep existing values. Live names, fees, dates and badges come from Organizer.',
 'Dates use YYYY-MM-DD in India time. Use Online, Hybrid or In person for mode. Tracks are unique titles, maximum 12 in total. Prices use whole currency units with up to two decimals. Never convert currencies. Use a separate item per pass and currency. A matching name and currency updates a price.',
 'Hero headline is the site headline. Theme is the central research question or theme. Quote is an approved quotation with attribution or an original tagline. Eyebrow is a short edition label.',
 'For each home section write label (90 characters), title (110) and body (1400). Reference is an optional HTTP or HTTPS URL. Notes describe what to borrow. Leave treatment blank or use spotlight, reveal, laser or editorial. For FAQ, use a question on one line, answer below, and a blank line between entries.',
 'On each page give a title (160 characters), body (6000) above the live information or form and closing (1600) below it. Use blank lines between paragraphs. Keep essential policies in the appropriate policy pages. Do not repeat dynamic lists.'
]
const briefQuestions={
 conference:'What are the full title, short name including the year, and delivery mode?',
 dates:'When do submissions and registration open and close? What are the first and last event days?',
 fees:'Which pass types and amounts have been approved? JSON format [{"name":"Student","currency":"INR","amount":2500}]. Markdown format Student | INR | 2500. Example only, remove unless confirmed.',
 tracks:'List research tracks, one per line in Markdown or an array of strings in JSON.',
 about:'What gap does the event address? Who convenes it? What should delegates learn?',
 'call-for-papers':'Which work is in scope? Explain review criteria, ethics, AI disclosure, author requirements and the difference between acceptance and publication.',
 'submit-paper':'Above the form, how should authors prepare the abstract, file, keywords and coauthor details? Below it, explain confirmation, tracking, revisions and support. Verify word limits first.',
 speakers:'Above the confirmed roster, introduce the speaker programme. Below, explain what speakers cover and how to propose a talk. Never name unconfirmed participants.',
 committee:'What are the review and governance responsibilities? Explain conflicts and eligibility.',
 agenda:'Provide approved session titles, times and time zone, breaks, participation and access instructions. Avoid private joining links.',
 register:'Who qualifies for each pass? Explain inclusions, tax, fees, payment confirmation and how delegates access the event. Do not invent amounts.',
 refund:'Ask about cancellation deadlines and time zone, refund percentages, processing fees, taxes, substitutions, no-shows, postponement or organizer cancellation, request channel, evidence required, processing times and return method. Use only approved terms.',
 shipping:'Which materials are digital or physical? How and when are they delivered? Include charges, corrections and delayed delivery support.',
 terms:'What conditions apply to authorship, conduct, presentation, copyright, recording consent, changes and disputes?',
 privacy:'Which details are collected, why, by whom, for how long and how can the participant exercise their choices?',
 awards:'What awards are approved? Who is eligible? How are nominations and decisions handled?',
 blog:'Provide an approved editorial update or research story with source attribution.',
 contact:'Which organizer channel should visitors use and when can they expect a response?',
 announcement:'Explain where important changes are posted. The active banner comes from Organizer.',
 badge:'Explain the scope of verification. Leave all evidence and scores to the current assessment.',
 brochure:'Why request the brochure? What information does it contain?',
 'brochure-doc':'Write a printable programme overview and key delegate instructions.',
 'call-for-papers-doc':'Write a printable call with research scope, review and submission instructions.',
 'speaker-form':'What topics are welcome and what details and permissions should speakers provide?',
 'committee-form':'What expertise, duties and availability should applicants describe?',
 'interest-form':'What updates can visitors request and how may they opt out?',
 downloads:'Which resources are available and who should use each?',
 media:'Provide the approved public description and media usage rules.',
 poster:'Write a short invitation and a clear call to action.',
 'speaker-posters':'How may confirmed speaker cards be shared and credited?',
 '404':'How should someone return to the event or find support?'
}
function briefMarkdown(data){
 return '<!--\n'+briefInstructions.join('\n')+'\n-->\n\n'+[...flattenCopy(data).keys()].map(key=>{
  const [group,id,field]=key.split('.')
  const hint=group==='pages'?(field==='title'?briefQuestions[id]:''):!field?briefQuestions[group]:''
  return '## '+key+'\n'+(hint?'<!-- '+hint+' -->\n':'')+'\n'
 }).join('\n')
}
const effects=['spotlight','reveal','laser','editorial']
function safeReference(s){
 try{
  const url=new URL(s)
  return ['http:','https:'].includes(url.protocol)&&!url.username&&!url.password&&s.length<=2000?url.href:''
 }catch{return ''}
}
function showReference(){
 const text=q('inspiration').value.trim(),url=safeReference(text)
 q('referenceLink').hidden=!url
 if(url)q('referenceLink').href=url
 else q('referenceLink').removeAttribute('href')
 q('referenceState').textContent=text&&!url?'Use an HTTP or HTTPS address.':url?'Reference saved privately. External code is never loaded.':''
}
q('inspiration').onchange=ev=>{const url=safeReference(ev.target.value.trim());if(url||!ev.target.value.trim())patchZone({reference:url});showReference()}
q('inspirationNote').onchange=ev=>patchZone({notes:ev.target.value})
q('treatment').onchange=ev=>patchZone({treatment:ev.target.value})
q('matchEffect').onclick=()=>{
 const hint=q('inspirationNote').value+' '+q('inspiration').value
 const choice=[[/laser|beam/i,'laser'],[/spotlight|light|glow/i,'spotlight'],[/reveal|fade|scroll/i,'reveal'],[/editorial|rule|linework/i,'editorial']].find(([rx])=>rx.test(hint))
 if(!choice){q('referenceState').textContent='No matching preset. Keep this as a design reference or choose an available treatment.';return}
 q('treatment').value=choice[1];patchZone({treatment:choice[1]})
 q('referenceState').textContent='Previewing '+choice[1]+' based on keywords. The linked page was not imported.'
}

const presets={
 academic:{layout:'split',texture:'9',accent:'#006958',dark:false,navigation:'float',trackMode:'rail',audience:'stack',entrance:'zoom',buttonStyle:'shine',story:'journey',coverage:'full'},
 journal:{layout:'editorial',texture:'1',accent:'#993a25',dark:false,navigation:'line',trackMode:'grid',audience:'grid',entrance:'still',buttonStyle:'plain',story:'soft',coverage:'side'},
 summit:{layout:'poster',texture:'3',accent:'#b8f858',dark:true,navigation:'classic',trackMode:'accordion',audience:'feature',entrance:'expand',buttonStyle:'fill',story:'journey',coverage:'full'}
}
let customStyle
q('designs').onclick=e=>{
 const button=e.target.closest('[data-preset]')
 if(!button)return
 const preset=button.dataset.preset
 customStyle??=Object.fromEntries(['preset',...Object.keys(presets.academic)].map(k=>[k,draft[k]]))
 Object.assign(draft,presets[preset],{preset})
 loadControls();persist();render()
 q('undoStyle').hidden=false
 q('styleNote').textContent={academic:'Split cover · pinned tracks · stacked audience',journal:'Serif typography · programme columns · soft reveals',summit:'Full cover · expanding photographs · interactive panels'}[preset]
}
q('undoStyle').onclick=()=>{
 Object.assign(draft,customStyle);customStyle=null;loadControls();persist();render()
 q('undoStyle').hidden=true;q('styleNote').textContent='Your previous design is restored.'
}

const partChoices={tracks:['trackMode',['rail','Pinned gallery'],['accordion','Expanding images'],['grid','Grid']],'why-submit':['audience',['stack','Stack'],['feature','Showcase'],['grid','Grid']],people:['profiles',[true,'Profiles'],[false,'Simple cards']],pricing:['passesOn',[true,'Lanyards'],[false,'Simple cards']]}
function partOptions(){
 const id=q('part').value,[field,...choices]=partChoices[id]
 q('partOptions').replaceChildren(...choices.map(([value,label])=>{
  const b=document.createElement('button')
  b.textContent=label;b.setAttribute('aria-pressed',String(draft[field]===value))
  b.onclick=()=>{
   draft[field]=value
   if(field==='profiles'||field==='passesOn')q('examples').checked=true
   loadControls();persist();render();partOptions()
   const locate=()=>q('section-'+id)?.scrollIntoView({block:'center'})
   if(route==='index')locate()
   else{addEventListener('hashchange',locate,{once:true});location.hash='studio/index'}
  }
  return b
 }))
}
q('part').onchange=partOptions
for(const id of ['pickWhole','pickPart'])q(id).onclick=()=>{
 const part=id==='pickPart'
 q('parts').hidden=!part
 q('designs').querySelector('.design-list').hidden=part
 q('pickWhole').setAttribute('aria-pressed',String(!part))
 q('pickPart').setAttribute('aria-pressed',String(part))
 q('styleNote').textContent=part?'Change only this section. Empty rosters and passes use labeled samples.':'Use your own text and images in all three designs.'
 partOptions()
}
