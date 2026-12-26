"""Actual browser, synthetic app/Google tag. All external requests intercepted; no GA data sent."""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[2]
assets={name:(root/'public'/name).read_text() for name in ['sv-analytics.js','sv-measurement.html','sv-measurement.js']}
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get("SV_CHROMIUM", "/usr/bin/chromium"),headless=True,args=['--no-sandbox','--no-zygote','--disable-dev-shm-usage'])
    page=browser.new_page()
    seen=[]
    def route(r):
        url=r.request.url;seen.append(url)
        if url.startswith('https://app.scholarvault.in/'):
            name=url.split('/')[-1]
            if name in assets:
                r.fulfill(status=200,content_type='text/html' if name.endswith('.html') else 'text/javascript',body=assets[name])
            else:
                r.fulfill(status=200,content_type='text/html',body='<!doctype html><title>Private synthetic researcher page</title><body><form><textarea>PRIVATE-FIXTURE-RESUME</textarea></form><script src="/sv-analytics.js"></script></body>')
        elif url.startswith('https://www.googletagmanager.com/gtag/js?'):
            r.fulfill(status=200,content_type='text/javascript',body='window.GAProbe={location:location.href,referrer:document.referrer,forms:document.forms.length,text:document.body.innerText.trim()};')
        else:r.abort()
    page.route('**/*',route)
    page.goto('https://app.scholarvault.in/research/private?search=PRIVATE-QUERY@example.test')
    assert not any('googletagmanager' in url for url in seen)
    page.evaluate('''() => {localStorage.setItem('sv:cookies',JSON.stringify({analytics:true}));window.dispatchEvent(new Event('sv:analytics-consent'));}''')
    frame=page.frame(url='https://app.scholarvault.in/sv-measurement.html')
    if frame is None:
        page.wait_for_selector('iframe',state='attached');frame=page.frame(url='https://app.scholarvault.in/sv-measurement.html')
    assert frame is not None
    frame.wait_for_function('window.GAProbe !== undefined')
    # Tracking script runs in an empty frame, not in the private form document.
    probe=frame.evaluate('GAProbe');assert probe=={'location':'https://app.scholarvault.in/sv-measurement.html','referrer':'','forms':0,'text':''},probe
    assert page.evaluate('typeof window.gtag')=='undefined'
    page.evaluate('''()=>{history.pushState({},'', '/p/PRIVATE-DOI-TEST?email=private@example.test');SVAnalytics.page(location.pathname);SVAnalytics.send('research_tool_completed',{tool_type:'citation_audit',query:'PRIVATE-QUERY'});}''')
    events=frame.evaluate('JSON.stringify(dataLayer.map(a=>Array.from(a)))')
    assert 'research_tool_completed' in events and '/measurement/paper' in events,events
    assert not any(secret in events for secret in ['PRIVATE-DOI-TEST','private@example.test','PRIVATE-QUERY','PRIVATE-FIXTURE-RESUME']),events
    page.evaluate('''()=>{localStorage.setItem('sv:cookies',JSON.stringify({analytics:false}));window.dispatchEvent(new Event('sv:analytics-consent'));}''')
    assert page.locator('iframe').count()==0
    assert page.evaluate("SVAnalytics.send('research_tool_completed',{tool_type:'citation_audit'})") is False
    assert sum('googletagmanager' in url for url in seen)==1
    print('PASS: actual browser isolation, no tag before consent, no private parent URL/form/text, safe event, revoke removes frame. No external GA requests.')
    browser.close()
