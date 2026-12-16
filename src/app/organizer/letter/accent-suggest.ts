/**
 * Accent suggestions for the acceptance letter (16 Dec 2026): the conference's own colours, offered first.
 *
 *   useLogoColor(src)       the logo's main colour, read in the browser (a 40 x 40 sample; near-white, near-black and
 *                           grey pixels are skipped, the most saturated colour family wins). null until read, or when
 *                           the logo can't be read (no logo, or a host that doesn't allow it).
 *   conferenceTileColor(t)  the colour the conference has in the switcher (the chart palette tone 1 to 5).
 */
import { useEffect, useState } from "react";

const hex = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`.toUpperCase();

function rgbToHsl(r: number, g: number, b: number) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s, l };
}

/** The main colour of an image: pixels grouped by hue (24 bins), weighted by saturation; the heaviest bin's average. */
export function dominantColor(src: string): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const n = 40;
        const cv = document.createElement("canvas");
        cv.width = n;
        cv.height = n;
        const ctx = cv.getContext("2d", { willReadFrequently: true });
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0, n, n);
        const px = ctx.getImageData(0, 0, n, n).data;
        const bins = Array.from({ length: 24 }, () => ({ w: 0, r: 0, g: 0, b: 0 }));
        for (let i = 0; i < px.length; i += 4) {
          const [r, g, b, a] = [px[i], px[i + 1], px[i + 2], px[i + 3]];
          if (a < 128) continue;
          const { h, s, l } = rgbToHsl(r, g, b);
          if (s < 0.25 || l < 0.12 || l > 0.9) continue; // greys, near-black, near-white
          const bin = bins[Math.floor(h / 15) % 24];
          const w = s * (1 - Math.abs(l - 0.5));
          bin.w += w;
          bin.r += r * w;
          bin.g += g * w;
          bin.b += b * w;
        }
        const best = bins.reduce((x, y) => (y.w > x.w ? y : x));
        if (best.w < 2) return resolve(null);
        // Readable on a white page: darken a very light result a little.
        let [r, g, b] = [best.r / best.w, best.g / best.w, best.b / best.w];
        const { l } = rgbToHsl(r, g, b);
        if (l > 0.6) [r, g, b] = [r * 0.78, g * 0.78, b * 0.78];
        resolve(hex(r, g, b));
      } catch {
        resolve(null); // a host that doesn't allow reading its pixels
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** The logo's main colour, and whether reading it has finished (so a preset can wait for it). */
export function useLogoColor(src: string | undefined): { color: string | null; done: boolean } {
  const [state, setState] = useState<{ src?: string; color: string | null }>({ color: null });
  useEffect(() => {
    let live = true;
    if (src) void dominantColor(src).then((c) => live && setState({ src, color: c }));
    return () => {
      live = false;
    };
  }, [src]);
  return { color: state.src === src ? state.color : null, done: !src || state.src === src };
}

/** The conference's switcher colour as a hex value (the chart palette, resolved from the page's CSS). */
export function conferenceTileColor(tone: number | undefined): string | null {
  if (!tone || typeof document === "undefined") return null;
  const v = getComputedStyle(document.documentElement).getPropertyValue(`--chart-${tone}`).trim();
  const m = v.match(/^#([0-9a-f]{6})$/i);
  if (m) return `#${m[1]}`.toUpperCase();
  // var(--brand) and similar resolve through a probe element.
  const probe = document.createElement("span");
  probe.style.color = `var(--chart-${tone})`;
  document.body.appendChild(probe);
  const rgb = getComputedStyle(probe).color.match(/\d+/g);
  probe.remove();
  return rgb && rgb.length >= 3 ? hex(+rgb[0], +rgb[1], +rgb[2]) : null;
}
