from pathlib import Path
from playwright.sync_api import sync_playwright
url='http://127.0.0.1:5381/'
out=Path(__file__).resolve().parents[2]
with sync_playwright() as p:
 b=p.chromium.launch(channel='chrome')
 a=b.new_page(viewport={'width':1440,'height':900},reduced_motion='reduce')
 a.set_default_timeout(6000)
 errors=[]
 a.on('pageerror',lambda e:errors.append(str(e)))
 a.goto(url+'#studio/index',wait_until='domcontentloaded')
 a.locator('#accent').fill('#24dbfc')
 a.locator('#mobile').click()
 a.locator('#notice button').click()
 a.reload(wait_until='domcontentloaded')
 a.wait_for_selector('#notice button',state='attached')
 assert a.locator('#notice').is_hidden()
 a.locator('#edition summary').first.click()
 a.locator('#announcement').fill('New message')
 assert a.locator('#notice').is_visible()
 a.locator('#mobile').click()
 for mode in ['list','grid','drawer']:
  a.locator('#phoneMenu').select_option(mode)
  a.locator('#menu .toggle').click()
  a.wait_for_selector('#chapters')
  assert a.locator('article').get_attribute('data-phone')==mode
  if mode!='grid':
   assert a.locator('#menu .pills a:not(.active)').first.evaluate('''el=>getComputedStyle(el,"::after").content==='""' && getComputedStyle(el,"::after").borderRightStyle==="solid"''')
  a.keyboard.press('Escape')
  assert not a.locator('#chapters').is_visible()
 a.goto(url+'#index')
 a.set_viewport_size({'width':390,'height':844})
 a.locator('#menu .toggle').click()
 a.screenshot(path=out/'ICAHCR-menu.png')
 a.locator('#chapters a[href="#speakers"]').click()
 a.wait_for_selector('#subpage h2')
 a.goto(url+'#index')
 a.set_viewport_size({'width':1440,'height':850})
 a.locator('#theme').click()
 a.evaluate("q('section-tracks').scrollIntoView()")
 a.wait_for_timeout(400)
 assert a.locator('.track-photo').count()==4
 assert a.evaluate("Array.from(document.querySelectorAll('.track-photo')).every(i=>i.naturalWidth)")
 a.screenshot(path=out/'ICAHCR-tracks.png')
 assert a.locator('.mark').count()==0
 assert not errors,errors
 print('PASS three menus, banner refresh, accent and track images')
