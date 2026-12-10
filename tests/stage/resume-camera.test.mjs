// Coming back from the home screen: a phone ends the camera track while the browser is in the
// background. On return, a camera that is still switched on must start again; one switched off
// must stay off. Host only, headless, muted; closes the browser (Leave), never ends the meeting.
import { chromium, EXE, ORIGIN, BASE, ARGS, check, wait, done } from "./rig.mjs";

const b = await chromium.launch({ executablePath: EXE, headless: true, args: ARGS });
const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
await ctx.grantPermissions(["camera", "microphone"], { origin: ORIGIN });
// Keep every camera/mic track the page gets, so the test can end them as a phone would.
await ctx.addInitScript(() => {
  window.__tracks = [];
  const md = MediaDevices.prototype;
  const gum = md.getUserMedia;
  md.getUserMedia = async function (c) { const s = await gum.call(this, c); window.__tracks.push(...s.getTracks()); return s; };
});
const p = await ctx.newPage();
p.on("pageerror", (e) => console.log("pageerror", e.message));

const away = () => p.evaluate(async () => {
  const set = (v) => { Object.defineProperty(document, "visibilityState", { get: () => v, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); };
  set("hidden");
  // The phone takes the camera away: the track ends from the device side (stop() alone sends no event).
  for (const t of window.__tracks) if (t.kind === "video" && t.readyState === "live") { t.stop(); t.dispatchEvent(new Event("ended")); }
  await new Promise((r) => setTimeout(r, 300));
  set("visible");
});
const liveVideo = () => p.evaluate(() => window.__tracks.filter((t) => t.kind === "video" && t.readyState === "live").length);

await p.goto(BASE, { waitUntil: "domcontentloaded" });
await p.getByRole("button", { name: "Go on stage" }).click({ timeout: 60000 });
await p.locator("footer").waitFor({ timeout: 30000 });
await wait(2500);

// Camera on.
await p.locator("footer rtk-camera-toggle").click();
await wait(2500);
check((await liveVideo()) >= 1, "camera on: a live camera track");

await away();
check((await liveVideo()) === 0, "phone in background: camera track ended");
await wait(3000);
check((await liveVideo()) >= 1, "back from home screen: camera started again");

// Camera off, then away and back: stays off.
await p.locator("footer rtk-camera-toggle").click();
await wait(2000);
const before = await p.evaluate(() => window.__tracks.length);
await away();
await wait(3000);
check((await p.evaluate(() => window.__tracks.length)) === before && (await liveVideo()) === 0, "camera switched off: stays off after coming back");

await b.close();
done();
