"""Browser regression for the real Sidebar and organizer nav definitions.

Run from the repository: python scripts/test-sidebar-layout.py
Requires Python Playwright with Chromium and WebKit installed.
Starts a local static Vite fixture; no app credentials, live API calls or writes.
"""
from contextlib import closing
from pathlib import Path
import os
import socket
import subprocess
import tempfile
import time
from urllib.request import urlopen
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
ROUTE = "/scripts/fixtures/sidebar-layout/sidebar-layout.html"
ROW = "[data-row-id]"
CHECK_HIT = """el => {
  const {left, top, width, height} = el.getBoundingClientRect();
  return document.elementFromPoint(left + width / 2, top + height / 2)
    ?.closest('[data-nav-row]') === el;
}"""

def free_port():
    with closing(socket.socket()) as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]

def assert_hit(locator):
    assert locator.evaluate(CHECK_HIT), f"Hit intercepted: {locator.inner_text()}"

def scroll_row(locator):
    # The engine's automatic scroll helper holds an element handle while React
    # updates the scroll-edge state. Resolve the locator on the current layout
    # and use the native nearest scroll surface, then verify actual hit testing.
    expect(locator).to_be_visible()
    locator.evaluate("el => el.scrollIntoView({block:'center',inline:'nearest'})")
    assert_hit(locator)

def check_mobile(browser, url, width, height, simulate_ios=False):
    context = browser.new_context(
        viewport={"width": width, "height": height}, has_touch=True,
        is_mobile=True, reduced_motion="reduce", device_scale_factor=2,
    )
    page = context.new_page()
    # Do not let this isolated UI fixture access any non-local network target.
    page.route("**/*", lambda route: route.continue_() if route.request.url.startswith(url.split(ROUTE)[0]) else route.abort())
    page.goto(url)
    scroller = page.locator('[data-sidebar-scroll="drawer"]')
    expect(scroller).to_have_count(1)
    if simulate_ios:
        # Inset clearance and compact viewport from the installed-mobile app.
        page.evaluate("document.documentElement.classList.add('sv-installed','sv-header-clearance')")
        page.evaluate("document.documentElement.style.setProperty('--sv-head-inset','36px')")
    opener = page.get_by_role("button", name="Open sidebar")
    opener.tap()
    dialog = page.get_by_role("dialog", name="Organizer navigation navigation")
    expect(dialog).to_have_attribute("aria-modal", "true")
    nav = dialog.get_by_role("navigation", name="Organizer navigation")
    account = dialog.get_by_role("button", name="Account: Test organizer")

    geometry = scroller.evaluate("""el=>({
      overflow:getComputedStyle(el).overflowY,
      scroll:el.scrollHeight,client:el.clientHeight,
      navScroll:el.querySelector('nav').scrollHeight,
      navClient:el.querySelector('nav').clientHeight,
      bottom:el.getBoundingClientRect().bottom,
      accountTop:el.nextElementSibling.getBoundingClientRect().top,
      mainBottom:el.querySelector('nav').getBoundingClientRect().bottom,
      footerTop:el.querySelector('[data-row-id="help"]').getBoundingClientRect().top
    })""")
    assert geometry["overflow"] == "auto" and geometry["scroll"] > geometry["client"], geometry
    assert geometry["navScroll"] <= geometry["navClient"] + 1, geometry
    assert geometry["footerTop"] >= geometry["mainBottom"] - 1, geometry
    assert abs(geometry["bottom"] - geometry["accountTop"]) <= 1, geometry

    before = account.bounding_box()["y"]
    # Verify all visible nav and footer actions within the one scroll surface.
    rows = scroller.locator(ROW).all()
    assert len(rows) >= 20, len(rows)
    for row in rows:
        scroll_row(row)
        assert row.bounding_box()["height"] >= 44, row.inner_text()
        assert_hit(row)
    assert abs(account.bounding_box()["y"] - before) <= 1

    # Arrow navigation exercises the same row bounds and crosses the footer boundary.
    registrations = dialog.locator('[data-row-id="registrations"]')
    certificates = dialog.locator('[data-row-id="credentials"]')
    registrations.focus()
    page.keyboard.press("ArrowDown")
    expect(certificates).to_be_focused()
    assert_hit(certificates)
    page.keyboard.press("End")
    settings = dialog.get_by_role("button", name="Settings", exact=True)
    expect(settings).to_be_focused()
    assert_hit(settings)
    page.keyboard.press("ArrowUp")
    expect(dialog.get_by_role("button", name="What's new")).to_be_focused()
    page.keyboard.press("ArrowUp")
    expect(dialog.get_by_role("button", name="Help and feedback")).to_be_focused()
    page.keyboard.press("ArrowUp")
    expect(dialog.get_by_role("button", name="Conference settings")).to_be_focused()
    assert_hit(dialog.get_by_role("button", name="Conference settings"))

    # Touch activation must select the certificate, never Help/Settings.
    scroll_row(certificates)
    assert_hit(certificates)
    certificates.tap()
    expect(page.locator("[data-current-page]")).to_have_text("credentials")
    expect(opener).to_be_focused()

    # From the reopened drawer, keyboard focus and Enter route to the correct row.
    opener.tap()
    registrations.focus()
    page.keyboard.press("ArrowDown")
    expect(certificates).to_be_focused()
    page.keyboard.press("Enter")
    expect(page.locator("[data-current-page]")).to_have_text("credentials")
    expect(opener).to_be_focused()

    # Collapsed group remains inert, and reopens after activation.
    opener.tap()
    group = nav.get_by_role("button", name="Conference", exact=True)
    group.tap()
    expect(group).to_have_attribute("aria-expanded", "false")
    expect(nav.locator('[data-row-id="credentials"]').locator("xpath=ancestor::div[@inert][1]")).to_have_count(1)
    group.tap()
    expect(group).to_have_attribute("aria-expanded", "true")
    scroll_row(certificates)
    assert_hit(certificates)
    context.close()
    print(f"PASS {browser.browser_type.name} {width}x{height}" + (" installed inset" if simulate_ios else ""))

