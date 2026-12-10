// The smart phone dock. Phone = attendee (Sample Guest 2, dressed as an iPhone); laptop = host.
// The host chats and starts a poll; the phone's dock should grow the right button and the island
// should preview it, then both settle. Headless, muted; the host closes the browser (Leave).
import { chromium, EXE, ORIGIN, BASE, ARGS, outDir, check, wait, done } from "./rig.mjs";
import path from "node:path";
const OUT = outDir("dock");
const args = ARGS;

const hostB = await chromium.launch({ executablePath: EXE, headless: true, args });
const hostCtx = await hostB.newContext({ viewport: { width: 1280, height: 800 } });
await hostCtx.grantPermissions(["camera", "microphone"], { origin: ORIGIN });
const host = await hostCtx.newPage();

const phoneB = await chromium.launch({ executablePath: EXE, headless: true, args });
const phoneCtx = await phoneB.newContext({
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
});
await phoneCtx.grantPermissions(["camera", "microphone"], { origin: ORIGIN });
await phoneCtx.addInitScript(() => { delete MediaDevices.prototype.getDisplayMedia; sessionStorage.removeItem("sv:dock-recent"); });
const phone = await phoneCtx.newPage();
phone.on("pageerror", (e) => console.log("phone pageerror", e.message));
const shot = (name) => phone.screenshot({ path: path.join(OUT, `${name}.png`) });

/** The phone dock's visible buttons, by label. */
const dock = () => phone.evaluate(() => {
  const f = document.querySelector("footer");
  const out = [];
  for (const el of f.querySelectorAll("button, rtk-mic-toggle, rtk-camera-toggle, rtk-chat-toggle, rtk-leave-button")) {
    const r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8 || el.closest("[aria-live]")) continue;
    if (el.tagName === "BUTTON" && el.closest("rtk-mic-toggle, rtk-camera-toggle, rtk-chat-toggle, rtk-leave-button")) continue;
    out.push(el.getAttribute("aria-label") || el.tagName.toLowerCase());
  }
  return out;
});
const island = () => phone.locator("footer [aria-live=polite]").innerText().catch(() => "");

// Host in; phone attendee asks and is let in.
await host.goto(BASE, { waitUntil: "domcontentloaded" });
await host.getByRole("button", { name: "Go on stage" }).click({ timeout: 60000 });
await host.locator("footer").waitFor({ timeout: 30000 });
await phone.goto(BASE + "?as=guest-2", { waitUntil: "domcontentloaded" });
await phone.getByRole("button", { name: "Ask to join" }).click({ timeout: 60000 });
await wait(3000);
if (!(await phone.locator("footer").count())) {
  await host.getByRole("button", { name: /Host controls/ }).click({ timeout: 10000 }).catch(() => {});
  await host.getByRole("button", { name: "Let in" }).first().click({ timeout: 15000 }).catch(() => console.log("  (came straight in)"));
  await host.getByRole("button", { name: "Close host controls" }).click({ timeout: 3000 }).catch(() => {});
}
await phone.locator("footer").waitFor({ timeout: 30000 });
await wait(2500);

// 1. At rest.
const rest = await dock();
console.log("   dock at rest:", rest.join(" | "));
check(!rest.some((b) => /chat/i.test(b)), "at rest: no chat button in the phone dock");
check(rest.length <= 6, `at rest: ${rest.length} buttons`);
await shot("1-rest");

// 2. Host chats.
await host.locator("footer rtk-chat-toggle").click({ timeout: 10000 });
await wait(1200);
const box = host.locator("rtk-sidebar textarea, rtk-chat textarea").first();
await box.fill("Can everyone see the sample slides?");
await box.press("Enter");
await wait(1200);
const isl = await island();
console.log("   island:", JSON.stringify(isl));
check(/Shyam/.test(isl) && /sample slides/.test(isl), "chat: island previews the message");
check((await phone.locator("rtk-notification").filter({ hasText: "sample slides" }).count()) === 0, "chat: no second pop-up from the kit on the phone");
const withChat = await dock();
check(withChat.some((b) => /^Chat, 1 new$/.test(b)), "chat: Chat slot appears with 1 new");
await shot("2-chat-arrives");
await wait(5200);
check(!(await island()), "chat: island tucks away after ~5 s");
await wait(7500);
const later = await dock();
check(!later.some((b) => /^Chat/.test(b)), "chat: slot slides out after ~12 s");
check(later.some((b) => /More, something new inside/.test(b)), "chat: More shows a dot while it's unread");
await shot("3-chat-settled");

// 3. Chat from More, which clears the dot.
await phone.getByRole("button", { name: /^More/ }).click();
await wait(600);
await phone.locator("rtk-chat-toggle").last().click({ timeout: 5000 });
await wait(1200);
check((await dock()).some((b) => b === "Chat"), "chat open: Chat slot shows (to close it)");
check(!(await dock()).some((b) => /something new/.test(b)), "chat open: More's dot gone");
await shot("4-chat-open");
await phone.getByRole("button", { name: "Chat", exact: true }).click();
await wait(1000);

// 4. Host starts a poll.
await host.locator("footer rtk-polls-toggle").click({ timeout: 8000 });
await wait(1200);
await host.getByRole("button", { name: /Create Poll/i }).first().click({ timeout: 8000 });
await host.getByPlaceholder("What is your poll for?").fill("Sample poll: which site first?");
const opts = host.getByPlaceholder("Enter an option");
if ((await opts.count()) < 2) await host.getByText("Add an option.").click();
await opts.nth(0).fill("Sample A");
await opts.nth(1).fill("Sample B");
await host.getByRole("button", { name: /Create Poll/i }).last().click({ timeout: 8000 });
await wait(1500);
const pi = await island();
console.log("   island:", JSON.stringify(pi));
check(/New poll/.test(pi) && /which site first/.test(pi), "poll: island says New poll with the question");
check((await phone.locator("rtk-notification").filter({ hasText: "New poll created" }).count()) === 0, "poll: no second pop-up from the kit on the phone");
check((await dock()).some((b) => b === "Polls"), "poll: Polls slot appears");
await shot("5-poll-arrives");

// 5. Tap the island: polls open; vote; close; the poll slot goes.
await phone.locator("footer [aria-live=polite] button").first().click();
await wait(1500);
await phone.getByText("Sample B").first().click({ timeout: 10000 });
await wait(1500);
await shot("6-poll-voted");
await phone.getByRole("button", { name: "Polls", exact: true }).click();
await wait(1200);
check(!(await dock()).some((b) => b === "Polls"), "poll: after opening and voting, the Polls slot leaves");

// 6. People from More becomes the recent slot.
await phone.getByRole("button", { name: /^More/ }).click();
await wait(600);
await phone.locator("rtk-participants-toggle").last().click({ timeout: 5000 });
await wait(1200);
const rec = await dock();
check(rec.includes("People"), "recent: People, used from More, now sits in the dock");
await shot("7-recent-people");

await phoneB.close();
await hostB.close();
done();
