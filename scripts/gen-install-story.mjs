// The install story (16 Dec 2026): four slides, phone (narrow, 1080x1920) and computer (wide, 1920x1080), made from
// the running app with demo data on (its placeholder records are designed to show the product). Run the dev server,
// then: node scripts/gen-install-story.mjs  → public/install/<narrow|wide>-<1..4>.jpg
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
const pw = createRequire("C:/Users/Shyam/AppData/Local/npm-cache/_npx/1d7b063875338349/package.json")("playwright-core");
const BASE = "http://localhost:5000";
const SLIDES = [
  { path: "/research/home", kicker: "ScholarVault", title: "One academic ecosystem", line: "Research, review and run conferences: one account, one place." },
  { path: "/research/papers", kicker: "Researcher workspace", title: "Every paper, submission to certificate", line: "Decisions, revisions, letters and certificates, all in your record." },
  { path: "/research/ask?q=" + encodeURIComponent("Is https://www.wrfer.org a safe conference to submit to?"), wait: 30000, kicker: "AI that cites", title: "Checks, finds and drafts with you", line: "Is this conference real? Audit my references. Find papers. Every claim sourced." },
  { path: "/organize/overview", kicker: "Organizer", title: "Run a conference end to end", line: "Calls, reviews, letters, payments, the stage and certificates." },
];
const b = await pw.chromium.launch({ executablePath: "C:/Users/Shyam/AppData/Local/ms-playwright/chromium-1255/chrome-win64/chrome.exe" });
const init = () => { localStorage.setItem("sv:onboarding:v1", JSON.stringify({ welcome: "skipped", tour: "done" })); localStorage.setItem("sv:demo", "on"); localStorage.setItem("sv:theme", "light"); localStorage.setItem("sv:festive", "off"); localStorage.setItem("sv:install-nudge", JSON.stringify({ never: true })); };
async function shots(vp, mobile) {
  const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile });
  await ctx.addInitScript(init);
  const p = await ctx.newPage();
  const out = [];
  for (const s of SLIDES) {
    await p.goto(BASE + s.path, { waitUntil: "domcontentloaded", timeout: 180000 });
    await p.waitForTimeout(s.wait ?? 6500);
    // A clean shot: no demo switch, "sample data" footers, reminders or toasts.
    await p.addStyleTag({ content: ".sv-nudge,[data-sonner-toaster],[role=status]{display:none!important}" });
    await p.evaluate(() => {
      for (const el of document.querySelectorAll("body *")) {
        const t = (el.textContent ?? "").trim();
        if (el.children.length === 0 && /^(sample data|sample)$/i.test(t)) el.style.visibility = "hidden";
        if (/^Demo data/.test(t) && el.children.length < 6 && el.offsetHeight < 140) el.style.display = "none";
      }
    });
    await p.waitForTimeout(300);
    out.push("data:image/png;base64," + (await p.screenshot({ type: "png" })).toString("base64"));
  }
  await ctx.close();
  return out;
}
const phone = await shots({ width: 390, height: 844 }, true);
const desk = await shots({ width: 1440, height: 900 }, false);
const page = await b.newPage();
const css = `body{margin:0;font-family:Inter,ui-sans-serif,system-ui,sans-serif;background:#f7f5f0;color:#1b1a17}
.k{font-size:var(--k);font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:#9a5c0e}
.t{font-weight:650;letter-spacing:-.02em;line-height:1.08;margin:.25em 0 .3em}
.l{color:#5c5a55;line-height:1.4}
.glow{position:absolute;border-radius:50%;filter:blur(90px);background:#e0a145;opacity:.18}`;
for (const [i, s] of SLIDES.entries()) {
  // phone: headline on top, the screen in a rounded device frame below
  await page.setViewportSize({ width: 1080, height: 1920 });
  await page.setContent(`<style>${css}</style><div style="position:relative;width:1080px;height:1920px;overflow:hidden">
    <div class="glow" style="width:700px;height:700px;left:-200px;top:-260px"></div>
    <div style="position:relative;padding:110px 90px 0"><div class="k" style="--k:30px">${s.kicker}</div><div class="t" style="font-size:78px">${s.title}</div><div class="l" style="font-size:36px">${s.line}</div></div>
    <div style="position:absolute;left:50%;top:640px;transform:translateX(-50%);width:640px;height:1384px;border-radius:84px;background:#1b1a17;padding:18px;box-shadow:0 60px 120px -40px rgba(27,26,23,.45)">
      <img src="${phone[i]}" style="width:100%;height:100%;object-fit:cover;object-position:top;border-radius:68px;display:block"></div></div>`);
  await page.waitForTimeout(400);
  writeFileSync(`public/install/narrow-${i + 1}.jpg`, await page.screenshot({ type: "jpeg", quality: 82 }));
  // computer: headline on the left, the app in a browser window on the right
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.setContent(`<style>${css}</style><div style="position:relative;width:1920px;height:1080px;overflow:hidden">
    <div class="glow" style="width:800px;height:800px;left:-260px;bottom:-320px"></div>
    <div style="position:absolute;left:110px;top:50%;transform:translateY(-50%);width:520px"><div class="k" style="--k:22px">${s.kicker}</div><div class="t" style="font-size:64px">${s.title}</div><div class="l" style="font-size:26px">${s.line}</div></div>
    <div style="position:absolute;right:-40px;top:110px;width:1180px;height:860px;border-radius:22px;background:#fff;border:1px solid #e9e5dd;box-shadow:0 60px 120px -40px rgba(27,26,23,.4);overflow:hidden">
      <div style="height:44px;display:flex;align-items:center;gap:9px;padding:0 18px;border-bottom:1px solid #eee"><i style="width:12px;height:12px;border-radius:50%;background:#e7655b"></i><i style="width:12px;height:12px;border-radius:50%;background:#f1bf4f"></i><i style="width:12px;height:12px;border-radius:50%;background:#5fc35a"></i><span style="margin-left:18px;font-size:14px;color:#8a857b">app.scholarvault.in</span></div>
      <img src="${desk[i]}" style="width:100%;display:block"></div></div>`);
  await page.waitForTimeout(400);
  writeFileSync(`public/install/wide-${i + 1}.jpg`, await page.screenshot({ type: "jpeg", quality: 82 }));
  console.log("slide", i + 1);
}
await b.close();
