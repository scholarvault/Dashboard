"""Mounted regression for actual screening mutation, decision and duplicate UI.
Run: python -u scripts/test-screening-desk.py
Local fixture only: all non-local network blocked; every API call mocked.
"""
from contextlib import closing
from pathlib import Path
import json, os, socket, subprocess, tempfile, time
from urllib.parse import urlsplit
from urllib.request import urlopen
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parents[1]
FIXTURE="/scripts/fixtures/screening-desk/fixture.html"
API="/api/conferences/organizer/fixture-only/submissions"
EXTRA="/api/real/organizer/fixture-only/abstracts"
NOW="2026-12-28T09:00:00Z"
OUT=ROOT/"tests"/"screening-out"

def paper(id,status="pending"):
    return {"id":id,"submission_number":"TEST-"+id,"title":"Synthetic paper "+id,"authors":[{"name":"Fixture Author","email":"qa@example.test","institution":"Fixture lab","is_corresponding":True,"author_order":1}],"screening_status":status,"decision_status":"pending","submitted_at":NOW,"track":{"name":"Applied AI"},"versions":[],"events":[]}

def port():
    with closing(socket.socket()) as sock:
        sock.bind(("127.0.0.1",0));return sock.getsockname()[1]

def run(browser,url,width,height,dark):
    ctx=browser.new_context(viewport={"width":width,"height":height},reduced_motion="reduce")
    page=ctx.new_page()
    subs=[paper("ONE"),paper("TWO"),paper("HIST","passed"),paper("FAIL","failed")]
    hist={"template":"submission_screening","to":"qa@example.test","delivery":"delivered","at":NOW}
    failed={"template":"submission_accepted","to":"qa@example.test","delivery":"failed","at":NOW,"failureStage":"before-provider"}
    extras={"ONE":{"guest":True,"verified":False},"HIST":{"guest":True,"verified":True,"mail":failed,"screeningMail":{"passed":hist}},"FAIL":{"screeningMail":{"failed":{**failed,"template":"submission_screening"}}}}
    held=[];patches=[]
    origin=url.split(FIXTURE)[0]
    def route_handler(route):
        req=route.request
        if not req.url.startswith(origin+"/"):
            route.abort();return
        path=urlsplit(req.url).path
        if path==API and req.method=="PATCH":
            body=req.post_data_json
            patches.append(body);held.append(route);return
        if path==API:
            route.fulfill(json={"submissions":subs});return
        if path==EXTRA:
            route.fulfill(json={"submissions":extras});return
        if path.startswith("/api/"):
            raise AssertionError("Unexpected test API path: "+path)
        route.continue_()
    page.route("**/*",route_handler)
    page.goto(url)
    if dark: page.get_by_role("button",name="Toggle OLED").click()
    row=lambda id: page.locator("#sq-waiting article").filter(has_text="TEST-"+id)
    done=lambda id: page.locator("#sq-done li").filter(has_text="TEST-"+id)
    expect(row("ONE")).to_be_visible()
    expect(done("HIST")).to_contain_text("Delivered")
    expect(done("HIST")).not_to_contain_text("Bounced")
    expect(done("FAIL")).to_contain_text("Send failed")
    expect(done("FAIL")).to_contain_text("before a provider message")
    # Screen with an unverified guest only in synthetic fixture; no real mail.
    row("ONE").get_by_role("button",name="Pass",exact=True).click()
    with page.expect_request(lambda req: req.method=="PATCH" and urlsplit(req.url).path==API, timeout=2000):
        row("ONE").get_by_role("button",name="Pass to review and email").click()
    expect(row("ONE")).to_contain_text("Saving screening result")
    expect(row("ONE").get_by_role("button",name="Saving…")).to_be_disabled()
    expect(done("ONE")).to_have_count(0)
    # Concurrent DOM click and route-unmount/remount cannot duplicate a save.
    row("ONE").get_by_role("button",name="Saving…").evaluate("el=>{el.click();el.click();}")
    assert len(patches)==1,patches
    page.get_by_role("button",name="away",exact=True).click()
    expect(page.get_by_text("Away from screening")).to_be_visible()
    page.get_by_role("button",name="screen",exact=True).click()
    expect(row("ONE")).to_contain_text("Saving screening result")
    expect(row("ONE").get_by_role("button",name="Pass",exact=True)).to_be_disabled()
    page.get_by_role("button",name="Refresh fixture").click()
    expect(row("ONE")).to_be_visible()
    assert len(patches)==1,patches
    assert patches[0]=={"submission_id":"ONE","action":"screening","status":"passed","reason":""},patches
    subs[0]["screening_status"]="passed";extras["ONE"]["screeningMail"]={"passed":{**hist,"delivery":"queued"}}
    held.pop(0).fulfill(json={"success":True,"screening_status":"passed"})
    expect(row("ONE")).to_have_count(0)
    expect(done("ONE")).to_contain_text("Passed")
    page.get_by_role("button",name="Refresh fixture").click()
    expect(done("ONE")).to_have_count(1)
    # A server error leaves the paper, does not report sent/screened, permits retry.
    row("TWO").get_by_role("button",name="Pass",exact=True).click()
    with page.expect_request(lambda req: req.method=="PATCH" and urlsplit(req.url).path==API, timeout=2000):
        row("TWO").get_by_role("button",name="Pass to review and email").click()
    expect(row("TWO")).to_contain_text("Saving screening result")
    held.pop(0).fulfill(status=500,json={"error":"Fixture write failed"})
    expect(row("TWO").get_by_role("alert")).to_contain_text("Fixture write failed")
    expect(done("TWO")).to_have_count(0)
    expect(row("TWO").get_by_role("button",name="Pass to review and email")).to_be_enabled()
    assert len(patches)==2
    OUT.mkdir(parents=True,exist_ok=True)
    theme="oled" if dark else "light"
    page.screenshot(path=str(OUT/f"screening-{theme}-{width}.png"),full_page=True)
    # Retry and test explicit malformed success HTTP response remains unconfirmed.
    with page.expect_request(lambda req: req.method=="PATCH" and urlsplit(req.url).path==API, timeout=2000):
        row("TWO").get_by_role("button",name="Pass to review and email").click()
    held.pop(0).fulfill(json={"success":True,"screening_status":"pending"})
    expect(row("TWO").get_by_role("alert")).to_contain_text("did not confirm")
    expect(done("TWO")).to_have_count(0)
    assert len(patches)==3

    # Selected verdict uses a contrasting background and border + check mark,
    # not just a dark neutral indicator. Preserve keyboard semantics.
    page.get_by_role("button",name="decision",exact=True).click()
    group=page.get_by_role("radiogroup",name="Verdict")
    accept=group.get_by_role("radio",name="Accept",exact=True)
    revise=group.get_by_role("radio",name="Ask for revision")
    reject=group.get_by_role("radio",name="Reject")
    expect(revise).to_have_attribute("aria-checked","true")
    def selected(which):
        expect(which).to_have_attribute("aria-checked","true")
        expect(which.locator("[data-verdict-check]")).to_be_visible()
        style=which.evaluate("""el=>({border:getComputedStyle(el).borderTopColor,bg:getComputedStyle(el).backgroundColor,
          surface:getComputedStyle(el.closest('[role="radiogroup"]')).backgroundColor,height:el.getBoundingClientRect().height})""")
        assert style["border"]!="rgba(0, 0, 0, 0)" and style["bg"]!=style["surface"] and style["height"]>=44,style
        assert group.locator("[data-verdict-check]").count()==1
    selected(revise)
    revise.focus()
    page.keyboard.press("Home");expect(accept).to_be_focused();selected(accept)
    page.keyboard.press("ArrowRight");expect(revise).to_be_focused();selected(revise)
    page.keyboard.press("End");expect(reject).to_be_focused();selected(reject)
    page.screenshot(path=str(OUT/f"decision-{theme}-{width}.png"),full_page=True)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"),"Horizontal overflow"
    # Organizer confirmation permits an editorial link only. No PATCH or email triggered.
    page.get_by_role("button",name="duplicate",exact=True).click()
    page.get_by_role("button",name="Manage duplicates").click()
    page.locator("select").nth(0).select_option("canonical")
    page.locator("select").nth(1).select_option("duplicate")
    expect(page.get_by_role("button",name="Link duplicate")).to_be_disabled()
    page.get_by_role("checkbox",name="I have confirmed both authors, that this is the same research paper and these are the agreed presentation roles.").check()
    expect(page.get_by_role("button",name="Link duplicate")).to_be_enabled()
    expect(page.get_by_role("status").filter(has_text="Fixture co-author")).to_contain_text("verify email for private access")
    expect(page.get_by_role("status").filter(has_text="Fixture co-author")).to_contain_text("independently confirming")
    page.screenshot(path=str(OUT/f"duplicate-{theme}-{width}.png"),full_page=True)
    # Demo still has the local five-second undo; no live PATCH ever.
    page.get_by_role("button",name="demo",exact=True).click()
    sample=page.locator("#sq-waiting article").first
    expect(sample).to_be_visible()
    sample.get_by_role("button",name="Pass",exact=True).click()
    sample.get_by_role("button",name="Pass to review and email").click()
    expect(page.get_by_role("button",name="Undo",exact=True)).to_be_visible(timeout=3000)
    page.get_by_role("button",name="Undo",exact=True).click()
    expect(page.locator("#sq-waiting article").first).to_be_visible()
    assert len(patches)==3,patches
    ctx.close()
    print(f"PASS {width}x{height} {theme}: immediate save, navigation, duplicate click guard, refetch, rejection/retry, screening-only badges, keyboard selected states, organizer confirmation guard, demo undo")

