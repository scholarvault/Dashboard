import json, os
from pathlib import Path
from playwright.sync_api import sync_playwright
out=Path(__file__).resolve().parents[2]
with sync_playwright() as pw:
 b=pw.chromium.launch(channel='chrome')
 a=b.new_page(viewport={'width':1440,'height':900},reduced_motion='reduce')
 a.set_default_timeout(5500)
 errors=[]
 a.on('pageerror',lambda e:(errors.append(str(e)),print(str(e)[:180],flush=True)))
 a.goto(f"http://127.0.0.1:{os.getenv('STUDIO_PORT', '5381')}/#studio/index",wait_until='domcontentloaded')
 assert not errors,errors
 a.locator('#importBrief summary').click()
 for field,ext in [('sampleMd','md'),('sampleJson','json')]:
  with a.expect_download() as action:a.locator('#'+field).click()
  action.value.save_as(out/('ScholarVault-Conference-Brief.'+ext))
 d=json.loads((out/'ScholarVault-Conference-Brief.json').read_text('utf8'))
 assert 'submit-paper' in d['pages'] and 'refund' in d['questions']
 d['hero'].update(headline='Future of cities',theme='Public space and urban life',quote='From streets to cities')
 d['conference'].update(name='Urban Research',short='UR 2028',mode='Hybrid')
 d['dates'].update(starts='2028-04-10',ends='2028-04-11',submissionCloses='2028-02-01')
 d['fees']=[dict(name='Student',currency='MYR',amount=90),dict(name='Faculty',currency='INR',amount=3500)]
 d['tracks']=['Urban transport','Urban transport']
 d['sections']['tracks'].update(reference='https://example.org/design',notes='Soft reveal on scroll',title='Explore topics')
 d['pages']['speakers'].update(title='Our guests',body='The opening panel',closing='Questions welcome')
 d['pages']['refund']['body']='Cancellation policy\n\nSample text only.'
 a.locator('#importFile').set_input_files({'name':'urban.json','mimeType':'application/json','buffer':json.dumps(d).encode()})
 a.wait_for_selector('#acceptCopy')
 assert 'Future of cities' not in a.locator('h1').text_content()
 a.locator('#acceptCopy').click()
 assert 'Future of cities' in a.locator('h1').text_content(),a.locator('#contentNote').inner_text()
 assert 'MYR 90' in a.locator('#section-pricing').inner_text()
 assert a.locator('#tracks').input_value().count('Urban transport')==1
 a.locator('#composer summary').click()
 a.locator('#zone').select_option('tracks')
 assert 'Explore topics' in a.locator('#section-tracks').inner_text()
 a.locator('#matchEffect').click()
 assert a.locator('#section-tracks').get_attribute('data-treatment')=='reveal'
 a.locator('#pages').select_option('speakers')
 a.wait_for_selector('#subpage:has-text("Questions welcome")')
 assert 'The opening panel' in a.locator('#subpage').inner_text()
 a.locator('#pages').select_option('index')
 for style in ['academic','journal','summit']:
  a.locator('button[data-preset='+style+']').click()
  assert 'Future of cities' in a.locator('h1').text_content()
  a.goto(f"http://127.0.0.1:{os.getenv('STUDIO_PORT', '5381')}/#index")
  for width in [1440,390]:
   a.set_viewport_size({'width':width,'height':900})
   a.wait_for_timeout(350)
   assert a.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),(style,width)
  a.set_viewport_size({'width':1440,'height':900})
  a.goto(f"http://127.0.0.1:{os.getenv('STUDIO_PORT', '5381')}/#studio/index")
 a.locator('#pickPart').click()
 a.locator('#partOptions button').last.click()
 assert a.locator('#trackMode').input_value()=='grid'
 a.locator('#undoCopy').click()
 assert 'Future of cities' not in a.locator('h1').text_content()
 a.locator('#pasteCopy').fill('## dates.starts\n2028-02-31')
 a.locator('#reviewCopy').click()
 assert 'YYYY' in a.locator('#contentNote').inner_text()
 md=(out/'ScholarVault-Conference-Brief.md').read_text('utf8').replace('## hero.quote\n','## hero.quote\nEvidence matters\n')
 a.locator('#pasteCopy').fill(md)
 a.locator('#reviewCopy').click()
 assert a.locator('#acceptCopy').is_visible(),a.locator('#contentNote').inner_text()
 a.locator('#acceptCopy').click()
 assert 'Evidence matters' in a.locator('#heroQuoteText').inner_text()
 assert not errors,errors
 b.close()
 print('PASS templates, import review, dates, price, track, reference, pages, all presets, section overrides and undo')
