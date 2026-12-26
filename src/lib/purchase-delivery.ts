// Browser-only delivery adapter. This module cannot send GA events by itself.
export type PurchaseReceipt={transaction_id:string;currency:"INR"|"USD"|"MYR";value:number;tax:number;items:[{item_id:string;price:number;quantity:1}]};
const PENDING="sv:purchase-pending:v1";
const SESSION=/^cks_[A-Za-z0-9]{10,100}$/;
const TTL=24*60*60*1000;
const ITEMS=new Set(["gold_monthly","gold_yearly","ai_credits_starter","ai_credits_research","ai_credits_thesis","conference_registration"]);
type Store=Pick<Storage,"getItem"|"setItem"|"removeItem">;
type Pending={id:string;at:number};
export type DeliveryDeps={session:Store;persistent:Store;canMeasure:()=>boolean;verify:(sessionId:string,signal:AbortSignal)=>Promise<unknown>;emit:(receipt:PurchaseReceipt)=>boolean|Promise<boolean>;now?:()=>number};
function read(s:Store,k:string){try{return s.getItem(k)}catch{return null}}
function write(s:Store,k:string,v:string){try{s.setItem(k,v)}catch{}}
function drop(s:Store,k:string){try{s.removeItem(k)}catch{}}
export function rememberCheckout(session:Store,sessionId:unknown,canMeasure:()=>boolean,now=Date.now()){
  // A declined/internal/non-production browser must not keep analytics-only checkout markers.
  if(!canMeasure()){drop(session,PENDING);return}
  if(typeof sessionId==="string"&&SESSION.test(sessionId))write(session,PENDING,JSON.stringify({id:sessionId,at:now}));
}
export function pendingCheckout(session:Store,canMeasure:()=>boolean,now=Date.now()):Pending|null{
  if(!canMeasure()){drop(session,PENDING);return null}
  try{
    const p=JSON.parse(read(session,PENDING)??"null");
    if(p&&typeof p.id==="string"&&SESSION.test(p.id)&&Number.isFinite(p.at)&&p.at<=now&&now-p.at<=TTL)return {id:p.id,at:p.at};
  }catch{}
  drop(session,PENDING);
  return null;
}
export function sanitizeReceipt(value:unknown):PurchaseReceipt|null{
  if(!value||typeof value!=="object")return null;
  const r=value as Partial<PurchaseReceipt>,item=Array.isArray(r.items)&&r.items.length===1?r.items[0]:undefined;
  if(typeof r.transaction_id!=="string"||!/^sv-[0-9a-f]{64}$/.test(r.transaction_id)||!["INR","USD","MYR"].includes(String(r.currency))||typeof r.value!=="number"||!Number.isFinite(r.value)||r.value<=0||r.value>1_000_000||typeof r.tax!=="number"||!Number.isFinite(r.tax)||r.tax<0||r.tax>1_000_000||!item||!ITEMS.has(item.item_id)||item.price!==r.value||item.quantity!==1)return null;
  // Copy only allowlisted keys. Ignore any extra fields from transport.
  return {transaction_id:r.transaction_id,currency:r.currency!,value:r.value,tax:r.tax,items:[{item_id:item.item_id,price:r.value,quantity:1}]};
}
const inFlight=new Set<string>();
export type DeliveryResult="sent"|"duplicate"|"pending"|"off";
export async function verifyAndDeliver(d:DeliveryDeps,signal:AbortSignal):Promise<DeliveryResult>{
  const p=pendingCheckout(d.session,d.canMeasure,d.now?.()??Date.now());
  if(!p||signal.aborted)return "off";
  if(inFlight.has(p.id))return "pending";
  inFlight.add(p.id);
  try{
    const r=sanitizeReceipt(await d.verify(p.id,signal).catch(()=>null));
    if(signal.aborted||!d.canMeasure()){if(!d.canMeasure())drop(d.session,PENDING);return "off"}
    if(!r)return "pending";
    const sentKey="sv:purchase-sent:v1:"+r.transaction_id;
    if(read(d.persistent,sentKey)){drop(d.session,PENDING);return "duplicate"}
    if(!(await d.emit(r)))return "pending";
    // GA dedupes by stable transaction_id even if browser storage is unavailable.
    write(d.persistent,sentKey,"1");drop(d.session,PENDING);
    return "sent";
  }finally{inFlight.delete(p.id)}
}
