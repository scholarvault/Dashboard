/**
 * Invite a colleague (user menu → Invite a colleague). Sample.
 *
 *   code      under a gold scratch card the first time; after that the code
 *             decodes in place (cipher text) each time the page opens
 *   share     copy the code or the message, or open WhatsApp, email or
 *             LinkedIn with it filled in (nothing is sent from here)
 *   invites   each invite on a four-step track: joined, verified email, sent
 *             a paper, 50 credits each
 *   apply     "Were you invited?" checks a code the way production does
 *
 * Rules and data: src/app/refer/refer.ts.
 */
import { useRef, useState } from "react";
import { motion } from "motion/react";
import { BriefcaseBusiness, Check, Gift, Mail, MessageCircle, RotateCcw, Sparkles, Ticket } from "lucide-react";
import { CopyButton } from "@/components/hairline/copy-button";
import { Input as HInput } from "@/components/hairline/input";
import { toast } from "@/components/hairline/toast-stack";
import { CipherText, type CipherTextHandle } from "@/components/fx/cipher-text";
import { ScratchCard } from "@/components/fx/scratch-card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useDemo } from "@/app/demo";
import { applyCode, coverAgain, markRevealed, MY_CODE, REWARD, SAMPLE_INVITES, STAGES, stageIndex, useRefer, type Invite } from "@/app/refer/refer";

const fmt = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

