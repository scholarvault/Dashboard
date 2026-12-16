/**
 * The invite link's page (/i/:code, 16 Dec 2026): what someone sees when a colleague shares their invite.
 * Who invited them (first name only), what they both get and when, and one button: Continue with email. That signs
 * them in if they have an account or creates one (and onboards them); the code is kept on this device and applied
 * after sign-in (pending-invite.ts), so nobody types it. An unknown code says so and still offers sign-up.
 *
 * Parts: PublicFrame, own invite card (Motion), coss Button, Hairline copy-button.
 */
import { useEffect } from "react";
import { useNavigate, useParams } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { motion, useReducedMotion } from "motion/react";
import { ArrowRight, BadgeCheck, FileUp, Gift, Mail, TicketX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/hairline/copy-button";
import { PublicFrame } from "@/app/public/PublicFrame";
import { INVITE_RE, savePendingInvite } from "./pending-invite";

type Lookup = { valid: boolean; inviter: string | null; reward: number };

export function InviteLanding() {
  const { code: raw } = useParams({ strict: false }) as { code: string };
  const code = String(raw ?? "").trim().toUpperCase();
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const q = useQuery({
    queryKey: ["invite", code],
    enabled: INVITE_RE.test(code),
    queryFn: async () => (await (await fetch(`/api/public/invite/${encodeURIComponent(code)}`)).json()) as Lookup,
  });
  const ok = q.data?.valid;
  const who = q.data?.inviter ?? "A colleague";
  const reward = q.data?.reward ?? 50;
  // Keep the code as soon as it checks out, so even a sign-up started elsewhere picks it up.
  useEffect(() => {
    if (ok) savePendingInvite(code, q.data?.inviter ?? null);
  }, [ok]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = () => navigate({ to: "/sign-in" });

  return (
    <PublicFrame width="sm">
      <motion.section
        initial={reduce ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="overflow-hidden rounded-3xl border border-line bg-surface shadow-card"
      >
        {q.isLoading ? (
          <div className="h-80 animate-pulse bg-sunken/60" aria-busy="true" />
        ) : ok ? (
          <>
            <div className="relative bg-[#1b1a17] px-6 pb-6 pt-7 text-[#f4efe4]">
              <div aria-hidden className="pointer-events-none absolute -right-10 -top-16 size-48 rounded-full bg-brand/30 blur-3xl" />
              <span className="grid size-12 place-items-center rounded-2xl bg-[#f4efe4]/10 text-lg font-semibold">{who.slice(0, 1).toUpperCase()}</span>
              <p className="mt-4 text-[13px] text-[#f4efe4]/70">You're invited</p>
              <h1 className="mt-0.5 text-[22px] font-semibold leading-snug tracking-tight">{who} invited you to ScholarVault</h1>
              <p className="mt-2 text-[13px] leading-relaxed text-[#f4efe4]/75">Check conferences before you submit, track every paper to its certificate, and ask AI that cites its sources.</p>
              <span className="mt-4 inline-flex items-center gap-2 rounded-full bg-brand/90 px-3 py-1 text-[12px] font-semibold text-[#1b1a17]">
                <Gift className="size-3.5" /> {reward} credits each, for you and {who}
              </span>
            </div>
            <div className="flex flex-col gap-4 p-6">
              <ol className="flex flex-col gap-3">
                {[
                  { icon: <Mail />, t: "Continue with your email", d: "Signs you in if you already have an account, or creates one in a minute." },
                  { icon: <BadgeCheck />, t: "Verify your email", d: "The code from the link is applied for you. Nothing to type." },
                  { icon: <FileUp />, t: "Send your first conference paper", d: `Then ${reward} credits land on both accounts.` },
                ].map((s, i) => (
                  <li key={s.t} className="flex gap-3">
                    <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-sunken text-ink-2 [&_svg]:size-4">{s.icon}</span>
                    <span className="min-w-0">
                      <span className="block text-[13px] font-semibold text-ink">
                        {i + 1}. {s.t}
                      </span>
                      <span className="block text-[12px] leading-relaxed text-ink-3">{s.d}</span>
                    </span>
                  </li>
                ))}
              </ol>
              <Button size="lg" className="w-full" onClick={go}>
                Continue with email <ArrowRight />
              </Button>
              <div className="flex items-center justify-between gap-2 rounded-xl bg-sunken/70 px-3 py-2 text-[11.5px] text-ink-3">
                <span>
                  Invite code <b className="num font-semibold text-ink">{code}</b>
                </span>
                <CopyButton text={code} label="Copy invite code" size="sm" variant="ghost" />
              </div>
              <p className="text-center text-[11px] leading-relaxed text-ink-3">Invites are for new accounts and work within 14 days of joining. Each account can use one invite.</p>
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
            <span className="grid size-12 place-items-center rounded-2xl bg-sunken text-ink-3">
              <TicketX className="size-5" />
            </span>
            <h1 className="text-[18px] font-semibold text-ink">This invite link doesn't work</h1>
            <p className="max-w-xs text-[12.5px] leading-relaxed text-ink-3">The code {code ? <b className="num text-ink-2">{code}</b> : null} isn't one we know. Ask your colleague to send their link again, or join without one.</p>
            <Button className="mt-2" onClick={go}>
              Continue with email <ArrowRight />
            </Button>
          </div>
        )}
      </motion.section>
    </PublicFrame>
  );
}
