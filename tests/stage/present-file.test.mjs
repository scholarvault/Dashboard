// Phone presents files (PDF, PowerPoint, Word, photos) to an attendee on a laptop.
// The phone is Chromium dressed as an iPhone, with getDisplayMedia removed as on iOS Safari.
// Headless and muted. Host leaves with "Leave" (closing the browser), never "End meeting for all".
import { chromium, EXE, ORIGIN, BASE, ARGS, SAMPLES, outDir, check, wait, done } from "./rig.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
const OUT = outDir("doc");
const S = SAMPLES;
const args = [...ARGS, "--autoplay-policy=no-user-gesture-required"];

// Sample PDF and photos, made here.
const maker = await chromium.launch({ executablePath: EXE, headless: true });
const mp = await maker.newPage();
await mp.setContent(`<style>body{font:20px Inter,sans-serif;margin:0}section{height:100vh;padding:60px;box-sizing:border-box;page-break-after:always}h1{font-size:44px}</style>` +
  [1, 2, 3].map((n) => `<section><h1>Sample PDF, page ${n} of 3</h1><p>Sample text for the phone presenting test.</p><div style="height:220px;width:${200 * n}px;background:#E0A145"></div></section>`).join(""));
await mp.pdf({ path: path.join(S, "sample.pdf"), width: "11in", height: "8.5in" });
for (const n of [1, 2]) {
  await mp.setViewportSize({ width: 1200, height: 800 });
  await mp.setContent(`<body style="margin:0;height:100vh;display:grid;place-items:center;background:${n === 1 ? "#6B4A22" : "#2F5D50"};color:#fff;font:600 80px Inter,sans-serif">Sample photo ${n}</body>`);
  await mp.screenshot({ path: path.join(S, `photo-${n}.png`) });
}
await maker.close();

// Phone: the host.
const phoneB = await chromium.launch({ executablePath: EXE, headless: true, args });
const phoneCtx = await phoneB.newContext({
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
});
await phoneCtx.grantPermissions(["camera", "microphone"], { origin: ORIGIN });
await phoneCtx.addInitScript(() => { delete MediaDevices.prototype.getDisplayMedia; });
const phone = await phoneCtx.newPage();
phone.on("pageerror", (e) => console.log("phone pageerror", e.message));
phone.on("console", (m) => m.type() === "error" && !/favicon|401|403/.test(m.text()) && console.log("phone console", m.text().slice(0, 200)));

// Laptop: the attendee.
const lapB = await chromium.launch({ executablePath: EXE, headless: true, args });
const lapCtx = await lapB.newContext({ viewport: { width: 1280, height: 800 } });
await lapCtx.grantPermissions(["camera", "microphone"], { origin: ORIGIN });
const lap = await lapCtx.newPage();

const shot = (p, name) => p.screenshot({ path: path.join(OUT, `${name}.png`) });
/** What the attendee's big presentation video shows: size, brightness, and a fingerprint. */
const frame = () => lap.evaluate(() => {
  const v = [...document.querySelectorAll("rtk-screenshare-view")]
    .filter((e) => e.getBoundingClientRect().width > 300)
    .map((e) => e.shadowRoot?.querySelector("video")).find((v) => v && v.videoWidth);
  if (!v) return null;
  const c = document.createElement("canvas"); c.width = 96; c.height = 54;
  const g = c.getContext("2d"); g.drawImage(v, 0, 0, 96, 54);
  const d = g.getImageData(0, 0, 96, 54).data;
  let sum = 0, white = 0, hash = 0;
  for (let i = 0; i < d.length; i += 4) { const l = (d[i] + d[i + 1] + d[i + 2]) / 3; sum += l; if (l > 225) white++; hash = (hash * 31 + (d[i] >> 4) + (d[i + 1] >> 4) * 16) >>> 0; }
  return { w: v.videoWidth, h: v.videoHeight, avg: Math.round(sum / (d.length / 4)), white, hash };
});
const waitFrame = async (pred, ms = 20000) => { const t = Date.now(); let f; while (Date.now() - t < ms) { f = await frame(); if (f && pred(f)) return f; await wait(500); } return f; };
const pages = () => phone.getByRole("group", { name: "Pages" }).textContent().catch(() => null);
const waitPages = async (re, ms = 30000) => { const t = Date.now(); let p; while (Date.now() - t < ms) { p = await pages(); if (p && re.test(p)) return p; await wait(300); } return p; };

