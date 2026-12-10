// Phones: iPhone Safari zooms the whole page into a text box under 16 px when it's tapped.
// Every text box the kit shows on a phone (chat, people search, new poll) must be 16 px or more.
// The host, dressed as an iPhone; headless, muted; closes the browser (Leave).
import { chromium, EXE, ORIGIN, BASE, ARGS, IPHONE, check, wait, done } from "./rig.mjs";

const b = await chromium.launch({ executablePath: EXE, headless: true, args: ARGS });
const ctx = await b.newContext(IPHONE);
await ctx.grantPermissions(["camera", "microphone"], { origin: ORIGIN });
const p = await ctx.newPage();
p.on("pageerror", (e) => console.log("pageerror", e.message));

/** Visible text boxes, through every shadow root: "host tag[placeholder] size". */
const fields = () =>
  p.evaluate(() => {
    const all = [];
    const walk = (root, host) => {
      for (const el of root.querySelectorAll("*")) {
        if (el.matches("input:not([type=file]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=hidden]), textarea")) all.push([el, host]);
        if (el.shadowRoot) walk(el.shadowRoot, el.tagName.toLowerCase());
      }
    };
    walk(document, "page");
    return all.filter(([e]) => e.getBoundingClientRect().width > 0).map(([e, h]) => ({ label: `${h} ${e.tagName.toLowerCase()}[${e.getAttribute("placeholder") || ""}]`, px: parseFloat(getComputedStyle(e).fontSize) }));
  });
const allBig = async (where) => {
  const f = await fields();
  check(f.length > 0, `${where}: has a text box`);
  for (const x of f) check(x.px >= 16, `${where}: ${x.label} is ${x.px}px`);
};
const openFromMore = async (toggle) => {
  await p.getByRole("button", { name: /^More/ }).click();
  await wait(600);
  await p.locator(toggle).last().click();
  await wait(1500);
};

await p.goto(BASE, { waitUntil: "domcontentloaded" });
await p.getByRole("button", { name: "Go on stage" }).click({ timeout: 60000 });
await p.locator("footer").waitFor({ timeout: 30000 });
await wait(2500);

await openFromMore("rtk-chat-toggle");
await allBig("Chat");
await openFromMore("rtk-participants-toggle");
await allBig("People");
await openFromMore("rtk-polls-toggle");
await p.getByText("Create Poll", { exact: false }).first().click({ timeout: 5000 });
await wait(800);
await allBig("New poll");

await b.close();
done();
