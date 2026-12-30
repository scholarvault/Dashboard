# Simulated devices in Chrome. The iPhone user agent exercises our selector only.
from playwright.sync_api import sync_playwright
import sys
with sync_playwright() as pw:
 b=pw.chromium.launch(channel="chrome",args=["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"])
 p=b.new_page(viewport={"width":390,"height":844},user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1")
 p.set_default_timeout(12000)
 errors=[]
 p.on("pageerror",lambda e:(errors.append(str(e)),print(str(e)[:160])))
 def click(label):p.get_by_text(label,exact=True).first.click()
 def frames():
  p.evaluate("window.old=document.querySelector('#remote').getVideoPlaybackQuality().totalVideoFrames")
  p.wait_for_function("document.querySelector('#remote').getVideoPlaybackQuality().totalVideoFrames>window.old+2",timeout=4500)
 p.goto("http://127.0.0.1:"+sys.argv[1]+"/?test-stage")
 assert p.locator("[data-camera-card]").count()==6
 click("Enable local effect")
 p.wait_for_function("!!window.cleanup",timeout=30000)
 p.evaluate("""async()=>{
  const local=document.querySelector('#output').srcObject
  const a=new RTCPeerConnection({iceServers:[]}),b=new RTCPeerConnection({iceServers:[]})
  window.left=a;window.right=b
  const remote=document.createElement('video')
  remote.muted=true;remote.playsInline=true;remote.autoplay=true;remote.id='remote'
  remote.style.width='100px';document.body.append(remote)
  b.ontrack=e=>{remote.srcObject=new MediaStream([e.track]);remote.play()}
  a.addTrack(local.getVideoTracks()[0],local)
  const exchange=async(peer,other,desc)=>{
   await peer.setLocalDescription(desc)
   if(peer.iceGatheringState!=='complete')await new Promise(resolve=>peer.onicegatheringstatechange=()=>{
    if(peer.iceGatheringState==='complete')resolve()
   })
   await other.setRemoteDescription(peer.localDescription)
  }
  await exchange(a,b,await a.createOffer());await exchange(b,a,await b.createAnswer())
 }""")
 frames()
 for i in range(3):
  click("Workshop");click("Open board for everyone");frames()
  click("End board");frames();click("Confirm end");frames()
  p.get_by_label("Close",exact=True).click();frames()
 p.evaluate("window.left.close();window.right.close()")
 print("3 WebRTC workshop cycles with moving processed video")
 assert p.evaluate("window.cleanup()")=="live"
 click("Split")
 d=p.get_by_role("separator")
 d.focus();d.press("ArrowUp")
 assert d.get_attribute("aria-valuenow")=="70"
 p.set_viewport_size({"width":1360,"height":850})
 p.reload()
 p.locator("[data-camera-card]").first.wait_for()
 assert p.locator("[data-camera-card]").count()==20
 assert not errors
 print("PASS local portrait, track cleanup, divider and 6/20 cameras")
 b.close()
