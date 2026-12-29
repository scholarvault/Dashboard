from pathlib import Path
from playwright.sync_api import sync_playwright
url='http://127.0.0.1:5381/'
out=Path(__file__).resolve().parents[2]
with sync_playwright() as p:
 b=p.chromium.launch(channel='chrome')
 a=b.new_page(viewport={'width':1440,'height':900},reduced_motion='no-preference')
 a.set_default_timeout(6000)
 errors=[]
 a.on('pageerror',lambda e:errors.append(str(e)))
 a.goto(url+'#studio/index',wait_until='domcontentloaded')
 a.locator('#edition summary').first.click()
 a.locator('#submissionCloses').fill('2027-07-10')
 a.locator('#highlight').select_option('submissionCloses')
 assert 'Closes in' not in a.locator('#spotlight').inner_text()
 a.locator('#abstractTime').fill('17:30')
 assert '5:30' in a.locator('#spotlight').inner_text()
 a.locator('#starts').fill('2027-08-01')
 a.locator('#startTime').fill('09:30')
 a.locator('#endTime').fill('16:30')
 a.locator('#highlight').select_option('starts')
 print(a.locator('#spotlight').inner_text())
 a.locator('#highlight').select_option('submissionCloses')
 a.locator('#layout').select_option('center')
 a.locator('#texture').select_option('3')
 a.locator('#accent').fill('#24dbfc')
 a.locator('#dark').check()
 for w,h in [(1260,820),(390,844),(1440,900)]:
  a.set_viewport_size({'width':w,'height':h})
  if w==390:a.goto(url+'#index')
  a.evaluate("scrollTo(0,0)")
  a.wait_for_timeout(850)
  if w==390:a.screenshot(path=out/'ICAHCR-highlight.png')
  print(w,a.evaluate('()=>[trackGallery.distance,trackGallery.tracks.offsetHeight,trackGallery.top]'))
  assert a.evaluate("trackGallery.distance>0")
  for at in [0,1/3,1,.25]:
   a.evaluate("t=>scrollBy(0,trackGallery.shell.getBoundingClientRect().top-trackGallery.top+t*trackGallery.distance)",at)
   a.evaluate("()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))")
   assert not errors,errors

   assert a.evaluate("t=>Math.abs(trackGallery.fraction-t)<.02 && Math.abs(trackGallery.tracks.getBoundingClientRect().top-trackGallery.top)<2",at)
   if at==1/3:a.screenshot(path=out/f'ICAHCR-pinned-{w}.png')
  a.locator('.skip').click()
  a.wait_for_timeout(1100)
  assert a.evaluate("q('section-why-submit').getBoundingClientRect().top<140")
  assert a.evaluate("document.documentElement.scrollWidth<=innerWidth")
 a.emulate_media(reduced_motion='reduce')
 a.wait_for_timeout(350)
 assert a.evaluate("!trackGallery.distance && !trackGallery.shell.classList.contains('pinned')")
 assert not errors,errors
 print('PASS')
 b.close()
