import { sanitizeReceipt, rememberCheckout, type PurchaseReceipt } from "./purchase-delivery";
type CompletedEvent="sign_up"|"abstract_submission_completed"|"registration_created";
type ResearchTool="ask_ai"|"citation_audit"|"conference_check"|"conference_finder";
type Api={canMeasure:()=>boolean;page:(path:string)=>boolean;send:(event:string,p?:Record<string,string>)=>boolean;purchase:(receipt:PurchaseReceipt)=>boolean};
declare global { interface Window { SVAnalytics?:Api } }
const api=()=>typeof window!=="undefined"?window.SVAnalytics:undefined;
export const canMeasurePurchase=()=>api()?.canMeasure()===true;
export const emitVerifiedPurchase=(receipt:PurchaseReceipt)=>{const r=sanitizeReceipt(receipt);return !!r&&canMeasurePurchase()&&api()?.purchase(r)===true};
export const trackPage=(path:string)=>api()?.page(path);
export const trackResearchCompletion=(tool:ResearchTool)=>api()?.send("research_tool_completed",{tool_type:tool});
export async function trackCompleted(event:CompletedEvent,reference:string,method?:"email"){
  // Hash only into local browser dedupe. Never send original ID, hash or any customer identifier to GA.
  if(!reference||!canMeasurePurchase())return false;
  try{
    const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(event+":"+reference));
    const hash=Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,"0")).join("");
    const key="sv:measurement:"+hash;
    if(localStorage.getItem(key))return false;
    if(api()?.send(event,event==="sign_up"?{method:method??"email"}:undefined)){
      localStorage.setItem(key,"1");
      return true;
    }
  }catch{/* optional telemetry must never block the task */}
  return false;
}
export function rememberAnalyticsCheckout(id:unknown){
  try{
    rememberCheckout(sessionStorage,id,canMeasurePurchase);
    window.dispatchEvent(new Event("sv:purchase-checkout"));
  }catch{/* analytics must never interfere with checkout */}
}
