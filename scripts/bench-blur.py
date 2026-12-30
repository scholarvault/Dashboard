import sys
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=r"C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe",args=["--use-fake-ui-for-media-stream","--use-fake-device-for-media-stream=fps=30"])
 p=b.new_page(viewport={"width":1360,"height":800})
 p.on("pageerror",lambda e:print(str(e)[:120]))
 p.goto("http://127.0.0.1:"+sys.argv[1]+"/?test-stage#hd")
 p.get_by_text("Enable local effect",exact=True).click()
 p.wait_for_function("!!window.cleanup",timeout=30000)
 print('Input width, output width, input FPS, output FPS, p95 gap ms, max gap ms. Workers:',len(p.workers))
 for cycle in range(2):
  print(p.evaluate("""async()=>{
   const v=document.querySelector('#output'),u=document.querySelector('#input'),now=()=>performance.now()
   const samples=[],start=now(),frames=e=>e.getVideoPlaybackQuality().totalVideoFrames,f=frames(v),raw=frames(u)
   let last=start
   const tick=()=>{const t=now();samples.push(t-last);last=t;if(t-start<5000)v.requestVideoFrameCallback(tick)}
   v.requestVideoFrameCallback(tick)
   await new Promise(r=>setTimeout(r,5100));samples.sort((a,b)=>a-b)
   return [u.videoWidth,v.videoWidth,Math.round((frames(u)-raw)*1000/(now()-start)),Math.round((frames(v)-f)*1000/(now()-start)),Math.round(samples[Math.floor(.95*samples.length)]||0),Math.round(samples.at(-1)||0)]
  }"""))
 p.evaluate("window.cleanup()")
 b.close()