def check_desktop(browser, url, width, height):
    context = browser.new_context(viewport={"width":width,"height":height}, reduced_motion="reduce")
    page = context.new_page()
    page.route("**/*", lambda route: route.continue_() if route.request.url.startswith(url.split(ROUTE)[0]) else route.abort())
    page.goto(url)
    wrapper = page.locator('[data-sidebar-scroll="desktop"]')
    expect(wrapper).to_have_count(1)
    nav = page.get_by_role("navigation", name="Organizer navigation")
    footer = page.get_by_role("button", name="Help and feedback")
    before = footer.bounding_box()["y"]
    certificates = nav.get_by_role("button", name="Certificates")
    scroll_row(certificates)
    assert_hit(certificates)
    assert abs(footer.bounding_box()["y"] - before) <= 1
    assert certificates.bounding_box()["height"] == 32
    certificates.click()
    expect(page.locator("[data-current-page]")).to_have_text("credentials")
    assert get_overflow(nav) == "auto" and get_overflow(wrapper) == "visible"
    context.close()
    print(f"PASS desktop {width}x{height}")

def get_overflow(locator):
    return locator.evaluate("el => getComputedStyle(el).overflowY")

def main():
    port = free_port()
    url = f"http://127.0.0.1:{port}{ROUTE}"
    with tempfile.TemporaryDirectory(prefix="sv-sidebar-test-") as cache:
        log = Path(cache) / "vite.log"
        env = {**os.environ, "SIDEBAR_TEST_CACHE": str(Path(cache) / "cache")}
        with log.open("w", encoding="utf-8") as out:
            server = subprocess.Popen(
                ["node", str(ROOT / "node_modules/vite/bin/vite.js"), "--config",
                 str(ROOT/"scripts/fixtures/sidebar-layout/sidebar-vite.config.mts"), "--host", "127.0.0.1",
                 "--port", str(port), "--strictPort"],
                cwd=ROOT, env=env, stdout=out, stderr=subprocess.STDOUT,
            )
            try:
                until = time.monotonic() + 45
                while time.monotonic() < until:
                    if server.poll() is not None:
                        raise RuntimeError(log.read_text(encoding="utf-8"))
                    try:
                        with urlopen(url, timeout=1) as resp:
                            if resp.status == 200: break
                    except OSError:
                        time.sleep(.25)
                else:
                    raise RuntimeError(log.read_text(encoding="utf-8"))
                with sync_playwright() as pw:
                    for engine in [pw.chromium, pw.webkit]:
                        with engine.launch(headless=True) as browser:
                            for width, height in [(320,480),(375,667),(390,844),(430,932),(390,500)]:
                                check_mobile(browser, url, width, height, (width,height)==(390,844))
                            check_desktop(browser, url, 1440, 900)
                            check_desktop(browser, url, 1280, 500)
            finally:
                server.terminate()
                server.wait(timeout=10)

if __name__ == "__main__":
    main()
