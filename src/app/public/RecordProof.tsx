/**
 * The parts every public record shares (16 Dec 2026): the certificate check (/v/:number) and the acceptance record
 * (/p/:reference, where every acceptance QR lands). Built for the person checking: a university officer, an
 * employer, a visa desk. Every fact comes from Supabase through worker/records.ts; nothing here is typed in.
 *
 *   ProofBanner     the verdict, checked against the registry just now (own animated seal; Magic UI BorderBeam while
 *                   valid; fx CipherText decodes the reference once)
 *   EventFacts      the conference: full name, the kind of event ("International Virtual Conference"), date, place,
 *                   organizer, participant countries, and a line that the record stays valid after the event
 *   ProceedingsCard ISBN and DOI with copy buttons and the DOI link (Hairline copy-button)
 *   ProofChain      how it got here, as Hairline Steps (vertical)
 *   ShareProof      the same link as the QR (Hairline live-qr, copy-button), print
 */
import { useEffect, useState, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { BookOpenCheck, Building2, CalendarDays, ExternalLink, Globe2, MapPin, Printer, ShieldAlert, ShieldCheck, Users } from "lucide-react";
import { CopyButton } from "@/components/hairline/copy-button";
import { LiveQR } from "@/components/hairline/live-qr";
import { Steps } from "@/components/hairline/steps";
import { BorderBeam } from "@/components/magicui/border-beam";
import { CipherText } from "@/components/fx/cipher-text";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { PublicRecord } from "./records";

export type ProofTone = "valid" | "warn" | "bad";

/** The seal: a ring that closes, then the tick or the cross, drawn once. */
function Seal({ tone }: { tone: ProofTone }) {
  const reduce = useReducedMotion();
  const draw = (delay: number) => (reduce ? { initial: false as const } : { initial: { pathLength: 0 }, animate: { pathLength: 1 }, transition: { duration: 0.55, delay, ease: [0.2, 0.8, 0.2, 1] as const } });
  return (
    <span className={cn("relative grid size-14 shrink-0 place-items-center rounded-full", tone === "valid" ? "bg-ok-wash text-ok" : tone === "warn" ? "bg-warn-wash text-warn" : "bg-bad-wash text-bad")}>
      <svg viewBox="0 0 48 48" className="size-14" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <motion.circle cx="24" cy="24" r="19" strokeWidth="2" {...draw(0)} />
        {tone === "valid" ? <motion.path d="M15.5 24.5l5.5 5.5 11.5-12" strokeWidth="3" {...draw(0.45)} /> : tone === "warn" ? <motion.path d="M24 14v12M24 32.5v.5" strokeWidth="3" {...draw(0.45)} /> : <motion.path d="M17 17l14 14M31 17L17 31" strokeWidth="3" {...draw(0.45)} />}
      </svg>
    </span>
  );
}

export function ProofBanner({ tone, title, line, reference, refLabel, eyebrow }: { eyebrow?: string; tone: ProofTone; title: string; line: ReactNode; reference: string; refLabel: string }) {
  // The moment of this check, in the visitor's own time: what "verified" means here is "the registry said so now".
  const [now] = useState(() => new Date());
  const at = now.toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
  return (
    <section role="status" className={cn("relative overflow-hidden rounded-3xl border bg-surface p-5 shadow-card sm:p-6", tone === "valid" ? "border-ok/25" : tone === "warn" ? "border-warn/30" : "border-bad/30")}>
      {tone === "valid" && <BorderBeam size={120} duration={9} colorFrom="var(--color-ok, #15803d)" colorTo="var(--color-brand, #b7791f)" borderWidth={1.5} />}
      <div className="flex items-start gap-4">
        <Seal tone={tone} />
        <div className="min-w-0 flex-1">
          <p className={cn("text-[11px] font-semibold uppercase tracking-[0.14em]", tone === "valid" ? "text-ok" : tone === "warn" ? "text-warn" : "text-bad")}>{eyebrow ?? (tone === "valid" ? "Verified record" : tone === "warn" ? "Record changed" : "Not valid")}</p>
          <h1 className="mt-1 text-[22px] font-semibold leading-tight tracking-tight text-ink sm:text-2xl">{title}</h1>
          <p className="mt-1.5 text-[13px] leading-relaxed text-ink-2">{line}</p>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-3 text-[11px] text-ink-3">
        <span className="inline-flex items-center gap-1.5">
          {tone === "valid" ? <ShieldCheck className="size-3.5 text-ok" /> : <ShieldAlert className="size-3.5" />} Checked against the ScholarVault registry · {at}
        </span>
        <span className="ml-auto inline-flex items-center gap-1">
          <span className="text-ink-3">{refLabel}</span>
          <CipherText text={reference} trigger="mount" from="scrambled" hover="none" className="num font-medium text-ink" />
          <CopyButton text={reference} label={`Copy ${refLabel.toLowerCase()}`} size="sm" variant="ghost" />
        </span>
      </div>
    </section>
  );
}

const fmt = (d: string | null | undefined) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) : "");

/** One fact in the conference card. */
function Fact({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 items-start gap-2.5">
      <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-sunken text-ink-2 [&_svg]:size-3.5">{icon}</span>
      <div className="min-w-0">
        <p className="text-[11px] text-ink-3">{label}</p>
        <div className="text-[13px] font-medium text-ink">{children}</div>
      </div>
    </div>
  );
}

