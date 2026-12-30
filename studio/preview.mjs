import {readFileSync} from 'node:fs'
import {createServer} from 'node:http'
const get=name=>readFileSync(new URL(name,import.meta.url),'utf8')
import {assemble} from './assembly.mjs'
function page(){
 return assemble({shell:get('shell.html'),css:get('site.css'),site:get('site.js'),boot:get('boot.js'),intake:get('intake.js'),contact:get('../public/conference-contact.js')},{})
}
const port=Number(process.env.STUDIO_PORT||5381)
createServer((req,res)=>{
 if(!['localhost:'+port,'127.0.0.1:'+port].includes(req.headers.host)||req.method!=='GET'){res.writeHead(403);return res.end()}
 const path=req.url.split('?')[0]
 if(path==='/studio'){res.writeHead(302,{location:'/#studio/index'});return res.end()}
 if(path==='/favicon.ico'){res.writeHead(204);return res.end()}
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Robots-Tag':'noindex','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src data: https:; connect-src https://app.scholarvault.in; form-action 'none'; frame-ancestors 'none'"})
 res.end(page())
}).listen(port,'127.0.0.1',()=>console.log('http://127.0.0.1:'+port+'/studio'))
