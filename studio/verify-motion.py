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
 a.locator('#layout').select_option('center')
 a.locator('#texture').select_option('3')
 a.locator('#dark').check()
 a.locator('#accent').fill('#24dbfc')
 for mode in ['side','band','full']:
  a.locator('#coverage').select_option(mode)
  assert a.locator('article').get_attribute('data-cover')==mode
 a.locator('#photoFile').set_input_files(out/'ICAHCR-site-390.png')
 a.wait_for_selector('#heroPhoto')
 a.reload(wait_until='domcontentloaded')
 a.wait_for_selector('#heroPhoto')
 a.locator('#photoFile').evaluate('e=>e.parentElement.open=true')
 a.locator('#clearPhoto').click()
 a.goto(url+'#index')
 for width in [1440,390]:
  a.set_viewport_size({'width':width,'height':850})
  a.wait_for_timeout(950)
  assert a.evaluate("canvas.clientWidth===q('hero').clientWidth&&canvas.clientHeight===q('hero').clientHeight")
  assert a.evaluate('document.documentElement.scrollWidth<=innerWidth')
  a.screenshot(path=out/f'ICAHCR-waves-{width}.png')
  if width==390:
   a.locator('#menu .toggle').click()
   a.wait_for_selector('#chapters')
   a.keyboard.press('Escape')
   assert not a.locator('#chapters').is_visible()
  a.evaluate('scrollTo(0,380)')
  a.wait_for_timeout(250)
  assert a.evaluate("q('hero').style.rotate==='' && parseFloat(q('hero').style.getPropertyValue('--drift'))>0")
  a.evaluate("q('section-journey').scrollIntoView()")
  a.wait_for_timeout(700)
  a.screenshot(path=out/f'ICAHCR-journey-{width}.png')
  for i in [1,2,3]:
   a.locator('#advance').click()
   a.wait_for_selector(f'#section-journey[data-step="{i}"]',state='attached')
   a.wait_for_timeout(900)
  a.evaluate("scrollTo(0,0)")
 assert not errors,errors
 b.close()
 print('Motion, image, menu, chapter progression passed')