def main():
    p=port();url=f"http://127.0.0.1:{p}{FIXTURE}"
    with tempfile.TemporaryDirectory(prefix="sv-screening-test-") as tmp:
        log=Path(tmp)/"vite.log"
        with log.open("w",encoding="utf-8") as out:
            server=subprocess.Popen(["node",str(ROOT/"node_modules/vite/bin/vite.js"),"--config",str(ROOT/"scripts/fixtures/screening-desk/vite.config.mts"),"--host","127.0.0.1","--port",str(p),"--strictPort"],cwd=ROOT,env={**os.environ,"SCREENING_TEST_CACHE":str(Path(tmp)/"cache")},stdout=out,stderr=subprocess.STDOUT)
            try:
                until=time.monotonic()+45
                while time.monotonic()<until:
                    if server.poll() is not None:raise RuntimeError(log.read_text(encoding="utf-8"))
                    try:
                        with urlopen(url,timeout=1) as resp:
                            if resp.status==200:break
                    except OSError:time.sleep(.25)
                else:raise RuntimeError(log.read_text(encoding="utf-8"))
                with sync_playwright() as pw:
                    with pw.chromium.launch(headless=True) as browser:
                        for w,h in [(390,844),(1440,900)]:
                            for dark in [False,True]:run(browser,url,w,h,dark)
            finally:
                server.terminate();server.wait(timeout=10)

if __name__=="__main__":main()
