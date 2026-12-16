// Seasonal versions of the ScholarVault icon (16 Dec 2026): the real public/icons/icon-512.png with a festival overlay,
// exported to public/icons/seasonal/<theme>-<512|192|180|48|32>.png. Run: node scripts/gen-seasonal-icons.mjs
// Needs playwright-core and its Chromium (the paths below are this machine's; change them for another).
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const pw = createRequire("C:/Users/Shyam/AppData/Local/npm-cache/_npx/1d7b063875338349/package.json")("playwright-core");
const base = "data:image/png;base64," + readFileSync("D:/scholarvault-next/public/icons/icon-512.png").toString("base64");
const flake = (x, y, r, o = 0.95) => `<g transform="translate(${x} ${y})" stroke="#fff" stroke-width="${r / 4}" stroke-linecap="round" opacity="${o}">${[0, 60, 120].map((a) => `<line x1="0" y1="${-r}" x2="0" y2="${r}" transform="rotate(${a})"/>`).join("")}</g>`;
const O = {
  christmas: `
    <path d="M82 104 C 100 70, 140 86, 160 78 S 210 62, 240 76 S 300 60, 330 74 S 380 62, 408 80 L 430 100 L 430 116 C 400 104, 380 116, 350 108 S 300 118, 270 110 S 220 120, 190 110 S 130 122, 82 112 Z" fill="#ffffff"/>
    <path d="M82 112 C 130 122, 160 110, 190 110 S 250 120, 270 110 S 320 118, 350 108 S 410 104, 430 116" fill="none" stroke="#9fb6d4" stroke-width="5" opacity=".8"/>
    <g transform="translate(398 96)">
      <path d="M-46 6 C -30 -30, 0 -26, 4 4 C -10 -4, -26 2, -34 22 Z" fill="#2f7d3a"/>
      <path d="M46 6 C 30 -30, 0 -26, -4 4 C 10 -4, 26 2, 34 22 Z" fill="#3d9447"/>
      <circle cx="-8" cy="10" r="12" fill="#d7322c"/><circle cx="12" cy="12" r="11" fill="#c4271f"/><circle cx="2" cy="-6" r="10" fill="#e8463d"/>
    </g>
    ${flake(70, 420, 22)}${flake(450, 400, 18)}${flake(455, 230, 14, 0.8)}${flake(52, 250, 12, 0.7)}`,
  confetti: `
    ${[[70,90,"#f1d27a",20],[440,80,"#d8a23a",-30],[460,300,"#f7c548",40],[60,330,"#e0a145",-15],[120,450,"#f1d27a",60],[400,455,"#d8a23a",10],[250,40,"#f7c548",0]].map(([x,y,c,r]) => `<rect x="${x-14}" y="${y-6}" width="28" height="12" rx="3" fill="${c}" transform="rotate(${r} ${x} ${y})"/>`).join("")}
    ${[[455,170,26],[60,180,20],[300,470,18]].map(([x,y,r]) => `<path d="M${x} ${y-r} L${x+r*0.28} ${y-r*0.28} L${x+r} ${y} L${x+r*0.28} ${y+r*0.28} L${x} ${y+r} L${x-r*0.28} ${y+r*0.28} L${x-r} ${y} L${x-r*0.28} ${y-r*0.28} Z" fill="#fff4c8"/>`).join("")}`,
  kolam: `
    <rect x="22" y="22" width="468" height="468" rx="96" fill="none" stroke="#fff" stroke-width="7" stroke-dasharray="2 26" stroke-linecap="round" opacity=".95"/>
    <g transform="translate(392 380) scale(.85)">
      <ellipse cx="0" cy="22" rx="58" ry="46" fill="#b5532a"/><rect x="-44" y="-30" width="88" height="22" rx="8" fill="#d8a23a"/>
      <path d="M-40 -32 C -30 -70, -6 -54, 0 -78 C 8 -54, 30 -70, 40 -32 Z" fill="#fff"/>
      <path d="M-58 26 H58" stroke="#f7c548" stroke-width="8"/>
    </g>`,
  diyas: `
    <circle cx="104" cy="420" r="80" fill="#f7a62a" opacity=".25"/>
    <g transform="translate(104 448) scale(.72)">
      <path d="M-62 0 Q 0 64 62 0 Z" fill="#c25a25"/><path d="M-62 0 H62" stroke="#8a3a1c" stroke-width="8" stroke-linecap="round"/>
      <path d="M0 -14 C -20 -40, -8 -70, 0 -92 C 8 -70, 20 -40, 0 -14 Z" fill="#ffd24a"/><path d="M0 -20 C -8 -36, -3 -52, 0 -62 C 3 -52, 8 -36, 0 -20 Z" fill="#fff6c8"/>
    </g>`,
  tricolour: `
    <g transform="translate(0 438)"><rect x="40" y="0" width="432" height="18" rx="6" fill="#FF9933"/><rect x="40" y="18" width="432" height="18" fill="#ffffff"/><rect x="40" y="36" width="432" height="18" rx="6" fill="#138808"/><circle cx="256" cy="27" r="11" fill="none" stroke="#000080" stroke-width="3.5"/></g>`,
  crescent: `
    <g transform="translate(410 104)"><path d="M14 -62 A 64 64 0 1 0 54 44 A 52 52 0 1 1 14 -62 Z" fill="#f1d27a"/><path d="M40 -26 l7 15 16 2 -12 11 3 16 -14 -8 -14 8 3 -16 -12 -11 16 -2 Z" fill="#fff4c8"/></g>`,
  lanterns: `
    <g transform="translate(418 40)"><line x1="0" y1="0" x2="0" y2="34" stroke="#7a1f1f" stroke-width="5"/><rect x="-26" y="30" width="52" height="12" rx="4" fill="#d8a23a"/><ellipse cx="0" cy="92" rx="52" ry="56" fill="#d23028"/><path d="M-46 92 H46 M-38 64 H38 M-38 120 H38" stroke="#f1a04a" stroke-width="5" opacity=".75"/><rect x="-26" y="142" width="52" height="12" rx="4" fill="#d8a23a"/><path d="M0 154 v36" stroke="#d8a23a" stroke-width="7"/></g>`,
  halloween: `
    <g transform="translate(400 404)">
      <ellipse cx="-30" cy="0" rx="40" ry="50" fill="#e8742b"/><ellipse cx="30" cy="0" rx="40" ry="50" fill="#e8742b"/><ellipse cx="0" cy="0" rx="42" ry="54" fill="#f2862f"/>
      <path d="M0 -52 q6 -22 22 -26" stroke="#4d6b2a" stroke-width="9" fill="none" stroke-linecap="round"/>
      <path d="M-26 -10 l12 -14 12 14 Z M14 -10 l12 -14 12 14 Z" fill="#2a1a0c"/>
      <path d="M-30 18 q30 26 60 0 l-8 8 -8 -8 -8 10 -8 -10 -8 10 -8 -10 Z" fill="#2a1a0c"/>
    </g>
    <path d="M56 88 q22 -18 44 0 q-8 -2 -12 6 q-4 -8 -10 -2 q-6 -6 -10 2 q-4 -8 -12 -6 Z" fill="#6b4c9a"/>
    <path d="M120 54 q16 -13 32 0 q-6 -1 -9 4 q-3 -6 -7 -1 q-4 -5 -7 1 q-3 -5 -9 -4 Z" fill="#6b4c9a"/>`,
  autumn: `
    ${[[400, 410, 26, "#c8752a"], [450, 340, -18, "#a9542a"], [70, 420, 40, "#d9a441"], [110, 470, -30, "#b5532a"]].map(([x, y, r, c]) => `<g transform="translate(${x} ${y}) rotate(${r})"><path d="M0 -40 C 26 -26, 30 10, 0 40 C -30 10, -26 -26, 0 -40 Z" fill="${c}"/><path d="M0 -36 V36" stroke="#5a3418" stroke-width="3"/></g>`).join("")}`,
  spring: `
    ${[[392, 410, "#f4b6c8", -12], [446, 398, "#fbe3a4", 14], [420, 448, "#bfe3c4", 0]].map(([x, y, c, r]) => `<g transform="translate(${x} ${y}) rotate(${r})"><ellipse cx="0" cy="0" rx="26" ry="34" fill="${c}"/><path d="M-24 -4 q12 -10 24 0 q12 10 24 0" stroke="#fff" stroke-width="5" fill="none"/><path d="M-22 12 h44" stroke="#9fb6d4" stroke-width="4"/></g>`).join("")}`,
  stars: `
    <g transform="translate(0 432)"><rect x="40" y="0" width="432" height="60" rx="8" fill="#fff"/>${[0, 1, 2, 3, 4].map((i) => `<rect x="40" y="${i * 12}" width="432" height="6" fill="#B22234"/>`).join("")}<rect x="40" y="0" width="150" height="36" rx="6" fill="#3C3B6E"/>${[60, 90, 120, 150, 175].map((x) => `<circle cx="${x}" cy="18" r="4.5" fill="#fff"/>`).join("")}</g>`,
  fireworks: `
    ${[[410, 120, "#f7c548", 62], [96, 130, "#e8463d", 48], [430, 420, "#7fc8f8", 44]].map(([x, y, c, r]) => `<g transform="translate(${x} ${y})" stroke="${c}" stroke-width="7" stroke-linecap="round">${Array.from({ length: 10 }, (_, i) => { const a = (i * Math.PI) / 5; return `<line x1="${Math.cos(a) * r * 0.35}" y1="${Math.sin(a) * r * 0.35}" x2="${Math.cos(a) * r}" y2="${Math.sin(a) * r}"/>`; }).join("")}<circle r="7" fill="${c}" stroke="none"/></g>`).join("")}`,
  "jalur-gemilang": `
    <g transform="translate(0 432)"><rect x="40" y="0" width="432" height="60" rx="8" fill="#fff"/>${[0, 1, 2, 3, 4].map((i) => `<rect x="40" y="${i * 12}" width="432" height="6" fill="#CC0001"/>`).join("")}<rect x="40" y="0" width="150" height="36" rx="6" fill="#010066"/><path d="M92 6 a13 13 0 1 0 10 24 a10 10 0 1 1 -10 -24 Z" fill="#FFCC00"/><path d="M124 18 l5 -9 1 10 9 -4 -7 8 9 4 -10 1 2 10 -6 -8 -6 8 2 -10 -10 -1 9 -4 -7 -8 9 4 Z" fill="#FFCC00"/></g>`,
  "merah-putih": `
    <g transform="translate(0 432)"><rect x="40" y="0" width="432" height="30" rx="6" fill="#CE1126"/><rect x="40" y="30" width="432" height="30" rx="6" fill="#fff"/></g>`,
  calm: `
    <g transform="translate(410 104)"><circle r="54" fill="#f3ecd8"/><circle cx="-14" cy="-10" r="9" fill="#e2d8bf"/><circle cx="16" cy="18" r="7" fill="#e2d8bf"/></g>`,
  lotus: `
    <g transform="translate(400 420)">${[-60, -30, 0, 30, 60].map((a) => `<ellipse cx="0" cy="-34" rx="16" ry="40" fill="${a === 0 ? "#f8d3df" : "#f4b6c8"}" transform="rotate(${a})"/>`).join("")}<path d="M-54 8 q54 26 108 0" stroke="#4d8a5a" stroke-width="8" fill="none" stroke-linecap="round"/></g>`,
  colours: `
    ${[[400, 120, "#f26d9c", 56], [450, 380, "#5bc0be", 48], [70, 410, "#f2c94c", 52], [80, 120, "#8e7cc3", 40]].map(([x, y, c, r]) => `<g opacity=".9"><circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/><circle cx="${x + r * 0.8}" cy="${y - r * 0.6}" r="${r * 0.28}" fill="${c}"/><circle cx="${x - r * 0.9}" cy="${y + r * 0.4}" r="${r * 0.22}" fill="${c}"/></g>`).join("")}`,
  pookalam: `
    <g transform="translate(410 410)">${[["#d9473b", 62], ["#f2a33a", 48], ["#f7c548", 34], ["#ffffff", 20], ["#6b8e3a", 9]].map(([c, r]) => `<circle r="${r}" fill="${c}"/>`).join("")}${Array.from({ length: 8 }, (_, i) => `<ellipse cx="0" cy="-48" rx="6" ry="12" fill="#e8742b" transform="rotate(${i * 45})"/>`).join("")}</g>`,
  flowers: `
    <path d="M40 40 Q 256 150 472 40" stroke="#6b8e3a" stroke-width="5" fill="none"/>
    ${[80, 140, 200, 256, 312, 372, 432].map((x, i) => { const y = 40 + Math.sin((Math.PI * (x - 40)) / 432) * 108 * 0.5 + 10; return `<circle cx="${x}" cy="${y}" r="20" fill="${i % 2 ? "#f7c548" : "#f2a33a"}"/><circle cx="${x}" cy="${y}" r="7" fill="${i % 2 ? "#e8742b" : "#d9a441"}"/>`; }).join("")}`,
  harvest: `
    <g transform="translate(412 404)" stroke="#d9a441" stroke-width="7" stroke-linecap="round">${[-30, -15, 0, 15, 30].map((a) => `<g transform="rotate(${a})"><line x1="0" y1="40" x2="0" y2="-50"/><ellipse cx="0" cy="-60" rx="9" ry="20" fill="#f1d27a" stroke="none"/></g>`).join("")}<path d="M-24 10 h48" stroke="#b5532a" stroke-width="10"/></g>`,
  bonfire: `
    <g transform="translate(410 430)"><path d="M-50 30 l100 -20 M-50 10 l100 20" stroke="#7a4a22" stroke-width="12" stroke-linecap="round"/><path d="M0 16 C -40 -20, -18 -60, 0 -92 C 18 -60, 40 -20, 0 16 Z" fill="#f2862f"/><path d="M0 12 C -20 -14, -8 -40, 0 -58 C 8 -40, 20 -14, 0 12 Z" fill="#ffd24a"/></g>`,
  rakhi: `
    <g transform="translate(410 410)"><path d="M-70 0 H70" stroke="#e8742b" stroke-width="8" stroke-linecap="round"/><circle r="34" fill="#f7c548"/>${Array.from({ length: 8 }, (_, i) => `<ellipse cx="0" cy="-30" rx="9" ry="14" fill="#d9473b" transform="rotate(${i * 45})"/>`).join("")}<circle r="14" fill="#d9a441"/></g>`,
};
const b = await pw.chromium.launch({ executablePath: "C:/Users/Shyam/AppData/Local/ms-playwright/chromium-1255/chrome-win64/chrome.exe" });
const p = await b.newPage();
await p.setContent("<canvas id=c></canvas>");
mkdirSync("D:/scholarvault-next/public/icons/seasonal", { recursive: true });
for (const [theme, svg] of Object.entries(O)) {
  const overlay = "data:image/svg+xml;base64," + Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">${svg}</svg>`).toString("base64");
  const out = await p.evaluate(async ([base, overlay]) => {
    const load = (src) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = src; });
    const [a, o] = await Promise.all([load(base), load(overlay)]);
    const big = document.createElement("canvas"); big.width = big.height = 512;
    const g = big.getContext("2d"); g.drawImage(a, 0, 0, 512, 512); g.drawImage(o, 0, 0, 512, 512);
    const res = {};
    for (const s of [512, 192, 180, 48, 32]) {
      // step down in halves for a crisp small icon
      let src = big, w = 512;
      while (w / 2 >= s) { const c = document.createElement("canvas"); c.width = c.height = w / 2; const cg = c.getContext("2d"); cg.imageSmoothingQuality = "high"; cg.drawImage(src, 0, 0, w / 2, w / 2); src = c; w /= 2; }
      const c = document.createElement("canvas"); c.width = c.height = s; const cg = c.getContext("2d"); cg.imageSmoothingQuality = "high"; cg.drawImage(src, 0, 0, s, s);
      res[s] = c.toDataURL("image/png");
    }
    return res;
  }, [base, overlay]);
  for (const [s, url] of Object.entries(out)) writeFileSync(`D:/scholarvault-next/public/icons/seasonal/${theme}-${s}.png`, Buffer.from(url.split(",")[1], "base64"));
  console.log("made", theme);
}
await b.close();
