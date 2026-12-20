import { useSyncExternalStore } from "react";

const event = "sv:app-icon";
function subscribe(fn: () => void) {
  window.addEventListener(event, fn);
  return () => window.removeEventListener(event, fn);
}
const current = () => document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]')?.getAttribute("href") ?? "";
export function useAppIcon(size: 180 | 192 = 180) {
  const icon = useSyncExternalStore(subscribe, current, () => "");
  if (icon.startsWith("/icons/seasonal/")) return icon.replace("-180.png", "-" + size + ".png");
  return size === 180 ? "/icons/favicon-180.png" : "/icons/icon-192.png";
}

export function setAppIcon(variant?: string) {
  const base = variant ? "/icons/seasonal/" + variant : "";
  const update = (link: HTMLLinkElement | null, href: string) => {
    if (link && link.getAttribute("href") !== href) link.href = href;
  };
  for (const link of document.querySelectorAll<HTMLLinkElement>('link[rel="icon"]')) {
    const size = link.sizes.contains("48x48") ? 48 : 32;
    update(link, (base || "/icons/favicon") + "-" + size + ".png");
  }
  update(document.querySelector('link[rel="apple-touch-icon"]'), base ? base + "-180.png" : "/icons/apple-touch-icon.png");
  update(document.querySelector('link[rel="manifest"]'), (base || "/manifest") + ".webmanifest");
  window.dispatchEvent(new Event(event));
}
