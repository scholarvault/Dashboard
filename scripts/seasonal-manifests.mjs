// Keep the canonical app ID, shortcuts, share target and installation previews.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";

const icons = new URL("../public/icons/seasonal/", import.meta.url);
const base = JSON.parse(readFileSync(new URL("../public/manifest.webmanifest", import.meta.url), "utf8"));
for (const name of readdirSync(icons).filter(file => file.endsWith("-512.png"))) {
  const variant = name.slice(0, -8);
  const manifest = { ...base, icons: base.icons.map(icon => icon.purpose === "any"
    ? { ...icon, src: icon.src.replace("/icons/icon-", "/icons/seasonal/" + variant + "-") }
    : icon) };
  writeFileSync(new URL(variant + ".webmanifest", icons), JSON.stringify(manifest) + "\n");
}
