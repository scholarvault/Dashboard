// Verify the active destination before selling packs. Never log or return
// credentials, customer records, or provider responses. Cache flags only.
import { liveGold, livePacks, packs } from "./credit-packs";
type Config = { DODO_API_KEY?: string; DODO_WEBHOOK_KEY?: string; DODO_MODE?: string };
type Hook = { id: string; disabled?: boolean; url: string; filter_types?: string[] | null };
type Product = { product_id:string; is_recurring:boolean; price:{ price:number; currency:string; type:string; payment_frequency_count?:number; payment_frequency_interval?:string } };
const closed = { packs:false, yearly:false, monthly:false, webhook:false, signing:false };
export async function checkBilling(env:Config, request:typeof fetch = fetch) {
  if (env.DODO_MODE !== "live" || !env.DODO_API_KEY) return closed;
  const get = async <T>(path:string):Promise<T|null> => {
    try {
      const r = await request("https://live.dodopayments.com/"+path,{
        headers:{Authorization:"Bearer "+env.DODO_API_KEY}, redirect:"error", signal:AbortSignal.timeout(5000)
      });
      return r.ok ? await r.json<T>() : null;
    } catch { return null; }
  };
  const hooks=await get<{data:Hook[]}>("webhooks");
  const hook=hooks?.data?.find(h=>h.url==="https://app.scholarvault.in/api/dodo/webhook" && !h.disabled &&
    (!h.filter_types?.length || h.filter_types.includes("payment.succeeded")));
  if (!hook || !/^[\w-]+$/.test(hook.id)) return closed;
  const events=hook.filter_types;
  const renewal=!events?.length || ["subscription.active","subscription.renewed","subscription.cancelled","subscription.expired"].every(v=>events.includes(v));
  const signing = !!env.DODO_WEBHOOK_KEY && (await get<{secret:string}>("webhooks/"+hook.id+"/secret"))?.secret === env.DODO_WEBHOOK_KEY;
  const check = async (id:string,currency:string,price:number,interval?:string)=>{
    const p=await get<Product>("products/"+id);
    return p?.product_id===id && p.price?.currency===currency && p.price.price===Math.round(price*100) &&
      (interval ? p.is_recurring && p.price.payment_frequency_count===1 && p.price.payment_frequency_interval?.toLowerCase()===interval
        : !p.is_recurring && p.price.type==="one_time_price");
  };
  const currencies=["INR","USD"] as const;
  const [credit,year,month]=await Promise.all([
    Promise.all(currencies.flatMap(c=>packs.map(p=>check(livePacks[c][p.credits],c,p[c])))),
    Promise.all(currencies.map(c=>check(liveGold[c].yearly,c,c==="INR"?5990:99,"year"))),
    Promise.all(currencies.map(c=>check(liveGold[c].monthly,c,c==="INR"?599:12,"month"))),
  ]);
  return {webhook:true,signing,packs:signing && credit.every(Boolean),yearly:renewal && year.every(Boolean),monthly:renewal && month.every(Boolean)};
}

let cached:{until:number;result:ReturnType<typeof checkBilling>}|undefined;
export function billingReadiness(env:Config) {
  if(!cached || cached.until<=Date.now()) {
    cached={until:Date.now()+900_000,result:checkBilling(env).catch(()=>closed)};
  }
  return cached.result;
}
