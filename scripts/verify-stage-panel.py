from pathlib import Path
import tempfile, subprocess
from playwright.sync_api import sync_playwright
with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    file=Path(tmp)/'panel.html'
    subprocess.run(['node','scripts/verify-stage-panel.mjs',str(file)],check=True)
    browser=pw.chromium.launch(channel='chrome')
    page=browser.new_page(viewport={'width':390,'height':844})
    page.set_default_timeout(4800)
    page.on('pageerror',lambda e:print(str(e)[:175]))
    page.goto(file.as_uri())
    page.get_by_text('Live video').wait_for()
    page.wait_for_function("document.querySelector('video').videoWidth>0")
    page.get_by_text('Float video').click()
    page.wait_for_function("window.requested && window.notice==='Floating window did not open'")
    page.evaluate("""() => {
      const v=document.querySelector('video')
      v.webkitSupportsPresentationMode=()=>true
      v.webkitSetPresentationMode=mode=>v.webkitPresentationMode=mode
    }""")
    page.get_by_text('Float video').click()
    page.wait_for_function("document.querySelector('video').webkitPresentationMode==='picture-in-picture'")
    page.get_by_text('Float video').click()
    page.wait_for_function("document.querySelector('video').webkitPresentationMode==='inline'")
    page.evaluate("peer.screenShareEnabled=true;peer.screenShareTracks={video:track}")
    page.get_by_text('Presentation').click()
    assert not page.locator('div[data-stage-interactive] video').is_visible()
    page.get_by_text('Presentation').click()
    page.wait_for_function("document.querySelector('video').videoWidth>0")
    page.evaluate("root.unmount()")
    assert page.evaluate("track.readyState==='live'&&!document.querySelector('video')")
    browser.close()
    print('PASS live camera, silent PiP refusal, presentation, collapse, resume, cleanup')