const showing = (name, ms = 40000) => phone.locator(`[role=group][aria-label=Pages][data-doc="${name}"]`).waitFor({ timeout: ms }).then(() => true, () => false);
async function present(_kind, files) {
  await wait(900); // let a closing sheet finish
  const choose = phone.getByRole("button", { name: /^(Choose a file|Opening)/ });
  if (!(await choose.isVisible().catch(() => false))) {
    const another = phone.getByRole("button", { name: "Present another file" });
    if (await another.isVisible().catch(() => false)) await another.click();
    else {
      // Phones: Present lives in More (and in the dock once used).
      await phone.getByRole("button", { name: /^More/ }).click();
      await wait(500);
      await phone.getByRole("button", { name: "Present a file" }).last().click();
    }
  }
  const [fc] = await Promise.all([phone.waitForEvent("filechooser", { timeout: 10000 }), choose.click()]);
  await fc.setFiles(files);
}

// 1. Phone host goes on stage; the dock offers Present a file, not Share screen.
await phone.goto(BASE, { waitUntil: "domcontentloaded" });
await phone.getByRole("button", { name: "Go on stage" }).click({ timeout: 60000 });
await phone.locator("footer").waitFor({ timeout: 30000 });
await wait(1500);
check(!(await phone.locator("footer").getByRole("button", { name: "Present a file" }).count()), "phone dock at rest: Present is in More, not the dock");
check(!(await phone.locator("footer rtk-screen-share-toggle").isVisible().catch(() => false)), "phone dock has no Share screen");

// 2. Attendee joins on the laptop.
await lap.goto(BASE + "?as=guest-2", { waitUntil: "domcontentloaded" });
await lap.getByRole("button", { name: "Ask to join" }).click({ timeout: 60000 });
await wait(3000);
const inLive = async () => (await lap.locator("footer").count()) > 0;
if (!(await inLive())) {
  await phone.getByRole("button", { name: /Host controls/ }).click({ timeout: 10000 }).catch(() => {});
  await phone.getByRole("button", { name: "Let in" }).first().click({ timeout: 15000 }).catch(() => console.log("  (attendee came straight in)"));
  await phone.getByRole("button", { name: "Close host controls" }).click({ timeout: 3000 }).catch(() => {});
  await phone.keyboard.press("Escape").catch(() => {});
}
await lap.locator("footer").waitFor({ timeout: 30000 });
check(!(await lap.getByRole("button", { name: "Present a file" }).count()), "laptop attendee has no Present a file");

// 3. PDF.
await present("PDF", path.join(S, "sample.pdf"));
check(/1\s*\/\s*3/.test((await waitPages(/\/\s*3/)) ?? ""), "PDF: phone shows 1 / 3");
check((await phone.locator("footer").getByRole("button", { name: "Present a file" }).count()) === 1, "presenting: Present slides into the dock");
let f1 = await waitFrame((f) => f.white > 500 && f.w >= 1280, 25000);
console.log("   attendee frame", JSON.stringify(f1));
check(!!f1 && f1.w >= 1280 && f1.white > 500, "PDF: attendee sees the white page (not black)");
await shot(phone, "1-phone-pdf");
await shot(lap, "1-laptop-pdf");
await phone.getByRole("button", { name: "Next page" }).click();
check(/2\s*\/\s*3/.test((await waitPages(/^2/)) ?? ""), "PDF: Next page shows 2 / 3");
const f2 = await waitFrame((f) => f.hash !== f1.hash);
check(!!f2 && f2.hash !== f1.hash, "PDF: attendee's picture changed with the page");
// Swipe left on the stage: next page.
const box = await phone.locator("[data-present-frame]").first().boundingBox();
if (box) {
  const y = box.y + box.height / 2;
  await phone.mouse.move(box.x + box.width * 0.8, y); await phone.mouse.down();
  await phone.mouse.move(box.x + box.width * 0.2, y, { steps: 6 }); await phone.mouse.up();
}
check(/3\s*\/\s*3/.test((await waitPages(/^3/, 5000)) ?? ""), "PDF: swipe left turns to 3 / 3");
check(await phone.getByRole("button", { name: "Next page" }).isDisabled(), "PDF: Next is off on the last page");

