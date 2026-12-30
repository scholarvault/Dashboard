// Local-only component preview. No credentials, SDK session or backend.
import {build} from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import {resolve,extname} from "node:path";
import {createServer} from "node:http";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
const visionWasm=join(dirname(createRequire(new URL('../src/index.js',import.meta.url)).resolve('@mediapipe/tasks-vision')), 'wasm');
const port=Number(process.argv[2]||5383);
const entry=resolve("scripts/stage-preview.jsx");
const result=await build({configFile:false,base:"/",plugins:[react(),tailwind()],resolve:{alias:{"sv-vision":visionWasm, "@":resolve("src")}},build:{minify:false,write:false,rollupOptions:{input:entry}}});
const assets=[result].flat()[0].output;
const html='<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>ScholarVault · Local preview</title>'+assets.filter(a=>a.fileName.endsWith(".css")).map(a=>'<link rel="stylesheet" href="/'+a.fileName+'">').join("")+'<div id="app"></div><script type="module" src="/'+assets.find(a=>a.isEntry).fileName+'"></script>';
createServer((req,res)=>{
 if(req.method!=="GET"||req.headers.host!=="127.0.0.1:"+port){res.writeHead(403);res.end();return}
 const a=assets.find(x=>"/"+x.fileName===req.url);
 res.setHeader("Cache-Control","no-store");
 if(!a){res.setHeader("Content-Type","text/html;charset=utf-8");res.end(html);return}
 res.setHeader("Content-Type",({".wasm":"application/wasm",".mjs":"text/javascript",".css":"text/css",".woff2":"font/woff2"})[extname(a.fileName)]||"text/javascript");
 res.end(a.code??a.source);
}).listen(port,"127.0.0.1",()=>console.log("http://127.0.0.1:"+port+"/record-talk"));
