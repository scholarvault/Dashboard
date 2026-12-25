import type { CreditPack } from "../api";

export function packPrice(pack: CreditPack, perCredit = false) {
  const usd = pack.currency === "USD";
  const value = (pack.price ?? pack.priceInr) / (perCredit ? pack.credits : 1);
  return (usd ? "$" : "₹") + (perCredit ? value.toFixed(usd ? 3 : 2) : usd ? value.toFixed(2) : value.toLocaleString("en-IN"));
}

export const packOrder = ({id,credits,price,currency}:CreditPack) => ({pack:id,credits,price,currency,requestId:crypto.randomUUID()});
