from pathlib import Path
from playwright.sync_api import sync_playwright
url='http://127.0.0.1:5381/'
out=Path(__file__).resolve().parents[2]
with sync_playwright() as p:
 b=p.chromium.launch(channel='chrome')
 a=b.new_page(reduced_motion='reduce')
 a.set_default_timeout(5500)
 errs=[]
 a.on('pageerror',lambda e: (print(e),errs.append(str(e))))
 a.goto(url,wait_until='domcontentloaded')
 a.wait_for_selector('#section-tracks')
 pages=a.eval_on_selector_all('#pages option','els=>els.map(x=>x.value)')
 assert len(pages)==28
 for w in (1440,390):
  a.set_viewport_size({'width':w,'height':940})
  a.goto(url+'#index')
  a.wait_for_timeout(420)
  a.screenshot(path=out/f'ICAHCR-site-{w}.png')
  fails=a.evaluate("""()=>{let fails=[];for(let p of Object.keys(titles)){route=p;render();if(document.documentElement.scrollWidth>innerWidth||(!q('subpage').textContent&&p!='index'))fails.push(p)}return fails}""")
  assert not fails,(w,fails)
  print(w,"28 pages passed")
  a.goto(url+'#studio/index')
  a.wait_for_selector('#studioBar')
  a.screenshot(path=out/f'ICAHCR-editor-{w}.png')
  assert a.locator('#sections .block').count()==20
  assert a.locator('#tiles button').count()==17
 a.set_viewport_size({'width':1440,'height':940})
 a.locator('#edition summary').first.click()
 for k,v in [('speakers','Sample speaker | University | Imaging'),('committee','Example chair | Campus | Chair'),('starts','2027-07-10'),('announcement','Test banner'),('fees','Standard | INR | 100')]:
  a.locator('#'+k).fill(v)
 a.locator('#pages').select_option('speakers')
 a.wait_for_selector('#subpage:has-text("Sample speaker")')
 a.goto(url+'#index')
 a.wait_for_selector('#section-people:has-text("Example chair")')
 assert '10 July' in a.locator('#meta').inner_text()
 assert 'Test banner' in a.locator('#notice').inner_text()
 a.goto(url+'#studio/index')
 a.route('https://app.scholarvault.in/api/public/**',lambda r:r.fulfill(json=dict(slug='icahcr-2027',name='Organizer title',status='published',mode='Virtual',people=[dict(role='speaker',name='Hidden Person')],websitePeople=[dict(role='chair',name='Published Chair'),dict(role='speaker',name='Published Speaker')],fees=[dict(id='test-pass',name='Student',currency='INR',amount=100)],open=dict(registration=True,abstracts=True),tracks=[dict(id='test-track',name='Research')],starts='2027-07-31',announcement=dict(title='Organizer notice')),headers={'access-control-allow-origin':'*'}))
 a.route('https://app.scholarvault.in/api/conferences/icahcr-2027/trust-badge',lambda r:r.fulfill(json=dict(conference=dict(slug='icahcr-2027'),label='SCVS Assessed',score=73,state='assessed'),headers={'access-control-allow-origin':'*'}))
 a.locator('#pull').click()
 a.wait_for_selector('#section-people:has-text("Published Speaker")')
 assert 'Hidden Person' not in a.locator('#section-people').inner_text()
 assert 'Published Chair' in a.locator('#section-people').inner_text()
 assert '31 July' in a.locator('#meta').inner_text()
 assert '73/100' in a.locator('.badgeCard').first.inner_text()
 for kind in ['contact','newsletter','register','submit-paper','interest-form','speaker-form','committee-form','brochure','media','awards']:
  a.evaluate("kind=>{route=kind==='newsletter'?'index':kind;render()}",kind)
  f=a.locator('form').first
  assert f.get_attribute('data-kind')==kind
  f.evaluate("""f=>{
   for(const x of f.elements){
    if(x.type==='checkbox')x.checked=true
    else if(x.type==='select-one')x.selectedIndex=1
    else if(x.name&&x.required)x.value=({email:'test@example.invalid',institutional_email:'test@example.invalid',author_email:'test@example.invalid',keywords:'test,clinical,research',country:'India',phone:'+919999999999'})[x.name]||'Sample research description with enough words for a local verification of this route.'
   }
   f.requestSubmit()
  }""")
  f.locator('output').last.wait_for(state='visible')
  assert 'Nothing was sent' in f.inner_text(),kind
  assert f.evaluate("""async f=>{
   const kind=f.dataset.kind,wire=()=>prepare(f).request
   const a=await deliver(kind,wire(),previewReceiver),b=await deliver(kind,wire(),previewReceiver)
   if(a.reference!==b.reference)return false
   try{await deliver(kind,wire(),()=>new Response(null,{status:503}));return false}catch(e){return e.message.includes('did not confirm')}
  }""")
  print(kind,'passed')
 a.goto(url+'#contact')
 a.locator('input[name=name]').fill('Synthetic check')
 a.locator('input[name=email]').fill('qa@example.invalid')
 a.locator('textarea[name=message]').fill('Test question')
 a.locator('form button').click()
 a.wait_for_selector('form output:has-text("Nothing was sent")')
 assert 'example.invalid' not in a.evaluate('historyText()')
 assert len(a.evaluate('historyText()').strip().splitlines())==11
 assert a.evaluate("assessment({conference:{slug:'svacs-2027'},score:84,state:'assessed'})===null")
 a.goto(url)
 # Run the original shell as an opaque Organizer iframe.
 html=a.request.get(url).text().replace('const config={};','const config={"embedded":true,"speakers":"Preview speaker|Health|Research"};')
 a.goto('about:blank')
 a.set_content('<iframe width="1300" height="840" sandbox="allow-scripts allow-forms allow-downloads allow-modals"></iframe>')
 a.locator('iframe').evaluate('(el,html)=>el.srcdoc=html',html)
 frame=a.frame_locator('iframe')
 frame.locator('#pages').select_option('speakers')
 frame.locator('#subpage:has-text("Preview speaker")').wait_for()
 print('Organizer iframe passed')
 assert not errs,errs
 b.close()
 print('PASS')
