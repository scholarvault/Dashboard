from pathlib import Path
from playwright.sync_api import sync_playwright
import subprocess,json
root=Path(__file__).resolve().parents[1]
js=subprocess.check_output(['node','-e',"""console.log(require('node:module').stripTypeScriptTypes(require('fs').readFileSync('studio/versions.ts','utf8')))"""],cwd=root).decode('utf8').replace('export ','')
url='http://127.0.0.1:5381'
with sync_playwright() as p:
 b=p.chromium.launch(channel='chrome')
 a=b.new_page()
 a.set_default_timeout(6500)
 errors=[]
 a.on('pageerror',lambda e:errors.append(str(e)))
 html=a.request.get(url).text()
 a.route(url+'/parent',lambda r:r.fulfill(content_type='text/html',body='<iframe width="1100" height="760" sandbox="allow-scripts allow-forms allow-downloads allow-modals"></iframe>'))
 a.goto(url+'/parent')
 a.evaluate('()=>{'+js+"""
 window.db=deviceVersions
 window.addEventListener('message',async ev=>{
 if(ev.source===document.querySelector('iframe').contentWindow&&ev.origin==='null'&&ev.data.type==='studio:checkpoint')
 window.saved=await db('test1',{saved:Date.now(),design:ev.data.design})
 })
 }""")
 def mount(history,name):
  seed=dict(parentOrigin=url,embedded=True,slug='test-edition',name=name,deviceHistory=history,fees='Student|MYR|89')
  a.locator('iframe').evaluate('(el,h)=>el.srcdoc=h',html.replace('const config={};','const config='+json.dumps(seed)+';'))
  f=a.frame_locator('iframe')
  f.locator('h1').filter(has_text=name).wait_for()
  return f
 f=mount([],'Sample')
 f.locator('#versions summary').click()
 f.locator('#buttonStyle').select_option('lift')
 f.locator('#snapshot').click()
 a.wait_for_function('window.saved?.length===1')
 history=a.evaluate("""async()=>{
 for(let i=0;i<6;i++)await db('test1',{...saved[0],saved:i})
 return db('test1')
 }""")
 assert [r['saved'] for r in history]==[5,4,3,2,1]
 assert a.evaluate("db('test2')")==[]
 assert 'fees' not in history[0]['design']
 f=mount(history,'Revised title')
 assert f.locator('#buttonStyle').input_value()=='lift'
 assert 'MYR' in f.locator('#section-pricing').inner_text()
 assert not errors,errors
 print('PASS iframe save and reopen, fresh edition data, five versions, isolated key')
 b.close()
