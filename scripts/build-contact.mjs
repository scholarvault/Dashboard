import {build} from 'vite';
await build({configFile:false,publicDir:false,build:{lib:{entry:"src/lib/studio-contact.ts",name:"ScholarVaultContact",formats:["iife"],fileName:()=>"conference-contact.js"},outDir:"public",emptyOutDir:false,minify:true}});