// 4. PowerPoint, swapped in on the same share.
await present("PowerPoint", path.join(S, "sample-deck.pptx"));
check(await showing("sample-deck.pptx"), "PowerPoint: now showing the deck");
check(/1\s*\/\s*3/.test((await pages()) ?? ""), "PowerPoint: 1 / 3");
const fp = await waitFrame((f) => f.hash !== f2.hash && f.avg > 100);
console.log("   attendee frame", JSON.stringify(fp));
check(!!fp && fp.avg > 100, "PowerPoint: attendee sees the slide");
await wait(800);
await shot(phone, "2-phone-pptx");
await shot(lap, "2-laptop-pptx");

// 5. Word.
await present("Word", path.join(S, "sample-paper.docx"));
check(await showing("sample-paper.docx"), "Word: now showing the paper");
const wp = await pages();
console.log("   word pages:", wp);
check(/^1\s*\/\s*([3-9]|\d\d)/.test(wp ?? ""), "Word: at least 3 pages");
const fw = await waitFrame((f) => f.hash !== fp.hash && f.white > 300, 30000);
check(!!fw && fw.white > 300, "Word: attendee sees the page");
await wait(800);
await shot(phone, "3-phone-docx");
await shot(lap, "3-laptop-docx");

// 6. Photos (two).
await present("Photos", [path.join(S, "photo-1.png"), path.join(S, "photo-2.png")]);
check(await showing("2 photos"), "Photos: now showing 2 photos");
check(/1\s*\/\s*2/.test((await pages()) ?? ""), "Photos: 1 / 2");
await shot(lap, "4-laptop-photo");

// 7. An old .ppt: a clear message, and the photos stay on.
await present("PowerPoint", path.join(S, "old-deck.ppt"));
const msg = phone.getByText("older Office file");
check(await msg.isVisible({ timeout: 5000 }).catch(() => false), "old .ppt: says to save as .pptx or PDF");
await shot(phone, "5-phone-old-ppt");
// Two non-photo files at once: one at a time, please.
await present("PDF", [path.join(S, "sample.pdf"), path.join(S, "sample-deck.pptx")]);
check(await phone.getByText("one PDF, PowerPoint or Word file at a time").isVisible({ timeout: 5000 }).catch(() => false), "two documents at once: asks for one at a time");
check(/1\s*\/\s*2/.test((await pages()) ?? ""), "old .ppt: still presenting the photos");
await phone.keyboard.press("Escape");
await wait(500);

// 8. Stop.
await phone.getByRole("button", { name: "Stop presenting" }).click();
await wait(2500);
check(!(await phone.getByRole("group", { name: "Pages" }).count()), "Stop: page controls gone");
check((await frame()) === null, "Stop: attendee's presentation gone");

await phoneB.close();
await wait(1500);

// 9. The same host on a laptop: Share screen as before, no Present a file.
const deskB = await chromium.launch({ executablePath: EXE, headless: true, args });
const desk = await (await deskB.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
await desk.context().grantPermissions(["camera", "microphone"], { origin: ORIGIN });
await desk.goto(BASE, { waitUntil: "domcontentloaded" });
await desk.getByRole("button", { name: "Go on stage" }).click({ timeout: 60000 });
await desk.locator("footer rtk-screen-share-toggle").waitFor({ timeout: 30000 });
check(await desk.locator("footer rtk-screen-share-toggle").isVisible(), "laptop host: Share screen in the dock");
check(!(await desk.getByRole("button", { name: "Present a file" }).count()), "laptop host: no Present a file");
await deskB.close();
await lapB.close();
done();
