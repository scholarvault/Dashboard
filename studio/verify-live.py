# Render the production bundle under a local origin, with every request intercepted.
from pathlib import Path
from playwright.sync_api import sync_playwright
out=Path(__file__).resolve().parents[2]
html=(out/'studio-fixture.html').read_text(encoding='utf8')
url='http://127.0.0.1:5381/events/icahcr-2027'
with sync_playwright() as pw:
 b=pw.chromium.launch(channel='chrome')
 p=b.new_page(reduced_motion='reduce')
 p.set_default_timeout(5500)
 errors=[];sent=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 def mock(r):
  req=r.request
  if req.url==url:return r.fulfill(content_type='text/html',body=html)
  if req.url.endswith('/trust-badge'):return r.fulfill(json=dict(state='assessed',conference=dict(slug='icahcr-2027'),score=74,label='Sample'))
  if req.method=='POST':
   assert req.url.startswith('http://127.0.0.1:5381/api/conferences/icahcr-2027/')
   sent.append(req.post_data_json)
   return r.fulfill(json={'received':True})
  r.abort()
 p.route('**/*',mock)
 p.goto(url)
 assert not errors,errors
 assert p.locator('#section-tracks h2').inner_text()=='Programmes'
 assert 'Sample Speaker' in p.locator('#section-people').inner_text()
 assert 'MYR' in p.locator('#section-pricing').inner_text()
 assert 'Sample notice' in p.locator('#notice').inner_text()
 assert '74/100' in p.locator('.badgeCard').first.inner_text()
 assert 'Local preview' not in p.locator('body').inner_text()
 for width in (1440,390):
  p.set_viewport_size({'width':width,'height':890})
  for page in p.locator('#pages option').evaluate_all('els=>els.map(x=>x.value)'):
   p.goto(url+'#'+page)
   p.wait_for_function('s=>route===s',arg=page)
   assert p.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),(width,page)
   assert not errors,errors
   if page in ['register','submit-paper']:
    part='register' if page=='register' else 'submit'
    assert p.locator('#subpage a[href="/c/icahcr-2027/'+part+'"]').count()==1
   if width==390 and page=='index':p.screenshot(path=out/'ICAHCR-live-test.png')
 for kind in ['contact','newsletter','speaker-form','committee-form','interest-form','brochure','media','awards']:
  page='index' if kind=='newsletter' else kind
  p.goto(url+'#'+page)
  f=p.locator('form[data-kind="'+kind+'"]')
  f.evaluate("""f=>{
   for(const x of f.elements){
    if(x.type==='checkbox')x.checked=true
    else if(x.name&&x.required)x.value=x.type==='email'?'test@example.invalid':'Sample research description for testing locally with synthetic fixtures.'
   }
   f.requestSubmit()
  }""")
  if kind=='brochure':p.wait_for_url('**/#brochure-doc' if url.endswith('/') else url+'#brochure-doc')
  else:f.locator('output').filter(has_text='Received').wait_for()
 assert len(sent)==8,sent
 p.goto(url+'#studio/index')
 assert not p.locator('aside').is_visible()
 assert not errors,errors
 b.close()
 print('PASS public runtime, two widths, 28 pages, hosted registration/submission links and eight intercepted posts')
