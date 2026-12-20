import { execFileSync, spawnSync } from "node:child_process";

const url = "http://localhost:5000/research";
const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(5000) }).catch(() => null);

if (response) {
  const html = await response.text();
  if (!response.ok || !html.includes("ScholarVault") || !html.includes("/@vite/client")) {
    throw new Error("Port 5000 is occupied by another service. ScholarVault was not started.");
  }
  console.log("ScholarVault is already running at", url);
  if (process.env.BROWSER !== "none") {
    const open = process.platform === "win32" ? "explorer.exe" : process.platform === "darwin" ? "open" : "xdg-open";
    execFileSync(open, [url]);
  }
} else {
  // Keep Vite in the integrated terminal so Ctrl+C stops the server.
  const result = spawnSync("npm run dev -- --open /research", { shell: true, stdio: "inherit" });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}
