import { Globe2, Landmark } from "lucide-react";
import type { ComboboxOption } from "@/components/hairline/combobox";
import { CountryField } from "@/app/public/fields";
import { billingForCountry, billingMethodText } from "./registration-billing-country";

/** One global country picker; the supported payment route follows the confirmed country. */
export function RegistrationBillingCountry({ value, onChange, preferUsd = false, onCurrencyChange }: { value: ComboboxOption | null; onChange: (country: ComboboxOption | null) => void; preferUsd?: boolean; onCurrencyChange?: (usd: boolean) => void }) {
  const billing = billingForCountry(value?.value, preferUsd);
  const info = billingMethodText(billing);
  const Icon = billing === "INR" ? Landmark : Globe2;
  return <div className="flex min-w-0 flex-col gap-2">
    <div className="text-[13px] font-medium text-ink">Billing country</div>
    <CountryField value={value} onChange={onChange} />
    {value?.value === "MY" && onCurrencyChange && <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1 text-xs font-medium text-ink-2">Payment currency</legend>
      <div className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-sunken p-1">
        {[{ usd: false, label: "MYR · Ringgit" }, { usd: true, label: "USD · Dollars" }].map(option => <button key={option.label} type="button" aria-pressed={preferUsd === option.usd} onClick={() => onCurrencyChange(option.usd)} className={`min-h-10 rounded-lg px-2 py-2 text-xs font-medium outline-offset-2 ${preferUsd === option.usd ? "bg-surface text-ink shadow-sm ring-1 ring-line" : "text-ink-2 hover:text-ink"}`}>{option.label}</button>)}
      </div>
    </fieldset>}
    {value ? <div className="flex min-w-0 items-start gap-2 rounded-xl border border-line bg-sunken/60 px-3 py-2.5" aria-live="polite">
      <Icon className="mt-0.5 size-4 shrink-0 text-brand"/>
      <div className="min-w-0">
        <p className="text-xs font-semibold text-ink">{info.title}</p>
        <p className="mt-0.5 text-[11px] leading-relaxed text-ink-3">{info.detail}</p>
      </div>
    </div> : <p className="text-xs text-ink-3">Choose the country where you will pay. We’ll show the available conference fees and payment method.</p>}
  </div>;
}
