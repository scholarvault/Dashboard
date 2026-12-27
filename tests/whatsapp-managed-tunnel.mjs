import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
const read=f=>stripTypeScriptTypes(readFileSync(new URL('../worker/'+f,import.meta.url),'utf8'),{mode:'transform'});
const url=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const adapterUrl=url(read('whatsapp.ts'));
const {createWhatsAppAdapter}=await import(adapterUrl);
const {resolveWhatsAppConfig}=await import(url(read('connectors.ts').replace(/from ["']\.\/whatsapp["']/, 'from '+JSON.stringify(adapterUrl))));
const env={EVOLUTION_API_URL:'https://wa.example.invalid/',EVOLUTION_INSTANCE:'ScholarVault',EVOLUTION_API_KEY:'fixture-api',EVOLUTION_ACCESS_TOKEN:JSON.stringify({clientId:'fixture-id',clientSecret:'fixture-secret'})};
const config=resolveWhatsAppConfig(env,{baseUrl:'https://other.example.invalid',instance:'Other',apiKey:'user-input'});
assert.equal(config.baseUrl,'https://wa.example.invalid');
assert.equal(config.instance,'ScholarVault');
assert.equal(config.apiKey,'fixture-api');
assert.equal(config.accessToken.clientSecret,'fixture-secret');
for(const bad of [{EVOLUTION_API_URL:'http://wa.example.invalid'},{EVOLUTION_API_URL:'https://wa.example.invalid/path'},{EVOLUTION_ACCESS_TOKEN:'broken'},{EVOLUTION_ACCESS_TOKEN:'{"clientId":"id"}'}]){
 const result=resolveWhatsAppConfig({...env,...bad});
 assert.equal(result.baseUrl,'https://invalid.invalid');
 assert.equal(result.apiKey,undefined);
 assert.equal(result.accessToken,undefined);
}
assert.equal(resolveWhatsAppConfig({}).baseUrl,'http://127.0.0.1:8080');
const calls=[];
global.fetch=async (uri,opts)=>{calls.push({uri,opts});return uri.endsWith('/')?Response.json({version:'2.3.7'}):Response.json({instance:{state:'open'}})};
const state=await createWhatsAppAdapter(config).checkConnection();
assert.equal(state.state,'open');
assert.equal(calls.length,2);
assert.equal(calls[1].uri,'https://wa.example.invalid/instance/connectionState/ScholarVault');
for(const call of calls){const h=new Headers(call.opts.headers);assert.equal(h.get('cf-access-client-id'),'fixture-id');assert.equal(h.get('cf-access-client-secret'),'fixture-secret');assert.equal(h.get('apikey'),'fixture-api');assert.equal(call.opts.redirect,'manual');}
calls.length=0;
global.fetch=async(uri,opts)=>{calls.push({uri,opts});return new Response('',{status:302,headers:{location:'https://other.example.invalid/'}})};
assert.equal((await createWhatsAppAdapter(config).checkConnection()).ok,false);
assert.equal(calls.length,1);
assert.equal(calls[0].opts.redirect,'manual');
console.log('Managed WhatsApp tunnel: fixed origin, exact instance, secret headers, malformed configuration and redirect safeguards passed');
