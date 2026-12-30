import { readFileSync } from 'node:fs';
import { assemble } from './studio/assembly.mjs';
import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";

// One Vite project, two outputs: the React app (static assets) and the
// Worker in worker/index.ts (the /api routes). `vite dev` runs both in workerd.
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
const visionWasm=join(dirname(createRequire(new URL('./src/index.js',import.meta.url)).resolve('@mediapipe/tasks-vision')), 'wasm');
export default defineConfig({
  plugins: [react(), tailwindcss(), cloudflare(),{
    name:'conference-site-runtime',
    apply:'build',
    generateBundle(){
      if(this.environment.name!=='client')return;
      const read=(file:string)=>readFileSync(new URL('./studio/'+file,import.meta.url),'utf8');
      const source=assemble({shell:read('shell.html'),site:read('site.js'),css:read('site.css'),boot:read('boot.js'),intake:read('intake.js'),contact:read('../public/conference-contact.js')},{studioRuntime:true});
      this.emitFile({type:'asset',fileName:'studio-runtime.txt',source});
    }
  }],
  server: { port: 5000, strictPort: true },
  // .env.local is shared with the beta, which names its public values
  // NEXT_PUBLIC_*. Only these two prefixes reach the browser; secrets
  // (CLERK_SECRET_KEY, SUPABASE_SERVICE_ROLE_KEY, …) stay in the Worker.
  envPrefix: ["VITE_", "NEXT_PUBLIC_"],
  resolve: {
    alias: { "sv-vision":visionWasm, "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
});
