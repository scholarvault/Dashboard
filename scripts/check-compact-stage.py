from playwright.sync_api import sync_playwright
import sys
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=r"C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe")
 for w,h in [(320,690),(390,844),(1440,900)]:
  p=b.new_page(viewport={"width":w,"height":h},has_touch=w<500)
  p.set_default_timeout(6000)
  p.goto("http://127.0.0.1:"+sys.argv[1]+"/?review")
  p.get_by_text("Present",exact=True).click()
  row=p.locator(".sv-slide-row")
  box=row.bounding_box()
  print(w,box)
  assert box['height']<60 and box['x']>=0 and box['x']+box['width']<=w
  more=p.get_by_label("More presentation options")
  more.click()
  p.get_by_label("Presentation camera layout").select_option("slides")
  p.get_by_label("Increase viewing zoom").click()
  p.get_by_text("125%",exact=True).wait_for()
  p.keyboard.press("Escape")
  assert not p.locator(".sv-slide-options").is_visible()
  p.mouse.click(90,170)
  p.wait_for_function("getComputedStyle(document.querySelector('.sv-presentation-toolbar')).opacity==='0'")
  p.mouse.click(100,300)
  p.get_by_label('Stop presenting').click()
  row.wait_for(state='hidden')
  p.close()
 b.close()
