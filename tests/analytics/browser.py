from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import json
base="http://127.0.0.1:5178"
folder=Path("/tmp/sv-purchase-candidate/tests/analytics/evidence")
folder.mkdir(exist_ok=True)
me={"userId":"fixture-user","name":"Fixture researcher","email":"fixture@example.test","plan":"free","onboarded":True,"hasProfile":True,"since":None,"checks":0,"founding":False,"currency":"INR","workspaces":{"researcher":True,"reviewer":True,"organizer":True},"admin":True}
rec={"submissions":[],"credentials":[],"registrations":0,"vault":{"count":0,"usedBytes":0,"limitBytes":1,"recent":[]}}
def route(r):
 u=r.request.url
 if not u.startswith(base+"/"):return r.abort()
 if "/api/" not in u:return r.continue_()
 path=u.split("/api/")[1].split("?")[0]
 if path=="me": payload=me
 elif path=="research":payload=rec
 elif path=="me/notifications":payload={"items":[],"unread":0}
 else:return r.fulfill(status=404,content_type="application/json",body='{"error":"Unrelated fixture endpoint"}')
 r.fulfill(status=200,content_type="application/json",body=json.dumps(payload))
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path="/tmp/chromium",args=["--no-sandbox","--no-zygote","--disable-dev-shm-usage"],headless=True)
 ctx=browser.new_context(viewport={"width":1440,"height":1000},reduced_motion="reduce")
 ctx.route("**/*",route)
 page=ctx.new_page();page.on("pageerror",lambda e:print("PAGE ERROR",str(e)[:200]))
 page.add_init_script('localStorage.setItem("sv:festive","off")')
 page.goto(base+"/research/settings#privacy",timeout=90000)
 page.get_by_role("button",name="Choose",exact=True).wait_for(timeout=90000)
 page.get_by_role("button",name="Choose",exact=True).click()
 page.get_by_text("Cookies on this page",exact=True).wait_for(timeout=30000)
 page.screenshot(path=str(folder/"consent-desktop.png"))
 page.get_by_role("button",name="Accept all",exact=True).click()
 page.wait_for_timeout(1500)
 assert page.evaluate('JSON.parse(localStorage.getItem("sv:cookies")).analytics') is True
 assert not page.evaluate('window.SVAnalytics.canMeasure()') # real localhost excluded
 page.get_by_role("button",name="Cookie choices",exact=True).wait_for(timeout=30000)
 page.screenshot(path=str(folder/"privacy-desktop.png"))
 page.get_by_role("button",name="Cookie choices",exact=True).click()
 expect(page.get_by_role("switch",name="Analytics")).to_have_attribute("aria-checked","true")
 page.get_by_role("button",name="Reject all",exact=True).click()
 page.wait_for_timeout(1500)
 assert page.evaluate('JSON.parse(localStorage.getItem("sv:cookies")).analytics') is False
 page.set_viewport_size({"width":390,"height":844})
 page.get_by_role("button",name="Cookie choices",exact=True).click()
 page.get_by_text("Cookies on this page",exact=True).wait_for(timeout=30000)
 page.screenshot(path=str(folder/"consent-mobile.png"))
 assert not page.evaluate('window.SVAnalytics.canMeasure()')
 print("PASS actual candidate frontend: choice UI on settings, remembered opt-in, reopen, decline, localhost blocked, desktop and mobile.")
 browser.close()
