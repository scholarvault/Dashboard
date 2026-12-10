// Host shares a long tab; screenshot the Meet-style presenting layout; zoom, switch, full screen.
import { chromium, EXE, ORIGIN, BASE, HERE, outDir, check, done } from "./rig.mjs";
import { pathToFileURL } from "node:url";
import path from "node:path";
const OUT = outDir("present");
const browser = await chromium.launch({ executablePath: EXE, headless: true, args: ["--use-fake-device-for-media-stream", "--auto-select-tab-capture-source-by-title=Long page", "--mute-audio"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.grantPermissions(["camera", "microphone"], { origin: ORIGIN });
const long = await ctx.newPage();
await long.goto(pathToFileURL(path.join(HERE, "long.html")).href);
const page = await ctx.newPage();
page.on("pageerror", (e) => console.log("pageerror", e.message));
const cdp = await ctx.newCDPSession(page);
const { targetInfo } = await cdp.send("Target.getTargetInfo");
await cdp.send("Browser.setPermission", { permission: { name: "captured-surface-control" }, setting: "granted", origin: ORIGIN, browserContextId: targetInfo.browserContextId }).catch(() => {});
await page.goto(BASE, { waitUntil: "domcontentloaded" });
await page.getByRole("button", { name: "Go on stage" }).click({ timeout: 40000 });
await page.locator("footer rtk-screen-share-toggle").click({ timeout: 30000 });
await page.getByRole("button", { name: "Stop presenting" }).waitFor({ timeout: 20000 });
await page.waitForTimeout(3500);

const info = () => page.evaluate(() => {
  const v = [...document.querySelectorAll("rtk-screenshare-view.isSelf")].map((el) => ({ el, r: el.getBoundingClientRect() })).sort((a, b) => b.r.width - a.r.width)[0];
  const sr = v?.el.shadowRoot;
  const vid = sr?.querySelector("#video-container")?.getBoundingClientRect();
  const msg = sr?.querySelector("#self-message");
  return { host: v && [Math.round(v.r.width), Math.round(v.r.height)], preview: vid && [Math.round(vid.width), Math.round(vid.height)], msgShown: !!msg && getComputedStyle(msg).display !== "none" };
});
const i = await info();
console.log("  ", JSON.stringify(i));
check(!i.msgShown, "kit's 'Your screen is being shared' block and its buttons are hidden");
check(i.preview && i.host && i.preview[0] >= i.host[0] - 2 && i.preview[1] >= i.host[1] - 2, "your preview fills the stage");
for (const n of ["Stop presenting", "Share something else", "Zoom in", "Zoom out", "Reset zoom", "Full screen"]) check(await page.getByRole("button", { name: n, exact: true }).count() === 1, `button: ${n}`);
check(!(await page.getByText("Share Different Screen").isVisible().catch(() => false)) && !(await page.getByText("Minimize Preview").isVisible().catch(() => false)), "big kit buttons not visible");
await page.screenshot({ path: path.join(OUT, "1-presenting.png") });

await page.getByRole("button", { name: "Zoom in", exact: true }).click();
await page.waitForTimeout(800);
const lvl = await page.getByRole("button", { name: "Reset zoom" }).textContent();
check(lvl === "110%", `zoom in works (${lvl})`);
await page.getByRole("button", { name: "Reset zoom" }).click();
await page.waitForTimeout(500);

await page.getByRole("button", { name: "Full screen", exact: true }).click();
await page.waitForTimeout(1000);
const fs = await page.evaluate(() => document.fullscreenElement?.hasAttribute("data-present-frame") ?? false);
check(fs, "full screen puts your presentation full screen");
await page.screenshot({ path: path.join(OUT, "2-fullscreen.png") });
await page.getByRole("button", { name: "Exit full screen" }).click().catch(() => {});
await page.waitForTimeout(800);

// Share something else: the picker auto-picks the same tab again; sharing must continue.
await page.getByRole("button", { name: "Share something else" }).click();
await page.waitForTimeout(4000);
check(await page.evaluate(() => !!document.querySelector("rtk-screenshare-view.isSelf")) && await page.getByRole("button", { name: "Stop presenting" }).count() === 1, "after 'Share something else' you're still presenting");

await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(1500);
await page.screenshot({ path: path.join(OUT, "3-phone.png") });
const i2 = await info();
console.log("   phone", JSON.stringify(i2));
check(!i2.msgShown, "phone: kit block hidden");

await page.setViewportSize({ width: 1440, height: 900 });
await page.getByRole("button", { name: "Stop presenting" }).click();
await page.waitForTimeout(1500);
// Leave as host (never end for all).
await browser.close();
done();
