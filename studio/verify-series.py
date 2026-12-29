from pathlib import Path
from playwright.sync_api import sync_playwright
out=Path(__file__).resolve().parents[2]
url='http://127.0.0.1:5381/'
with sync_playwright() as p:
 b=p.chromium.launch(channel='chrome')
 a=b.new_page(viewport={'width':1420,'height':900},reduced_motion='reduce')
 a.set_default_timeout(4500)
 errors=[]
 a.on('pageerror',lambda e:errors.append(str(e)))
 a.goto(url+'#studio/index',wait_until='domcontentloaded')
 a.locator('#composer summary').click()
 a.locator('#zone').select_option('tracks')
 a.locator('#earlier').click()
 a.locator('#zoneTitle').fill('Example subjects')
 a.locator('#zoneCopy').fill('A sample introduction')
 a.locator('#zoneFile').set_input_files(out/'ICAHCR-site-390.png')
 a.wait_for_selector('#section-tracks img.editorial-photo',state='attached')
 assert a.locator('#sections .block').nth(1).get_attribute('id')=='section-tracks'
 a.locator('#versions summary').click()
 a.locator('#snapshot').click()
 a.locator('#visibleZone').uncheck()
 assert not a.locator('#section-tracks').count()
 a.locator('#revert').click()
 assert 'Example subjects' in a.locator('#section-tracks').inner_text()
 with a.expect_download() as download:a.locator('#export').click()
 a.locator('#resetZone').click()
 a.locator('#restore').set_input_files(download.value.path())
 a.wait_for_selector('#section-tracks img.editorial-photo',state='attached')
 a.locator('#newSlug').fill('urban-research-2028')
 a.locator('#fork').click()
 a.wait_for_url(url+'?edition=urban-research-2028#studio/index',wait_until='domcontentloaded')
 a.locator('#name').fill('Urban Research Summit')
 assert a.evaluate('slug')=='urban-research-2028'
 assert a.evaluate("!draft.fees&&!draft.speakers&&!draft.starts&&!badge&&!draft.photo")
 assert a.locator('#sections .block').nth(1).get_attribute('id')=='section-tracks'
 for page in a.locator('#pages option').evaluate_all('els=>els.map(x=>x.value)'):
  a.locator('#pages').select_option(page)
  a.wait_for_timeout(140)
  content=a.locator('article').inner_text().lower()
  for phrase in ['icahcr','hospital','clinical','healthcare','2026','example subjects','virtual stage']:
   assert phrase not in content,(page,phrase)
 a.goto(url+'#studio/index')
 assert 'Example subjects' in a.locator('#section-tracks').inner_text()
 assert not errors,errors
 print('PASS sections, images, checkpoint, export, restoration, edition isolation and 28 routes')
 b.close()
