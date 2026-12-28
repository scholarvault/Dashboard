import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  cacheDir: process.env.SIDEBAR_TEST_CACHE,
  resolve: { alias: { "@": fileURLToPath(new URL("../../../src", import.meta.url)) } },
});
