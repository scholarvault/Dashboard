// Shared setup for the Virtual Stage browser tests: where Playwright and Chromium are, the test
// room, the flags every run uses, and a pass/fail counter. See README.md.
import { createRequire } from "node:module";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SAMPLES = path.join(HERE, "samples");

// playwright-core is not a dependency of the app. Use the project's if it has one, else the folder
// named in PLAYWRIGHT_FROM (any folder whose node_modules holds playwright-core), else the npx cache
// this machine already has.
const from = [
  path.join(HERE, "..", "..", "package.json"),
  process.env.PLAYWRIGHT_FROM && path.join(process.env.PLAYWRIGHT_FROM, "package.json"),
  "C:/Users/Shyam/AppData/Local/npm-cache/_npx/1d7b063875338349/package.json",
].filter(Boolean);
let pw;
for (const p of from) {
  try {
    pw = createRequire(p)("playwright-core");
    break;
  } catch {
    /* try the next place */
  }
}
if (!pw) throw new Error("playwright-core not found: set PLAYWRIGHT_FROM to a folder that has it installed");
export const { chromium } = pw;

/** Chromium to drive. STAGE_CHROME overrides it. */
export const EXE = process.env.STAGE_CHROME || "C:/Users/Shyam/AppData/Local/ms-playwright/chromium-1255/chrome-win64/chrome.exe";
if (!existsSync(EXE)) throw new Error(`Chromium not found at ${EXE}: set STAGE_CHROME`);

/** The dev server (pnpm dev, port 5180) and the test room. */
export const ORIGIN = process.env.STAGE_ORIGIN || "http://localhost:5180";
export const BASE = `${ORIGIN}/meet/stage-branding-test`;

/** Fake camera and mic, no permission prompts, and never a sound out of the speakers. */
export const ARGS = ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--mute-audio"];

/** An iPhone as far as the page can tell: size, touch, user agent, and no screen sharing (as on iOS Safari). */
export const IPHONE = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
};
export const noScreenShare = () => {
  delete MediaDevices.prototype.getDisplayMedia;
};

/** Screenshots for one test go to out/<name> (ignored by git). */
export function outDir(name) {
  const dir = path.join(HERE, "out", name);
  mkdirSync(dir, { recursive: true });
  return dir;
}

let fails = 0;
export const check = (ok, label) => {
  console.log(`${ok ? "PASS" : "FAIL"} ${label}`);
  if (!ok) fails++;
};
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** Prints the result and exits non-zero when anything failed. */
export function done() {
  console.log(fails ? `${fails} failed` : "all passed");
  process.exit(fails ? 1 : 0);
}
