/**
 * Form fields shared by the public flows (submit, register, apply), built on
 * Hairline's inputs: an email that proves itself with a 6-digit code, a phone
 * with its country, and institution and country pickers.
 *
 * Institutions: a short sample list here; the live field searches ROR, as
 * production does. Nothing typed here leaves the device in this build.
 */
import { useState } from "react";
import { BadgeCheck, Pencil } from "lucide-react";
import { Combobox, type ComboboxOption } from "@/components/hairline/combobox";
import { COUNTRY_OPTIONS, countryOption } from "@/app/countries";
import { PhoneInput } from "@/components/hairline/phone-input";
import { VerifyCode } from "@/components/hairline/verify-code";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export type PhoneState = { e164: string; digits: string; country: string; valid: boolean };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Email, then a 6-digit code to prove it, before anything is sent. Replaces production's "confirm by link later". */
export function EmailWithCode({ email, onEmail, verified, onVerified }: { email: string; onEmail: (e: string) => void; verified: boolean; onVerified: (v: boolean) => void }) {
  const [step, setStep] = useState<"type" | "code">("type");
  if (verified)
    return (
      <div className="flex items-center gap-2 rounded-xl border border-ok/30 bg-ok-wash/50 px-3 py-2.5">
        <BadgeCheck className="size-4 shrink-0 text-ok" />
        <span className="min-w-0 flex-1 truncate text-[13px] text-ink">{email}</span>
        <span className="text-[11px] font-medium text-ok">Confirmed</span>
        <Button type="button" size="icon-xs" variant="ghost" aria-label="Use a different email" onClick={() => (onVerified(false), setStep("type"))}>
          <Pencil />
        </Button>
      </div>
    );
  if (step === "code")
    return (
      <div className="flex flex-col items-center gap-1.5">
        <VerifyCode
          destination={email}
          channel="email"
          name="Coo"
          autoFocus
          onChangeDestination={() => setStep("type")}
          onVerify={async () => {
            await wait(600);
            onVerified(true);
            return true;
          }}
          onResend={async () => {
            await wait(400);
            return { retryAfter: 30 };
          }}
        />
        <p className="text-[11px] text-ink-3">Sample: no email is sent; any 6 digits work.</p>
      </div>
    );
  return (
    <div className="flex flex-col gap-1">
      <div className="flex gap-2">
        <Input type="email" value={email} onChange={(x) => onEmail(x.target.value.trim())} placeholder="you@university.edu" autoComplete="email" aria-label="Your email" />
        <Button type="button" disabled={!EMAIL.test(email)} onClick={() => setStep("code")}>
          Send code
        </Button>
      </div>
      <span className="text-[11px] text-ink-3">We send a 6-digit code to prove it's yours. Decisions and your paper's page link go here. No account needed.</span>
    </div>
  );
}

export function PhoneField({ value, onChange, country = "IN" }: { value: PhoneState | null; onChange: (p: PhoneState) => void; country?: string }) {
  return (
    <PhoneInput
      label="WhatsApp number"
      defaultCountry={country}
      value={value?.e164 || undefined}
      onChange={(p) => onChange({ e164: p.e164, digits: p.digits, country: p.country, valid: p.valid })}
    />
  );
}

/** Indian mobile numbers start 6 to 9. */
export function phoneProblem(p: PhoneState | null): string | undefined {
  if (!p || !p.digits) return "Add a WhatsApp number for conference-day updates.";
  if (!p.valid) return "That number looks incomplete for its country.";
  if (p.country === "IN" && !/^[6-9]/.test(p.digits)) return "Indian mobile numbers start with 6, 7, 8 or 9.";
}

const INSTITUTIONS: ComboboxOption[] = [
  { value: "iisc", label: "Indian Institute of Science", description: "Bengaluru, India" },
  { value: "iitb", label: "Indian Institute of Technology Bombay", description: "Mumbai, India" },
  { value: "iitm", label: "Indian Institute of Technology Madras", description: "Chennai, India" },
  { value: "du", label: "University of Delhi", description: "Delhi, India" },
  { value: "anna", label: "Anna University", description: "Chennai, India" },
  { value: "jnu", label: "Jawaharlal Nehru University", description: "New Delhi, India" },
  { value: "hcu", label: "University of Hyderabad", description: "Hyderabad, India" },
  { value: "amrita", label: "Amrita Vishwa Vidyapeetham", description: "Coimbatore, India" },
  { value: "vit", label: "Vellore Institute of Technology", description: "Vellore, India" },
  { value: "nus", label: "National University of Singapore", description: "Singapore" },
];

export function InstitutionField({ value, onChange }: { value: ComboboxOption | null; onChange: (o: ComboboxOption | null) => void }) {
  return (
    <Combobox
      label="Institution"
      placeholder="Search your university or company"
      searchPlaceholder="Type to search"
      value={value}
      onValueChange={onChange}
      search={async (q, { signal }) => {
        await wait(180);
        if (signal.aborted) return [];
        const k = q.trim().toLowerCase();
        return k ? INSTITUTIONS.filter((i) => i.label.toLowerCase().includes(k) || i.description?.toLowerCase().includes(k)) : INSTITUTIONS.slice(0, 6);
      }}
      onCreate={(q) => ({ value: `new:${q}`, label: q.trim(), description: "Added by you" })}
      createLabel={(q) => `Use “${q}”`}
      emptyMessage={(q) => `No match for “${q}”. Add it as typed.`}
    />
  );
}

export function CountryField({ value, onChange }: { value: ComboboxOption | null; onChange: (o: ComboboxOption | null) => void }) {
  return <Combobox label="Country" placeholder="Choose a country" value={value} onValueChange={onChange} options={COUNTRY_OPTIONS} emptyMessage={() => "No matching country. Try a name or two-letter code."} />;
}

export function CountryNameField({ value, onChange }: { value: string; onChange: (name: string) => void }) {
  const option = countryOption(value);
  return (
    <div className="min-w-0">
      <CountryField value={option} onChange={(next) => onChange(next?.label ?? "")} />
      {value && !option && <p className="mt-1 text-xs text-ink-2">Choose a country to replace the unrecognized entry.</p>}
    </div>
  );
}

/** Country from the browser's time zone, as production does: a guess the person can change. */
export function guessCountry(): ComboboxOption | null {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const iso = /Asia\/(Kolkata|Calcutta)/.test(tz) ? "IN" : /Asia\/Singapore/.test(tz) ? "SG" : /Europe\/London/.test(tz) ? "GB" : null;
  return COUNTRY_OPTIONS.find((c) => c.value === iso) ?? null;
}
