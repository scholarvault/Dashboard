/** Guest receipt download: a fragment bearer token is POSTed, never included in the request URL. */
export async function quickPayDocumentRoute(request:Request, download:(token:string)=>Promise<Response>):Promise<Response>{
  const url=new URL(request.url);
  const headers={"Cache-Control":"private, no-store, max-age=0","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","X-Robots-Tag":"noindex, nofollow"};
  const rejected=()=>new Response("Receipt unavailable. Open the secure link from your email or contact ScholarVault.",{status:404,headers});
  if(url.origin!=="https://pay.scholarvault.in"||url.search)return rejected();
  if(request.method==="GET"||request.method==="HEAD"){
    const nonce=crypto.randomUUID();
    const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>ScholarVault · Secure document</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#faf8f4;color:#1b1a17;font:15px/1.55 system-ui;padding:20px;box-sizing:border-box}main{max-width:470px;padding:28px;background:#fff;border:1px solid #e9e5dd;border-radius:18px}h1{font-size:24px;line-height:1.2;margin:0 0 12px}p{color:#5e5a51}button{font:inherit;font-weight:650;background:#1b1a17;color:white;border:none;border-radius:10px;padding:13px 18px;min-height:44px;cursor:pointer}button:disabled{background:#e9e5dd;color:#5e5a51;cursor:not-allowed}</style></head><body><main><h1>Secure payment document</h1><p id="notice">Open the secure document link from your payment confirmation email.</p><form method="post"><input type="hidden" name="token" id="token"><button id="download" disabled>Download PDF</button></form><p>Need help? hello@scholarvault.in</p></main><script nonce="'+nonce+'">const hash=new URLSearchParams(location.hash.slice(1));const token=hash.get("t");if(token&&/^[0-9a-f]{64}$/.test(token)&&hash.getAll("t").length===1){document.getElementById("token").value=token;document.getElementById("download").disabled=false;document.getElementById("notice").textContent="Your payment document is ready to download.";history.replaceState(null,"",location.pathname);}</script></body></html>';
    return new Response(request.method==="HEAD"?null:html,{status:200,headers:{...headers,"Content-Type":"text/html; charset=utf-8","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-"+nonce+"'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"}});
  }
  if(request.method!=="POST"||request.headers.get("Origin")!==url.origin||!request.headers.get("Content-Type")?.startsWith("application/x-www-form-urlencoded")||!request.body)return rejected();
  const reader=request.body.getReader();const chunks:Uint8Array[]=[];let size=0;
  try{while(true){const v=await reader.read();if(v.done)break;size+=v.value.length;if(size>256){await reader.cancel();return rejected()}chunks.push(v.value)}
    const body=new Uint8Array(size);let off=0;for(const chunk of chunks){body.set(chunk,off);off+=chunk.length}
    const fields=new URLSearchParams(new TextDecoder().decode(body));const token=fields.get("token")||"";
    if(fields.getAll("token").length!==1||Array.from(fields.keys()).some(k=>k!=="token")||!/^[0-9a-f]{64}$/.test(token))return rejected();
    return download(token);
  }catch{return rejected()}finally{reader.releaseLock()}
}