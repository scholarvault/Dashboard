import { useEffect, useRef } from "react";
import { useAccountScope, useTokenGetter } from "@/app/api";
import { canMeasurePurchase, emitVerifiedPurchase } from "@/lib/analytics";
import { pendingCheckout, verifyAndDeliver } from "@/lib/purchase-delivery";

/** The return UI and entitlement logic remain completely separate. */
export function PurchaseReturn(){
  const token=useTokenGetter(), account=useAccountScope();
  const getToken=useRef(token);getToken.current=token;
  useEffect(()=>{
    let controller:AbortController|null=null,timer:number|undefined;
    const clear=()=>{controller?.abort();controller=null;window.clearTimeout(timer)};
    const start=()=>{
      clear();
      if(document.hidden||!canMeasurePurchase())return;
      try{if(!pendingCheckout(sessionStorage,canMeasurePurchase))return}catch{return}
      const local=new AbortController();controller=local;
      let attempts=0;
      const run=async()=>{
        if(local.signal.aborted)return;
        attempts++;
        try{
          const result=await verifyAndDeliver({
            session:sessionStorage,persistent:localStorage,canMeasure:canMeasurePurchase,emit:emitVerifiedPurchase,
            async verify(sessionId,signal){
              const bearer=await getToken.current();
              if(!bearer||signal.aborted||!canMeasurePurchase())return null;
              const r=await fetch("/api/billing/analytics/verify-purchase",{method:"POST",signal,cache:"no-store",headers:{"Content-Type":"application/json",Authorization:"Bearer "+bearer},body:JSON.stringify({sessionId})});
              if(!r.ok)return null;
              return (await r.json() as {receipt?:unknown}).receipt??null;
            }
          },local.signal);
          if(result!=="pending")return;
        }catch{/* telemetry is optional */}
        if(!local.signal.aborted&&attempts<8)timer=window.setTimeout(()=>void run(),7000);
      };
      void run();
    };
    const toggle=()=>{if(document.hidden)clear();else start()};
    window.addEventListener("focus",start);
    window.addEventListener("sv:purchase-checkout",start);
    window.addEventListener("sv:analytics-consent",start);
    document.addEventListener("visibilitychange",toggle);
    start();
    return()=>{clear();window.removeEventListener("focus",start);window.removeEventListener("sv:purchase-checkout",start);window.removeEventListener("sv:analytics-consent",start);document.removeEventListener("visibilitychange",toggle)};
  },[account]);
  return null;
}
