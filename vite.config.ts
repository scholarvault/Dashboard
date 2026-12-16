import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";

// One Vite project, two outputs: the React app (static assets) and the
// Worker in worker/index.ts (the /api routes). `vite dev` runs both in workerd.
export default defineConfig({
  plugins: [react(), tailwindcss(), cloudflare()],
  server: { port: 5000, strictPort: true },
  // .env.local is shared with the beta, which names its public values
  // NEXT_PUBLIC_*. Only these two prefixes reach the browser; secrets
  // (CLERK_SECRET_KEY, SUPABASE_SERVICE_ROLE_KEY, …) stay in the Worker.
  envPrefix: ["VITE_", "NEXT_PUBLIC_"],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
});