export function EventFacts({
  name,
  short,
  record,
  dates,
  place,
  organizer,
  over,
  endsAt,
}: {
  name: string;
  short?: string;
  record?: PublicRecord;
  dates: string;
  place?: string;
  organizer?: string;
  over?: boolean;
  endsAt?: string | null;
}) {
  // The place line can already carry the kind of event (it does for SVRIAS 2026); show it once.
  const kind = record?.descriptor;
  const where = (place ?? "").replace(kind ?? "\u0000", "").replace(/^[\s·,–-]+|[\s·,–-]+$/g, "").trim();
  const countries = record?.countries ?? [];
  return (
    <section className="rounded-3xl border border-line bg-surface p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-2">
        {short && <span className="num rounded-full border border-line bg-sunken px-2.5 py-0.5 text-[11px] font-semibold text-ink-2">{short}</span>}
        {kind && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-wash px-2.5 py-0.5 text-[11px] font-semibold text-brand-ink">
            <Globe2 className="size-3.5" /> {kind}
          </span>
        )}
      </div>
      <h2 className="mt-3 text-lg font-semibold leading-snug tracking-tight text-ink sm:text-xl">{name}</h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Fact icon={<CalendarDays />} label={over === false ? "Scheduled for" : "Held"}>
          {dates}
        </Fact>
        {where && (
          <Fact icon={<MapPin />} label="Where">
            {where}
          </Fact>
        )}
        {organizer && (
          <Fact icon={<Building2 />} label="Organised by">
            {organizer}
          </Fact>
        )}
        {countries.length > 0 && (
          <Fact icon={<Users />} label={`Participants from ${countries.length} countries`}>
            <span className="mt-0.5 flex flex-wrap gap-1">
              {countries.map((c) => (
                <span key={c} className="rounded-md bg-sunken px-1.5 py-0.5 text-[11px] font-medium text-ink-2">
                  {c}
                </span>
              ))}
            </span>
          </Fact>
        )}
      </div>
      {over && (
        <p className="mt-4 rounded-xl bg-sunken/70 px-3 py-2 text-[12px] leading-relaxed text-ink-2">
          {record?.afterNote ?? `This conference took place on ${endsAt ? fmt(endsAt) : dates}. This record is permanent and stays valid.`}
        </p>
      )}
    </section>
  );
}

export function ProceedingsCard({ proceedings }: { proceedings: NonNullable<PublicRecord["proceedings"]> }) {
  const doiUrl = proceedings.doi ? `https://doi.org/${proceedings.doi}` : null;
  return (
    <section className="rounded-3xl border border-line bg-surface p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-brand-wash text-brand-ink">
          <BookOpenCheck className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-3">Published proceedings</p>
          <p className="mt-0.5 text-[14px] font-semibold text-ink">{proceedings.title ?? "Conference proceedings"}</p>
          {proceedings.publisher && <p className="text-[12px] text-ink-3">{proceedings.publisher}</p>}
        </div>
      </div>
      <dl className="mt-4 grid gap-2 sm:grid-cols-2">
        {proceedings.isbn && (
          <div className="flex items-center gap-2 rounded-xl bg-sunken/70 px-3 py-2">
            <dt className="text-[11px] text-ink-3">ISBN</dt>
            <dd className="num min-w-0 flex-1 truncate text-[13px] font-medium text-ink">{proceedings.isbn}</dd>
            <CopyButton text={proceedings.isbn} label="Copy ISBN" size="sm" variant="ghost" />
          </div>
        )}
        {proceedings.doi && (
          <div className="flex items-center gap-2 rounded-xl bg-sunken/70 px-3 py-2">
            <dt className="text-[11px] text-ink-3">DOI</dt>
            <dd className="num min-w-0 flex-1 truncate text-[13px] font-medium text-ink">{proceedings.doi}</dd>
            <CopyButton text={proceedings.doi} label="Copy DOI" size="sm" variant="ghost" />
          </div>
        )}
      </dl>
      {doiUrl && (
        <a href={doiUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1 text-[12px] font-medium text-brand-ink hover:underline">
          Open the proceedings <ExternalLink className="size-3" />
        </a>
      )}
    </section>
  );
}

export function ProofChain({ title, steps, current }: { title: string; steps: { label: string; description?: string }[]; current: number }) {
  return (
    <section className="rounded-3xl border border-line bg-surface p-5 sm:p-6">
      <p className="mb-3 text-[13px] font-semibold text-ink">{title}</p>
      <Steps steps={steps} current={current} orientation="vertical" />
    </section>
  );
}

export function ShareProof({ url, label, children, stacked }: { url: string; label: string; children?: ReactNode; stacked?: boolean }) {
  const [origin, setOrigin] = useState(url);
  useEffect(() => setOrigin(url), [url]);
  return (
    <section className={cn("grid gap-4 rounded-3xl border border-line bg-surface p-5 sm:p-6 print:hidden", !stacked && "sm:grid-cols-[auto_1fr]")}>
      <div className="mx-auto rounded-2xl bg-white p-2 shadow-card">
        <LiveQR value={origin} size={128} label={label} />
      </div>
      <div className="flex min-w-0 flex-col gap-2">
        <p className="text-[13px] font-semibold text-ink">Share this proof</p>
        <p className="text-[12px] leading-relaxed text-ink-3">Anyone with this link, or the QR printed on the document, sees this same live record.</p>
        <div className="flex items-center gap-1 rounded-xl bg-sunken px-2.5 py-1.5">
          <span className="num min-w-0 flex-1 truncate text-[11px] text-ink-2">{origin}</span>
          <CopyButton text={origin} label="Copy link" size="sm" variant="ghost" />
        </div>
        <div className="flex flex-wrap gap-2">
          {children}
          <Button size="sm" variant="ghost" onClick={() => print()}>
            <Printer /> Print
          </Button>
        </div>
      </div>
    </section>
  );
}