export function ReferPage() {
  const [demo] = useDemo();
  const s = useRefer();
  const cipher = useRef<CipherTextHandle>(null);
  const invites = demo ? SAMPLE_INVITES : [];
  const earned = invites.filter((i) => i.stage === "rewarded").length * REWARD;
  const waiting = invites.filter((i) => i.stage !== "rewarded").length;
  const join = `${typeof location !== "undefined" ? location.origin : ""}/join`;
  const message = `I keep my conference papers, certificates and checks on ScholarVault. Sign up with my invite code ${MY_CODE}: once you've verified your email and sent your first conference paper, we both get ${REWARD} credits. ${join}`;

  if (!demo)
    return (
      <div className="mx-auto flex max-w-md flex-col items-center rounded-2xl border border-dashed border-line px-6 py-14 text-center">
        <Gift className="size-5 text-ink-3" />
        <p className="mt-2 text-[14px] font-semibold text-ink">Your invite code appears here</p>
        <p className="mt-1 text-[12.5px] text-ink-3">It's made from your account once real data is on. Turn on sample data to try the page.</p>
      </div>
    );

  const Code = (
    <div className="flex flex-col items-center justify-center gap-1.5 px-5 py-7 text-center">
      <span className="text-[10.5px] font-medium uppercase tracking-[.16em] text-[#f4efe4]/55">Your invite code</span>
      <CipherText ref={cipher} text={MY_CODE} trigger={s.revealed ? "view" : "manual"} from="scrambled" duration={1.3} scramble={0.5} className="font-mono text-[clamp(24px,8vw,32px)] font-semibold tracking-[.08em] text-[#f4efe4]" />
      <span className="text-[11.5px] text-[#f4efe4]/60">{REWARD} credits each, once they send their first paper</span>
    </div>
  );

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="flex min-w-0 flex-col gap-4">
        {/* The code */}
        <section className="overflow-hidden rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5">
          <div className="flex flex-col gap-5 md:flex-row md:items-center">
            <div className="w-full md:max-w-[360px]">
              {s.revealed ? (
                <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="rounded-[18px] bg-[#1b1a17] shadow-[0_18px_40px_-18px_rgba(27,26,23,.55)] ring-1 ring-black/10">
                  {Code}
                </motion.div>
              ) : (
                <ScratchCard
                  finish="gold"
                  label="Scratch for your code"
                  onReveal={() => {
                    cipher.current?.replay();
                    window.setTimeout(markRevealed, 1400);
                  }}
                >
                  {Code}
                </ScratchCard>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <span className="inline-flex items-center gap-1 rounded-full bg-sunken px-2 py-0.5 text-[10.5px] font-medium text-ink-3">
                <Sparkles className="size-3" /> Sample
              </span>
              <h2 className="mt-2 text-[19px] font-semibold tracking-tight text-ink">Invite a colleague, both of you get {REWARD} credits</h2>
              <p className="mt-1 text-[12.5px] leading-relaxed text-ink-2">
                Credits pay for checks and AI tools beyond your included usage. They arrive once the person you invited has verified their email <b className="font-medium text-ink">and</b> sent their first conference paper, so an empty sign-up earns nothing.
              </p>
              {s.revealed && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <CopyButton text={MY_CODE} label="Copy code" variant="outline" showLabel />
                  <CopyButton text={message} label="Copy message" variant="outline" showLabel />
                  <button type="button" onClick={() => cipher.current?.replay()} className="inline-flex items-center gap-1 text-[11.5px] font-medium text-ink-3 hover:text-ink">
                    <RotateCcw className="size-3" /> Decode again
                  </button>
                  <button type="button" onClick={coverAgain} className="inline-flex items-center gap-1 text-[11.5px] font-medium text-ink-3 hover:text-ink">
                    <Sparkles className="size-3" /> Scratch again
                  </button>
                </div>
              )}
            </div>
          </div>
          {s.revealed && (
            <div className="mt-4 grid grid-cols-3 gap-2 border-t border-line pt-4">
              <Share href={`https://wa.me/?text=${encodeURIComponent(message)}`} icon={MessageCircle} label="WhatsApp" />
              <Share href={`mailto:?subject=${encodeURIComponent("Join me on ScholarVault")}&body=${encodeURIComponent(message)}`} icon={Mail} label="Email" />
              <Share href={`https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(message)}`} icon={BriefcaseBusiness} label="LinkedIn" />
            </div>
          )}
        </section>

        {/* Invites */}
        <section className="rounded-2xl border border-line bg-surface shadow-card">
          <div className="flex items-center justify-between gap-2 border-b border-line p-4">
            <div>
              <h2 className="text-[15px] font-semibold text-ink">People you invited</h2>
              <p className="text-[11.5px] text-ink-3">Sample invites. Names stay private until they say otherwise.</p>
            </div>
            <div className="flex shrink-0 gap-4 text-right">
              <Stat n={earned} label="credits earned" />
              <Stat n={waiting} label="on their way" />
            </div>
          </div>
          <ul className="divide-y divide-line">
            {invites.map((i) => (
              <InviteRow key={i.id} i={i} />
            ))}
          </ul>
        </section>
      </div>

      {/* Right column */}
      <div className="flex flex-col gap-4">
        <ApplyCode />
        <section className="rounded-2xl border border-line bg-surface p-4 shadow-card">
          <h2 className="text-[13px] font-semibold text-ink">The rules</h2>
          <ul className="mt-2 flex flex-col gap-1.5 text-[12px] leading-relaxed text-ink-2">
            {[
              "One code each. It never changes.",
              "You can't use your own code, and each account can use one code once.",
              `The ${REWARD} credits arrive for both of you when the person you invited has verified their email and sent a conference paper.`,
              "Credits from invites are promotional: they pay for usage, not for Gold or conference fees.",
            ].map((r) => (
              <li key={r} className="flex gap-2">
                <Check className="mt-0.5 size-3.5 shrink-0 text-ok" />
                {r}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

function Stat({ n, label }: { n: number; label: string }) {
  return (
    <span>
      <span className="num block text-[17px] font-semibold leading-none text-ink">{n}</span>
      <span className="text-[10.5px] text-ink-3">{label}</span>
    </span>
  );
}

function Share({ href, icon: Icon, label }: { href: string; icon: typeof Mail; label: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="flex flex-col items-center gap-1 rounded-xl border border-line py-2.5 text-[11.5px] font-medium text-ink-2 transition-colors hover:bg-sunken hover:text-ink">
      <Icon className="size-4" /> {label}
    </a>
  );
}

function InviteRow({ i }: { i: Invite }) {
  const at = stageIndex(i.stage);
  const next = STAGES[at + 1];
  return (
    <li className="px-4 py-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className="min-w-0 truncate text-[13px] font-medium text-ink">{i.who}</p>
        <span className="shrink-0 text-[11px] text-ink-3">joined {fmt(i.joined)}</span>
      </div>
      <ol className="mt-2 grid grid-cols-4 gap-1" aria-label={`Where this invite stands: ${STAGES[at].label}`}>
        {STAGES.map((st, n) => (
          <li key={st.id} className="flex flex-col gap-1">
            <span className={cn("h-1.5 rounded-full", n <= at ? (i.stage === "rewarded" ? "bg-ok" : "bg-ink") : "bg-sunken")} />
            <span className={cn("hidden text-[10px] leading-tight sm:block", n <= at ? "text-ink-2" : "text-ink-3")}>{st.label}</span>
          </li>
        ))}
      </ol>
      <p className={cn("mt-1.5 text-[11.5px]", i.stage === "rewarded" ? "text-ok" : "text-ink-3")}>
        {i.stage === "rewarded" ? `Done: ${REWARD} credits each, added on both accounts.` : `Waiting for them to ${next.id === "verified" ? "verify their email" : "send their first conference paper"}.`}
      </p>
    </li>
  );
}

function ApplyCode() {
  const s = useRefer();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <section className="rounded-2xl border border-line bg-surface p-4 shadow-card">
      <h2 className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
        <Ticket className="size-4 text-ink-3" /> Were you invited?
      </h2>
      {s.applied ? (
        <p className="mt-2 rounded-xl bg-ok-wash px-3 py-2.5 text-[12px] leading-relaxed text-ok">
          <b className="font-mono font-medium">{s.applied}</b> is linked. You both get {REWARD} credits once you've verified your email and sent your first conference paper.
        </p>
      ) : (
        <form
          className="mt-2 flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const err = applyCode(code);
            setError(err);
            if (!err) toast.success("Invite code linked", { description: `${REWARD} credits each, after your first conference paper.` });
          }}
        >
          <p className="text-[11.5px] text-ink-3">Enter the code a colleague sent you. You can do this once.</p>
          <HInput
            value={code}
            onValueChange={(v) => {
              setCode(v.toUpperCase());
              setError(null);
            }}
            placeholder="SV-AB23CD45"
            aria-label="Invite code"
            maxLength={11}
            inputClassName="font-mono tracking-[.08em]"
            error={error ?? undefined}
            clearable
          />
          <Button type="submit" size="sm" variant="outline" disabled={code.trim().length < 11}>
            Link this code
          </Button>
          <p className="text-[10.5px] text-ink-3">Sample: any well-formed code links here. With real data on, it must belong to a researcher.</p>
        </form>
      )}
    </section>
  );
}
