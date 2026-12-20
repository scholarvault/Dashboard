import { Crown, ChevronRight } from "lucide-react";
import { useMe } from "@/app/api";
import { GOLD_PRICES, openGold } from "@/app/billing/gold";

export function GoldChoice({ close, disabled = false }: { close?: () => void; disabled?: boolean }) {
  const me = useMe().data;
  if (!me || ["gold", "institution"].includes(me.plan?.trim().toLowerCase() ?? "")) return null;
  const currency = me.currency === "USD" ? "USD" : "INR";
  const prefix = currency === "USD" ? "$" : "₹";
  const price = GOLD_PRICES[currency];
  const monthly = me.goldCheckout?.[currency]?.monthly === true;
  const yearly = me.goldCheckout?.[currency]?.yearly === true;
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => {
        close?.();
        openGold(undefined, currency);
      }}
      className="flex w-full items-center gap-2.5 rounded-xl bg-[#211f1b] px-3 py-3 text-left text-[#fffaf0] shadow-sm disabled:opacity-60"
    >
      <Crown className="size-5 shrink-0 text-[#f1d27a]" />
      <span className="min-w-0 flex-1 text-xs">
        <span className="block font-semibold text-[#f1d27a]">ScholarVault Gold</span>
        <span className="mt-1 block">1,000 credits every month</span>
        {(monthly || yearly) && (
          <span className="mt-1 block text-[11px] text-[#ded7c9]">
            Renews at {prefix}
            {monthly ? price.monthly : price.yearly}/{monthly ? "month" : "year"}
          </span>
        )}
      </span>
      <span className="inline-flex items-center rounded-full bg-[#f1d27a] px-2 py-1.5 text-xs font-semibold text-[#211f1b]">
        See Gold
        <ChevronRight className="size-3.5" />
      </span>
    </button>
  );
}
