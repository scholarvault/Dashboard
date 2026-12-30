# Run node scripts/stage-preview.mjs first. Synthetic camera and microphone only.
from playwright.sync_api import sync_playwright
from pathlib import Path
import tempfile,sys
url="http://127.0.0.1:"+ (sys.argv[1] if len(sys.argv)>1 else "5383")+"/record-talk"
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
 b=pw.chromium.launch(channel="chrome",args=["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"])
 p=b.new_page(viewport={"width":1280,"height":840})
 p.set_default_timeout(7500)
 errors=[]
 p.on("pageerror",lambda e:(errors.append(str(e)),print(str(e)[:140])))
 p.on("dialog",lambda d:d.accept())
 def click(text):p.get_by_text(text,exact=True).first.click()
 def download(text):
  with p.expect_download() as d:click(text)
  f=Path(tmp)/d.value.suggested_filename
  d.value.save_as(f)
  assert f.stat().st_size>500
  return f
 p.add_init_script("""window.showSaveFilePicker=async({suggestedName})=>{
   const folder=await navigator.storage.getDirectory()
   return folder.getFileHandle(suggestedName,{create:true})
 }""")
 p.goto(url)
 click("Enable camera and mic")
 p.wait_for_function("document.querySelector('video')?.videoWidth>0")
 import pymupdf as fitz
 with fitz.open() as doc:
  for color in [(1,0,0),(0,0,1)]:
   page=doc.new_page(width=800,height=450)
   page.draw_rect(page.rect,fill=color)
  doc.save(Path(tmp)/"slides.pdf")
 p.get_by_label("Presentation file").set_input_files(Path(tmp)/"slides.pdf")
 p.get_by_label("Next slide").wait_for(timeout=20000)
 p.set_viewport_size({"width":375,"height":812})
 assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
 p.set_viewport_size({"width":1280,"height":840})
 p.get_by_label("Start recording",exact=True).click()
 p.wait_for_timeout(1300)
 p.get_by_label("Next slide").click()
 p.wait_for_timeout(2300)
 p.get_by_label("Stop and preview",exact=True).click()
 p.wait_for_function("document.querySelector('video[controls]')?.videoWidth>0")
 print("Resolution live and saved",p.locator("video").evaluate_all("vs=>vs.map(x=>[x.videoWidth,x.videoHeight])"))
 p.locator("video[controls]").evaluate("v=>v.play()")
 p.wait_for_function("document.querySelector('video[controls]').currentTime>0")
 p.wait_for_function("document.querySelector('video[controls]').currentTime>0.25")
 def pixel():
  return p.locator('video[controls]').evaluate('''v=>{const c=document.createElement('canvas').getContext('2d');c.drawImage(v,0,0,100,55);return [...c.getImageData(32,25,1,1).data]}''')
 first=pixel()
 p.wait_for_function("document.querySelector('video[controls]').currentTime>2.2")
 last=pixel()
 print(first,last)
 assert first[0]>180 and last[2]>180
 assert p.locator('video[controls]').evaluate('v=>v.webkitAudioDecodedByteCount>0')
 print(download("Save video").suffix)
 click("Retake");click("Confirm discard")
 click("Close file")
 if not p.get_by_text("Studio settings",exact=True).is_visible():click("Studio")
 p.get_by_label("Save directly to a file",exact=False).check()
 p.get_by_label("Start recording",exact=True).click()
 p.wait_for_timeout(1800)
 p.get_by_label("Stop and preview",exact=True).click()
 p.wait_for_function("document.querySelector('video[controls]')?.videoWidth>0")
 print("File stream playback ready")
 p.goto(url+"?tool=slides#slides")
 p.get_by_label("Slide title").fill("Clinical AI")
 p.get_by_label("Slide text").fill("Study design")
 click("Duplicate")
 p.get_by_label("Slide title").fill("Evaluation")
 assert download("PDF").read_bytes().startswith(b"%PDF")
 click("Present")
 p.wait_for_function("window.shown>500")
 p.goto(url+"?tool=workshop#workshop");click("Open board for everyone")
 p.get_by_label("Idea",exact=True).fill("Independent validation")
 click("Post idea");click("Start voting");click("Vote · 0")
 click("Lock results")
 p.get_by_text("1 votes",exact=True).wait_for()
 click("End board");click("Confirm end");p.get_by_label("Close",exact=True).click()
 p.goto(url+"?tool=pdf#pdf")
 p.locator("canvas").last.wait_for()
 click("Add text");p.get_by_label("Text to place").fill("Revision 1")
 p.locator("canvas").last.click(position={"x":80,"y":180})
 p.get_by_label("Next page").click()
 p.locator("canvas").last.wait_for()
 click("Remove page")
 file=download("Download copy")
 assert file.read_bytes().startswith(b"%PDF")
 import pymupdf as fitz
 with fitz.open(file) as doc:
  assert len(doc)==1 and "Clinical validation" in doc[0].get_text() and doc[0].get_images()
 p.keyboard.press("Escape")
 p.set_viewport_size({"width":390,"height":844})
 for part in ["slides","workshop","pdf"]:
  p.goto(url+"?tool="+part+"#"+part)
  p.locator("dialog").wait_for()
  assert p.locator("dialog").evaluate("d=>d.scrollWidth<=d.clientWidth+1"),part
 assert not errors,errors
 print("PASS recording playback, file, retake, deck PDF and simulated share, workshop, saved PDF marks, phone widths")
 b.close()
