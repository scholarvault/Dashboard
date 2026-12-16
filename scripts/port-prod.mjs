// Copy production routes (and the helpers they import) into worker/prod, rewiring imports to the shim.
// Usage: node scripts/port-prod.mjs "<production repo path>" <route dir under src/app/api> ...
import fs from "node:fs";
import path from "node:path";
const [P, ...routes] = process.argv.slice(2);
const OUT = "worker/prod";
const SHIM = { "next/server": "shim/next-server", "@clerk/nextjs/server": "shim/clerk", "next/headers": "shim/next-headers", resend: "shim/resend", "@mistralai/mistralai": "shim/mistral", "@/lib/supabaseAdmin": "shim/supabase-admin" };
const seen = new Set();
const res = (from, spec) => {
  let p;
  if (spec.startsWith("@/")) p = "src/" + spec.slice(2);
  else if (spec.startsWith(".")) p = path.join(path.dirname(from), spec);
  else return null;
  for (const c of [p, p + ".ts", p + ".tsx", p + "/index.ts"]) { const a = path.join(P, c); if (fs.existsSync(a) && fs.statSync(a).isFile()) return c.replace(/\\/g, "/"); }
  return null;
};
const walk = (f) => { if (seen.has(f)) return; seen.add(f); for (const m of fs.readFileSync(path.join(P, f), "utf8").matchAll(/from\s+["']([^"']+)["']/g)) { if (SHIM[m[1]]) continue; const r = res(f, m[1]); if (r) walk(r); } };
routes.forEach((r) => walk(`src/app/api/${r}/route.ts`));
for (const f of seen) {
  const dest = path.join(OUT, f);
  if (fs.existsSync(dest)) { console.log("kept (already ported)", f); continue; }
  let s = fs.readFileSync(path.join(P, f), "utf8").replace(/^import ["']server-only["'];?\n/m, "");
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  s = s.replace(/from\s+(["'])([^"']+)\1/g, (all, q, spec) => {
    let target = SHIM[spec] ? path.join(OUT, SHIM[spec]) : spec.startsWith("@/") ? path.join(OUT, "src", spec.slice(2)) : null;
    if (!target) return all;
    let rel = path.relative(path.dirname(dest), target).replace(/\\/g, "/");
    if (!rel.startsWith(".")) rel = "./" + rel;
    return `from ${q}${rel}${q}`;
  });
  fs.writeFileSync(dest, "// Ported from the production app (ScholarVault Web App v2). Keep in step with it.\n// @ts-nocheck\n" + s);
  console.log("ported", f);
}
