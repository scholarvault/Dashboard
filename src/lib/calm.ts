/**
 * Pacing for what the app shows by itself (17 Dec 2026): the festival greeting, the sleigh, the install reminder and
 * the installed app's welcome. Opening the app used to fire them all in the first seconds, on top of onboarding.
 *
 *   whenCalm(id, show, { after, holdFor })  runs `show` once it is this notice's turn; returns a cancel function.
 *
 * A notice's turn comes when:
 *   - at least `after` ms have passed since the app opened,
 *   - no dialog or sheet is open (onboarding, a drawer, a menu),
 *   - the page is in view, and
 *   - the previous notice has had its `holdFor` ms on screen plus a quiet GAP after it.
 * One at a time, in the order they asked among those whose `after` has passed.
 */
const START = Date.now();
const GAP = 30_000;
const MODAL = '[aria-modal="true"], [role="alertdialog"], [role="dialog"][data-open]';

type Waiter = { id: string; after: number; holdFor: number; show: () => void };
let waiting: Waiter[] = [];
let quietUntil = 0;
let timer = 0;

function tick() {
  const now = Date.now();
  if (now < quietUntil || document.hidden || document.querySelector(MODAL)) return;
  const next = waiting.find((w) => now - START >= w.after);
  if (!next) return;
  waiting = waiting.filter((w) => w !== next);
  quietUntil = now + next.holdFor + GAP;
  if (!waiting.length) stop();
  next.show();
}

function stop() {
  window.clearInterval(timer);
  timer = 0;
}

export function whenCalm(id: string, show: () => void, { after = 15_000, holdFor = 8_000 }: { after?: number; holdFor?: number } = {}) {
  if (typeof window === "undefined") return () => {};
  waiting = waiting.filter((w) => w.id !== id);
  const me: Waiter = { id, after, holdFor, show };
  waiting.push(me);
  timer ||= window.setInterval(tick, 1000);
  return () => {
    waiting = waiting.filter((w) => w !== me);
    if (!waiting.length) stop();
  };
}
