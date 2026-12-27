import assert from "node:assert/strict";
import {isRetiredQuickPayAdmin,retiredQuickPayAdmin} from "../worker/quickpay-admin-retired.ts";
for(const path of ["/admin","/admin/","/admin.html","/admin/index.html","/admin?anything=123"]){
  assert.equal(isRetiredQuickPayAdmin(new URL("https://pay.scholarvault.in"+path)),true);
  const req=new Request("https://pay.scholarvault.in"+path);
  const res=retiredQuickPayAdmin(req);
  assert.equal(res.status,410);assert.equal(res.headers.get("Location"),null);assert.equal(res.headers.get("Cache-Control"),"private, no-store");
  const html=await res.text();
  assert.match(html,/QuickPay administration has moved/);assert.match(html,/https:\/\/app\.scholarvault\.in\/organize\/money/);assert.ok(!html.includes("<form"));
}
for(const path of ["/","/q/SVL-ABC123","/assets/logo.svg","/checkout"]){assert.equal(isRetiredQuickPayAdmin(new URL("https://pay.scholarvault.in"+path)),false)}
assert.equal(isRetiredQuickPayAdmin(new URL("https://app.scholarvault.in/admin")),false);
assert.equal(isRetiredQuickPayAdmin(new URL("https://39da8d6e-dashboard.thescholarvault.workers.dev/admin")),true);
assert.equal(isRetiredQuickPayAdmin(new URL("https://39da8d6e-dashboard.thescholarvault.workers.dev.evil.example/admin")),false);
assert.equal(await retiredQuickPayAdmin(new Request("https://pay.scholarvault.in/admin",{method:"HEAD"})).text(),"");
assert.equal(retiredQuickPayAdmin(new Request("https://pay.scholarvault.in/admin",{method:"POST"})).status,410);
console.log("QuickPay retired admin: all cases passed");