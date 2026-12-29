from pathlib import Path
from playwright.sync_api import sync_playwright
url='http://127.0.0.1:5381/'
out=Path(__file__).resolve().parents[2]
with sync_playwright() as p:
 b=p.chromium.launch(channel='chrome')
 a=b.new_page(viewport={'width':1440,'height':900},reduced_motion='no-preference')
 a.set_default_timeout(5000)
 errors=[]
 a.on('pageerror',lambda e:errors.append(str(e)))
 a.goto(url+'#studio/index',wait_until='domcontentloaded')
 a.locator('#examples').check()
 assert a.locator('.badges>div').count()==3
 assert a.locator('.portraits>div').count()==3
 a.locator('#examples').uncheck()
 assert a.locator('.badges').count()==0
 for key,value in dict(entrance='expand',trackMode='accordion',audience='feature',buttonStyle='fill',texture='6').items():
  a.locator('#'+key).select_option(value)
 a.locator('#photoFile').set_input_files(out/'ICAHCR-site-390.png')
 a.wait_for_selector('#heroPhoto')
 a.locator('#veil').evaluate("e=>e.closest('details').open=true")
 a.locator('#veil').select_option('dot')
 a.evaluate("scrollTo(0,0)")
 a.mouse.move(1080,480)
 a.wait_for_timeout(550)
 assert a.evaluate("pointer.power>0.4 && !!document.querySelector('.expanding')"),errors
 with a.expect_download() as download:a.locator('#export').click()
 a.locator('#laser').select_option('off')
 a.locator('#restore').set_input_files(download.value.path())
 a.wait_for_timeout(550)
 assert a.locator('#laser').input_value()=='both',errors
 a.evaluate(r"""()=>{q('speakers').value='Sample speaker|Clinical Research Institute|Medical imaging';q('fees').value='Sample student|INR|2500\nSample faculty|USD|99';saveLocal()}""")
 a.goto(url+'#index')
 for width in [1440,390]:
  a.set_viewport_size({'width':width,'height':900})
  for page,selector in [('index','.accordion'),('index','.showcase'),('index','.world'),('speakers','.portraits'),('register','.badges'),('submit-paper','.laser-floor')]:
   a.goto(url+'#'+page)
   el=a.locator(selector).first
   el.evaluate("e=>e.scrollIntoView({block:'center'})")
   a.wait_for_timeout(750)
   if selector in ['.accordion','.showcase']:
    el.locator('button').nth(1).focus()
    assert el.locator('button').nth(1).get_attribute('aria-expanded')=='true'
   if selector=='.badges':
    assert a.locator('.laser-floor').count()==1
    card=el.locator('div').first
    card.hover()
    a.mouse.down()
    r=card.bounding_box()
    a.mouse.move(r['x']+40,r['y']+95)
    assert 'rotate' in (card.get_attribute('style') or ''),errors
    a.mouse.up()
   a.wait_for_timeout(450)
   assert a.evaluate('document.documentElement.scrollWidth<=innerWidth'),(width,page)
   a.screenshot(path=out/f'ICAHCR-{selector[1:]}-{width}.png')
   print(width,page,selector,flush=True)
 assert not errors,errors
 b.close()
