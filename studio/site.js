// ICAHCR edition preview. All write actions stay local.

const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const titles={'index':'Home',about:'About', 'call-for-papers':'Call for Papers','submit-paper':'Submit abstract',speakers:'Speakers','speaker-form':'Propose a talk','speaker-posters':'Speaker posters',committee:'Committee','committee-form':'Join the committee',agenda:'Agenda',register:'Register',awards:'Awards',blog:'Blog',contact:'Contact',announcement:'Announcements',badge:'Conference badge',brochure:'Brochure','brochure-doc':'Print brochure','call-for-papers-doc':'Print call for papers',downloads:'Downloads','interest-form':'Express interest',media:'Media kit',poster:'Conference poster',privacy:'Privacy',refund:'Refund policy',shipping:'Delivery',terms:'Terms','404':'Page not found'}
const defaults={name:'AI in Healthcare & Clinical Research',tagline:'Responsible AI: From Research Evidence to Clinical Impact',layout:'split',texture:'9',accent:'#006958',density:38,dark:false,speed:0.65,
 tracks:['Clinical AI validation, diagnostics and medical imaging','Generative AI in clinical workflows and drug research','Privacy, ethics, reproducibility and patient safety','Digital health, public health and equitable healthcare'].join('\n'),
 starts:'',submissionOpens:'',registrationOpens:'',submissionCloses:'',registrationCloses:'',speakers:'',committee:'',fees:'',announcement:'',programme:'',mode:'Virtual'}
const read=()=>{try{return JSON.parse(localStorage.getItem(key)||'{}')}catch{return {}}}
let draft={...defaults,...config,...read()},feed=null,source='Local draft',route='index',editing=false
const fields={mode:'Format',starts:'Conference date',submissionOpens:'Abstracts open',registrationOpens:'Registration opens',submissionCloses:'Abstract deadline',registrationCloses:'Registration deadline',announcement:'Announcement',tracks:'Tracks · one per line',speakers:'Speakers · name | institution | talk',committee:'Committee · name | institution | role',fees:'Passes · name | currency | amount',programme:'Agenda · time | session'}
q('edition').innerHTML='<b>ICAHCR 2027 · Edition</b><small id="sync"></small><details><summary>Organizer preview data</summary><small>Only on this browser. Enter public details only. Dates in the planning brief stay private until entered here.</small>'+Object.entries(fields).map(([k,label])=>'<label for="'+k+'">'+label+'</label>'+(/starts|Opens|Closes/.test(k)?'<input type="date" id="'+k+'">':'<textarea rows="2" id="'+k+'"></textarea>')).join('')+'<button id="pull">Refresh public feed</button><button id="reset">Restore edition defaults</button></details><details><summary>Organizer inbox · local checks</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere" id="checks" aria-live="polite"></pre></details><label for="pages">Preview page</label><select id="pages">'+Object.entries(titles).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')+'</select>'
const controls=Object.keys(defaults)
function loadControls(){for(const k of controls){if(k==='dark')q(k).checked=!!draft[k];else q(k).value=draft[k]??''}}
function persist(){
 for(const k of controls)draft[k]=k==='dark'?q(k).checked:q(k).value
 try{localStorage.setItem(key,JSON.stringify(draft))}catch{source='Window only · storage unavailable'}
}
const lines=v=>String(v||'').split('\n').map(x=>x.trim()).filter(Boolean)
const link=(k,label=titles[k],cls='outline')=>'<a class="'+cls+'" href="#'+k+'">'+esc(label)+'</a>'
const chips=(...ids)=>'<div class="row">'+ids.map(k=>link(k)).join('')+'</div>'
const para=v=>'<p>'+esc(v)+'</p>'
const cards=rows=>'<div class="cards">'+rows.map(([a,b,c,img])=>'<div>'+(img&&/^https:\/\//.test(img)?'<img alt="" loading="lazy" referrerpolicy="no-referrer" src="'+esc(img)+'">':'')+'<small>'+esc(a)+'</small><b>'+esc(b)+'</b>'+(c?para(c):'')+'</div>').join('')+'</div>'
const date=v=>{if(!v||!Number.isFinite(Date.parse(v)))return 'To be confirmed'
 const plain=/^\d{4}-\d\d-\d\d$/.test(v)
 return new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'long',year:'numeric',timeZone:plain?'UTC':'Asia/Kolkata',...plain?{}:{hour:'numeric',minute:'2-digit',timeZoneName:'short'}}).format(new Date(v))}
