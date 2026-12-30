from playwright.sync_api import sync_playwright
import sys
with sync_playwright() as pw:
 browser=pw.chromium.launch(channel='chrome',args=['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'])
 p=browser.new_page(viewport={'width':390,'height':844},user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1')
 p.set_default_timeout(8000)
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.goto('http://127.0.0.1:'+sys.argv[1]+'/?review#native')
 def click(t):p.get_by_text(t,exact=True).first.click()
 click('Camera')
 p.wait_for_function('document.querySelector("video[data-stage-pip-source]")?.videoWidth>0')
 click('Float')
 p.wait_for_function('!!document.pictureInPictureElement')
 p.evaluate('window.saved=document.pictureInPictureElement')
 for t in ['Gallery','Adaptive','Present','Speaker']:
  click(t)
  assert p.evaluate('saved===document.pictureInPictureElement && saved.muted && saved.srcObject.getAudioTracks().length===0')
 other=browser.new_page()
 other.bring_to_front()
 p.wait_for_timeout(1000)
 p.bring_to_front()
 assert p.evaluate('saved===document.pictureInPictureElement && saved.srcObject.active')
 click('Float')
 p.wait_for_function('!document.pictureInPictureElement')
 click('Camera')
 p.wait_for_function('!saved.srcObject')
 assert not errors,errors
 print('PASS native video PiP, layout changes, second tab, exit and camera cleanup')
 browser.close()
