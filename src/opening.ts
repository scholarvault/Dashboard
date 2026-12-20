import { audio, soundEnabled, TAP_EVENTS } from "./components/hairline/ui-sounds";
import { playHoliday } from "./components/hairline/holiday-music";

// One opening per document. The first paint may hand off to the React loader.
// Later navigation, sign-in, Stage and lazy routes must never restart the music.
function opening() {
  const root = document.getElementById("root");
  if (!root || !soundEnabled() || document.hidden) return;
  const loader = () => root.querySelector<HTMLElement>("[data-opening]");
  const first = loader();
  if (!first || !first.dataset.opening) return;
  const tune = first.dataset.opening;
  let stop: (() => void) | undefined;
  let ended = false;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "sv-opening-play";
  button.textContent = tune === "christmas" ? "♫  Play Jingle Bells" : "♫  Play welcome music";
  const ctx = audio();
  if (!ctx) return;
  const observer = new MutationObserver(check);

  function cleanup() {
    ended = true;
    observer.disconnect();
    button.remove();
    stop?.();
    ctx?.removeEventListener("statechange", check);
    for (const type of TAP_EVENTS) window.removeEventListener(type, unlock, true);
    window.removeEventListener("pagehide", cleanup);
    document.removeEventListener("visibilitychange", cleanup);
  }
  function check() {
    if (ended || !ctx) return;
    if (document.hidden || loader()?.dataset.opening !== tune || !soundEnabled()) return cleanup();
    if (ctx.state === "running" && !stop) {
      button.remove();
      stop = playHoliday(ctx, tune);
    } else if (stop && ctx.state !== "running") cleanup();
  }
  function unlock() {
    if (ended || stop) return;
    audio();
    check();
  }
  observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-opening"] });
  for (const type of TAP_EVENTS) window.addEventListener(type, unlock, true);
  document.addEventListener("visibilitychange", cleanup);
  window.addEventListener("pagehide", cleanup);
  ctx.addEventListener("statechange", check);
  check();
  window.setTimeout(() => {
    if (!ended && !stop) document.body.append(button);
  }, 180);
}
opening();