const localPeople=(v,role)=>lines(v).map(row=>{let [name,institution,topic]=row.split('|');return {name,institution,role,topic}})
function edition(){
 const e=feed||draft
 const people=feed?feed.websitePeople:[...localPeople(e.speakers,'speaker'),...localPeople(e.committee,'committee')]
 const group=roles=>people.filter(p=>p.name&&roles.includes(p.role)).filter((p,i,all)=>all.findIndex(x=>x.name.trim().toLowerCase()===p.name.trim().toLowerCase()&&(x.institution||'')===(p.institution||''))===i)
 return {...e,tracks:feed?feed.tracks.map(t=>t.name):lines(draft.tracks),announcement:feed?[feed.announcement?.title,feed.announcement?.body].filter(Boolean).join(' · '):e.announcement,
 speakers:group(['keynote_speaker','invited_speaker','speaker','plenary_speaker','panelist','session_chair','moderator']),
 committee:group(['committee','committee_member','chair','general_chair','programme_chair','program_chair','advisory_member','track_chair','reviewer_committee']),
 fees:feed?feed.fees.filter(f=>!(Date.parse(f.opens_at)>Date.now()||Date.parse(f.closes_at)<Date.now())):lines(e.fees).map(row=>{let [name,currency,amount]=row.split('|');return {name,currency,amount}})}
}
const brand='<a href="#index" class="brand">'+q('logo').innerHTML+'<div>ICAHCR 2027<em>ScholarVault · 2nd edition</em></div></a>'
const faq=[['Can I submit a validation study?','Yes. Describe the target population, test setting, comparator, outcome measures and limits of the evidence.'],['Do I need to include patient records?','No. Exclude identifiable clinical details, patient images and private datasets from abstracts and supporting files.'],['Is my submission a registration?','No. A submission enters review. Registration is a separate step after the terms and fees are published.'],['Will my paper be indexed?','Indexing is never guaranteed. Publication conditions and review decisions will be communicated separately.'],['How do I join?','For a virtual event, use the verified registration email to sign in and check My Conferences for Virtual Stage access.']]
const form=intake
function render(){
 const e=edition(),heading=feed?.name||draft.name,day=date(e.starts)
 const block=(id,tag,title,body)=>'<div class="block" id="section-'+id+'"><small>'+esc(tag)+'</small><h2>'+esc(title)+'</h2>'+body+'</div>'
 const people=(kind,role)=>e[kind].length?cards(e[kind].map(p=>[p.designation||p.role.replaceAll('_',' '),p.name,[p.institution,p.topic].filter(Boolean).join(' · '),p.photo])):para('Confirmed '+role+' will appear here once announced.')
 const passes=e.fees.length?cards(e.fees.map(f=>[f.currency,f.name,[f.currency,f.amount].join(' ')])):para('Registration fees, eligibility and grant terms are pending. No payment is being collected.')
 const programme=(e.programme||draft.programme)?cards(lines(e.programme||draft.programme).map(v=>v.split('|'))):cards([['Proposed · Panel','A clinical case review','Clinicians discuss what evidence would change a decision.'],['Proposed · Research','Peer-reviewed presentations','Authors present methods, results and limitations.'],['Proposed · Discussion','From model to practice','Who monitors performance after deployment?']])
 const trackCards=cards(e.tracks.map((t,i)=>['Track '+String(i+1).padStart(2,'0'),t]))
 const history='<a class="outline" href="https://aihealth.scholarvault.in/" target="_blank" rel="noopener">Explore ICAHCR 2026 ↗</a>'
 const actions=chips('submit-paper','register','interest-form')
 const B={
 'open-data':['Open scholarly data','Make research easier to verify',para('Include ORCID identifiers where possible. Cite source publications by DOI and use persistent links for public code and protocols.')],
 'about-theme':['About ICAHCR',draft.tagline,para('What changes when an AI model leaves a benchmark and enters a clinic? The second edition brings clinicians, researchers and engineers together to examine evidence across patient populations, settings and workflows.')+chips('about','call-for-papers')],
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
 'contact-location':['Secretariat','Contact and access',para('ICAHCR 2027 · '+e.mode+' · '+day)+chips('contact','agenda','announcement')],
 newsletter:['Updates','Follow the call for papers',form('newsletter')]
 }
 const show=(...ids)=>ids.map(id=>block(id,...B[id])).join('')
 q('subpage').replaceChildren();q('sections').innerHTML=show(...Object.keys(B))
 q('section-about-theme').innerHTML='<div>'+q('section-about-theme').innerHTML+'</div>'+q('brain').innerHTML
 q('label').textContent='2nd International Conference  /  ICAHCR 2027'
 q('meta').textContent=[day,e.mode,e.tracks.length+' tracks'].join('   ·   ')
 q('schedule').innerHTML='<small>Programme</small><b>ICAHCR 2027</b><span>'+esc(day)+'</span>'+link('agenda','View agenda')
 q('day').innerHTML='<small>Conference day</small><b>'+esc(e.starts?day.split(' ').slice(0,2).join(' '):'TBC')+'</b><span>'+esc(e.mode)+'</span>'
 q('notice').innerHTML='<b>Local preview</b> · '+esc(e.announcement||'ICAHCR 2027 · '+day)+link('submit-paper','Submit abstract →','')
 q('sync').textContent=source+' · '+e.speakers.length+' speakers · '+e.committee.length+' committee · SCVS '+(badge?badge.score+'/100':'pending')+' · Preview only. Local edits never update Organizer.'
 q('menu').innerHTML=brand+'<div class="pills">'+['index','about','call-for-papers','speakers','agenda','committee','register','awards','blog','contact'].map(k=>link(k,titles[k],k===route?'active':'')).join('')+'</div><div class="row"><button aria-label="Toggle dark mode" id="theme">◐</button>'+link('register','Register ↗','button')+'<button class="toggle" aria-expanded="false">Menu</button></div>'
 q('menu').className=''
 q('menu').querySelector('.toggle').onclick=event=>event.target.setAttribute('aria-expanded',q('menu').classList.toggle('open'))
 q('theme').onclick=()=>{q('dark').checked=!q('dark').checked;update()}
 const groups=[['Conference','index','about','agenda','speakers','committee','awards'],['Participate','submit-paper','register','interest-form','speaker-form','committee-form'],['Resources','downloads','brochure','call-for-papers','call-for-papers-doc','brochure-doc','poster'],['News','announcement','blog','media','speaker-posters','badge','contact'],['Policies','privacy','terms','refund','shipping']]
 q('links').innerHTML=brand+'<div class="map">'+groups.map(([a,...ids])=>'<div><small>'+a+'</small>'+ids.map(k=>link(k,titles[k],'')).join('')+'</div>').join('')+'</div>ScholarVault · Local review copy · No registrations or payments'
 const print='<button class="button" id="print">Print or save PDF</button>'
 const guidance=para('State your objective, study design, data source, evaluation method, results and limitations. Describe ethical oversight where applicable. Omit identifiable patient information and disclose relevant use of AI.')+trackCards
 const pages={
 about:()=>show('about-theme','why-submit','past-record','voices','institutions','partners','sdg-alignment'),
 'call-for-papers':()=>guidance+actions+show('dates','publication','faq'),
 'submit-paper':()=>para('Select a research track and prepare a de-identified abstract. This local preview cannot create a paper or issue a reference.')+form(route)+show('dates'),
 speakers:()=>people('speakers','speakers')+chips('speaker-form','speaker-posters'),
 committee:()=>people('committee','committee members')+chips('committee-form'),
 agenda:()=>para(day+' · '+e.mode)+programme+show('dates'),
 register:()=>passes+chips('refund','terms','shipping')+form(route),
 awards:()=>para('No awards have been announced. Before nominations open, the committee will need to confirm categories, evaluation criteria, reviewer eligibility and decision dates.')+chips('announcement','contact')+intake('awards'),
 blog:()=>cards([['Methods note','What counts as external validation?','A random split within a single dataset does not establish performance at a second hospital. Report how the external site differs in population and workflow.'],['Writing guide','Describe errors, not just accuracy','Explain what a false positive or a missed case means for the people affected. Include subgroup results where supported.']])+chips('call-for-papers'),
 contact:()=>form(route)+show('faq'),
 announcement:()=>para(e.announcement||'No public announcements yet.')+show('dates'),
 badge:()=>show('trust-charter'),
 brochure:()=>q('brain').innerHTML+para(draft.tagline)+chips('brochure-doc','downloads')+intake('brochure')+show('tracks','people','dates','pricing'),
 'brochure-doc':()=>print+para(heading+' · '+draft.tagline)+show('tracks','dates','people','pricing','publication'),
 'call-for-papers-doc':()=>print+para(heading)+guidance+show('dates','publication'),
 downloads:()=>chips('brochure-doc','call-for-papers-doc','poster','speaker-posters')+show('publication','faq'),
 media:()=>para('ICAHCR 2027 · '+heading+' · '+draft.tagline)+chips('poster','speaker-posters','brochure-doc')+show('partners')+intake('media'),
 poster:()=>'<div class="poster-sheet"><small>ICAHCR 2027 · Draft</small><h3>'+esc(heading)+'</h3>'+para(draft.tagline)+'<b>'+esc(day+' · '+e.mode)+'</b></div>'+print,
 'speaker-posters':()=>people('speakers','speakers')+(e.speakers.length?print:'')+chips('speakers'),
 privacy:()=>para('Local preview forms do not transmit or retain your answers. Design settings and sample organizer fields are saved in this browser. Do not enter patient data or confidential details. The live privacy notice must be approved before intake opens.'),
 refund:()=>para('There is no active checkout in this preview. Cancellation dates, refund eligibility, processing fees and timelines await organizer approval.')+chips('contact'),
 shipping:()=>para('This edition is planned as a virtual event. No physical shipping is offered. Digital attendance credentials will depend on confirmed eligibility and issuance.')+chips('contact'),
 terms:()=>para('Draft for review. Authors must have permission from all contributors, protect participant privacy and disclose conflicts. Final registration terms are pending.')+chips('refund','privacy'),
 '404':()=>para('This page could not be found.')+chips('index','contact')
 }
 q('home').hidden=route!=='index';q('subpage').hidden=route==='index'
 if(route!=='index'){
 q('sections').replaceChildren()
 q('subpage').innerHTML=link('index','← ICAHCR 2027','crumb')+'<small>ICAHCR 2027 · '+esc(e.mode)+'</small><h2>'+titles[route]+'</h2>'+(pages[route]?pages[route]():form(route))
 if(q('print'))q('print').onclick=()=>window.print()
 }
 contactFields();receipts()
 document.title=titles[route]+' · ICAHCR 2027 | Local preview'
 q('pages').value=route
 update()
 if(feed)document.querySelector('h1').textContent=heading
}
