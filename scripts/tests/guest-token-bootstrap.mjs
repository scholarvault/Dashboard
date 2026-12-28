import vm from "node:vm";
import fs from "node:fs";
import assert from "node:assert/strict";
const html=fs.readFileSync(new URL("../../index.html",import.meta.url),"utf8");
const boot=html.match(/<script>\s*\/\/ Keep emailed guest tokens[\s\S]*?<\/script>/)[0].replace(/^<script>|<\/script>$/g,"");
const token="a".repeat(64);
function scenario(path,search){
 const location={pathname:path,search},window={},referrers=[];
 const history={state:{hello:true},replaceState:(_,__,replacement)=>{location.pathname=replacement;location.search="";}};
 const document={createElement:()=>({}),head:{append:x=>referrers.push(x)}};
 vm.runInNewContext(boot,{location,window,history,document,URLSearchParams});
 return {location,window,referrers};
}
for(const path of ["/conference/svacs-2027/access","/c/svacs-2027/guest/access"]){
 const ctx=scenario(path,"?token="+token);
 assert.equal(ctx.location.search,"");assert.equal(ctx.window.__svGuestAccess.token,token);assert.equal(ctx.window.__svGuestAccess.path,path);
 assert.equal(ctx.referrers[0].content,"no-referrer");
 // Import the real token cache, which removes the bootstrap global and keeps
 // the exact path-bound secret available across component mounts.
 globalThis.window=ctx.window;globalThis.location=ctx.location;
 const cache=await import(new URL("../../src/app/conference/guest-access-token.ts?"+encodeURIComponent(path),import.meta.url));
 assert.equal(window.__svGuestAccess,undefined);
 assert.equal(cache.guestAccessToken(),token);assert.equal(cache.guestAccessToken(),token);
 assert.equal(cache.guestAccessToken("/c/other/guest/access"),"");
 cache.clearGuestAccessToken();assert.equal(cache.guestAccessToken(),"");
}
assert.equal(scenario("/conference/svacs-2027/access","?token="+token+"&token="+token).window.__svGuestAccess,undefined);
assert.equal(scenario("/conference/svacs-2027/access","?token=invalid").window.__svGuestAccess,undefined);
assert.equal(scenario("/research","?token="+token).location.search,"?token="+token);
delete globalThis.window;delete globalThis.location;
console.log("PASS: legacy/native access token bootstrap, URL cleanup before instrumentation, repeated mounts, invalid/duplicate/path isolation.");
