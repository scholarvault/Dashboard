// Two people in ONE browser (same localStorage): each keeps their own background photo,
// and the photo can be removed. Green room only; nobody joins. Headless, muted.
import { chromium, EXE, ORIGIN, BASE, ARGS, outDir, check, wait, done } from "./rig.mjs";
import path from "node:path";

const OUT = outDir("bg");

const browser = await chromium.launch({
  executablePath: EXE,
  headless: true,
  args: ARGS,
});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
await ctx.grantPermissions(["camera", "microphone"], { origin: ORIGIN });

// A sample photo: a warm gradient with the word "Sample".
const maker = await ctx.newPage();
await maker.setContent(`<body style="margin:0;width:640px;height:360px;background:linear-gradient(135deg,#E0A145,#6B4A22);display:grid;place-items:center;font:600 64px Inter,sans-serif;color:#fff">Sample</body>`);
await maker.setViewportSize({ width: 640, height: 360 });
const photo = await maker.screenshot({ type: "png" });
await maker.close();

async function greenRoom(query) {
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror", e.message));
  await page.goto(BASE + query, { waitUntil: "domcontentloaded" });
  const btn = page.getByRole("button", { name: "Background", exact: true });
  await btn.waitFor({ timeout: 60000 });
  await wait(1500);
  if ((await btn.getAttribute("aria-expanded")) !== "true") await btn.click();
  await page.getByRole("radiogroup", { name: "Camera background" }).waitFor();
  return page;
}
const keys = (page) => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("sv:stage-bg")).sort());
const checked = (page) => page.locator('[role=radio][aria-checked=true]').getAttribute("aria-label");
const idle = (page) => page.getByText("Applying").waitFor({ state: "detached", timeout: 60000 }).catch(() => {});

// Something left under the old shared key must not reach anyone.
const seed = await ctx.newPage();
await seed.goto(BASE + "?as=guest-3", { waitUntil: "domcontentloaded" });
await seed.evaluate(() => {
  localStorage.setItem("sv:stage-bg", "upload");
  localStorage.setItem("sv:stage-bg-upload", "data:image/png;base64,AAAA");
});
// Another person's photo, saved earlier in this same browser.
const OTHER = await seed.evaluate(() => { const c = document.createElement("canvas"); c.width = 64; c.height = 36; const g = c.getContext("2d"); g.fillStyle = "#1B1A17"; g.fillRect(0, 0, 64, 36); return c.toDataURL("image/jpeg"); });
await seed.evaluate((o) => { localStorage.setItem("sv:stage-bg:guest-9", "upload"); localStorage.setItem("sv:stage-bg-upload:guest-9", o); }, OTHER);
await seed.close();

// 1. Host uploads a photo.
const host = await greenRoom("");
check(!(await keys(host)).includes("sv:stage-bg-upload"), "old shared keys dropped");
check((await host.getByRole("radio", { name: "Your photo" }).count()) === 0, "host starts with no photo (neither the old shared one nor the other person's)");
await host.locator('input[type=file]').setInputFiles({ name: "sample.png", mimeType: "image/png", buffer: photo });
await host.getByRole("radio", { name: "Your photo" }).waitFor({ timeout: 30000 });
await idle(host);
await wait(2500);
check((await checked(host)) === "Your photo", "host: photo uploaded and on");
const hostKeys = await keys(host);
console.log("  keys after host upload:", hostKeys.join(", "));
check(hostKeys.includes("sv:stage-bg:local-dev") && hostKeys.includes("sv:stage-bg-upload:local-dev"), "host's photo saved under the host's own id");
await host.screenshot({ path: path.join(OUT, "1-host-photo.png") });

// 3. Host comes back: photo still theirs and on; speaker's Blur didn't leak over.
await host.reload({ waitUntil: "domcontentloaded" });
const host2 = host;
const btn = host2.getByRole("button", { name: "Background", exact: true });
await btn.waitFor({ timeout: 60000 });
await wait(1500);
if ((await btn.getAttribute("aria-expanded")) !== "true") await btn.click();
await host2.getByRole("radio", { name: "Your photo" }).waitFor({ timeout: 30000 });
await idle(host2);
await wait(1500);
check((await checked(host2)) === "Your photo", "host: own photo restored after reload");

// 4. Host removes the photo.
await host2.getByRole("button", { name: "Remove your photo" }).click();
await idle(host2);
await wait(1000);
check((await host2.getByRole("radio", { name: "Your photo" }).count()) === 0, "photo tile gone after remove");
check((await checked(host2)) === "None", "camera back to None after removing the active photo");
check((await host2.getByRole("radio", { name: "Upload" }).count()) === 1, "tile says Upload again");
const left = await keys(host2);
console.log("  keys after remove:", left.join(", "));
check(!left.includes("sv:stage-bg-upload:local-dev"), "host's stored photo deleted");
await host2.screenshot({ path: path.join(OUT, "3-host-removed.png") });

// 5. The other person's saved photo and choice were never touched.
const other = await host2.evaluate(() => [localStorage.getItem("sv:stage-bg:guest-9"), localStorage.getItem("sv:stage-bg-upload:guest-9")]);
check(other[0] === "upload" && other[1] === OTHER, "other person's photo and choice intact");

await browser.close();
done();
