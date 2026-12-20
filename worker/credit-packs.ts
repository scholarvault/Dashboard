// Product IDs are versioned so old ₹49, ₹199 and ₹699 checkouts cannot silently sell the new amounts.
export const packs = [
  {id:"starter", label:"Starter", credits:150, INR:99, USD:2.99, note:"For occasional questions"},
  {id:"research", label:"Research", credits:500, INR:249, USD:5.99, note:"For regular research"},
  {id:"thesis", label:"Thesis", credits:1500, INR:599, USD:12.99, note:"For a longer project"},
] as const;

type Currency = "INR" | "USD";
// Public catalog identifiers only. Never use a live ID for a sandbox checkout.
export const livePacks = {
  INR: {150:"pdt_0NuPv8FHFJKLJmvQMkYoi",500:"pdt_0NuPvLNf82QPBMsnowHRE",1500:"pdt_0NuPvPv70a15UxXNPDB5l"},
  USD: {150:"pdt_0NuPvU09sCUJqCkzcX674",500:"pdt_0NuPvVMc2kfth8YeAVmgN",1500:"pdt_0NuPvWm11NBfY0oDtIa6Z"},
} as const;

export const liveGold = {
  INR: {monthly:"pdt_0NuPvz6NLvOcH1hU4Gveq", yearly:"pdt_0NZmTi73MbQiAGWw0d4n7"},
  USD: {monthly:"pdt_0NuPvd0HQwqTeQ0IBR0HJ", yearly:"pdt_0NdcqUpMQHAQqdX6RZUVK"},
} as const;

// The subscription receiver must recognize the new IDs before the first payment.
export function goldProduct(mode:string|undefined, currency:Currency, period:"monthly"|"yearly", configured?:string, monthlyEnabled?:string) {
  const id = configured?.trim();
  if (mode === "test") return id || null;
  if (mode !== "live" || (period === "monthly" && monthlyEnabled !== "true")) return null;
  const product = liveGold[currency][period];
  return id && id !== product ? null : product;
}
type PackEnv = Partial<Record<`DODO_AI_${150|500|1500}_${Currency}`,string>> & {
  DODO_API_KEY?:string; DODO_MODE?:string; DODO_WEBHOOK_KEY?:string; DODO_AI_PACKS_ENABLED?:string;
};

export function creditPacks(env:PackEnv, currency:Currency) {
  const enabled = !!env.DODO_API_KEY && !!env.DODO_WEBHOOK_KEY &&
    (env.DODO_MODE==="test" || (env.DODO_MODE==="live" && env.DODO_AI_PACKS_ENABLED==="true"));
  const resolve = (credits:typeof packs[number]["credits"], c:Currency) =>
    env[`DODO_AI_${credits}_${c}`]?.trim() || (env.DODO_MODE === "live" ? livePacks[c][credits] : undefined);
  const ids = packs.flatMap(p=>[resolve(p.credits,"INR"),resolve(p.credits,"USD")]);
  return packs.map(p=>{
    const id = resolve(p.credits, currency);
    const productId = env.DODO_MODE === "live" && id !== livePacks[currency][p.credits] ? undefined : id;
    const ready = enabled && !!productId && ids.filter(id=>id===productId).length===1;
    return {productId, offer:{id:p.id,label:p.label,note:p.note,credits:p.credits,currency,price:p[currency],priceInr:p.INR,ready}};
  });
}
