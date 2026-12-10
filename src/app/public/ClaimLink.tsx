/**
 * A one-time claim link (/claim/:token, and production's
 * /claim/conference/:token). Organizers send it to a speaker, chair, reviewer
 * or committee member whose record was added by hand, so that record, and its
 * certificates, join the person's ScholarVault account.
 *
 * The page says what is waiting before asking anyone to sign in, asks for the
 * invited email by name (masked), and changes nothing until one tap. The seven
 * results match production's: claimed, already_claimed, wrong_email, expired,
 * revoked, needs_review, invalid.
 */
import { useState, type ReactNode } from "react";
import { Link, useParams } from "@tanstack/react-router";
import { ArrowRight, Award, BadgeCheck, CircleSlash, Clock3, Link2, Link2Off, LoaderCircle, MailWarning, ShieldAlert, UserRoundCheck } from "lucide-react";
import { AuthCard } from "@/components/hairline/auth-card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useDemo } from "@/app/demo";
import { useViewer } from "@/app/conference/viewer";
import { maskEmail } from "./PaperPassport";
import { PublicFrame } from "./PublicFrame";
import { usePageState } from "./preview";
import { credentialUrl } from "./records";

type Outcome = "claimed" | "already_claimed" | "wrong_email" | "expired" | "revoked" | "needs_review" | "invalid";
const STATES = {
  page: "claim",
  label: "What happens on the tap",
  options: [
    { value: "claimed", label: "Connected" },
    { value: "already_claimed", label: "Already yours" },
    { value: "wrong_email", label: "Signed in with another email" },
    { value: "needs_review", label: "Identity conflict" },
    { value: "expired", label: "Link expired" },
    { value: "revoked", label: "Link withdrawn" },
    { value: "invalid", label: "Link not recognised" },
  ],
};
/** Known before anyone signs in: the link itself is dead. */
const DEAD = new Set<Outcome>(["expired", "revoked", "invalid"]);

/** Sample invitation: every token opens this one. */
const INVITE = {
  email: "shyam@example.edu",
  name: "Shyam R",
  role: "Session chair",
  edition: "ICDS 2026",
  series: "International Conference on Data Systems",
  organizer: "ICDS organizers",
  sentOn: "4 Dec 2026",
  expiresOn: "11 Dec 2026",
  certificates: [{ number: "SVC-ICDS26-000203", kind: "Certificate of session chairing" }],
};

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function ClaimLink() {
  const { token } = useParams({ strict: false }) as { token?: string };
  const [demo] = useDemo();
  const v = useViewer();
  const [previewed] = usePageState<Outcome>("claim", "claimed");
  const outcome: Outcome = !token || !demo ? "invalid" : previewed;
  const [signedHere, setSignedHere] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Outcome | null>(null);
  const signedIn = v.signedIn || signedHere;
  const email = v.signedIn ? v.email : INVITE.email;

  if (DEAD.has(outcome)) return <Frame>{<Result outcome={outcome} email={email} />}</Frame>;
  if (result) return <Frame>{<Result outcome={result} email={email} onRetry={() => setResult(null)} />}</Frame>;

  return (
    <Frame>
      <div className="flex flex-col gap-5">
        <div className="text-center">
          <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-brand-wash text-brand-ink">
            <Link2 className="size-5" />
          </span>
          <h1 className="mt-4 text-xl font-semibold tracking-tight">
            {INVITE.organizer} added you to {INVITE.edition}
          </h1>
          <p className="mt-1 text-[13px] text-ink-2">Connect this record to your ScholarVault account, and what's below moves there. Nothing changes until you tap Connect.</p>
        </div>

        <section className="rounded-2xl border border-line bg-surface p-4 shadow-card">
          <dl className="grid grid-cols-[96px_1fr] gap-y-2 text-xs">
            <dt className="text-ink-3">Name</dt>
            <dd className="text-ink">{INVITE.name}</dd>
            <dt className="text-ink-3">Role</dt>
            <dd className="text-ink">
              {INVITE.role}, {INVITE.edition}
            </dd>
            <dt className="text-ink-3">Invited email</dt>
            <dd className="num text-ink">{maskEmail(INVITE.email)}</dd>
            <dt className="text-ink-3">Link works until</dt>
            <dd className="text-ink">{INVITE.expiresOn}, once</dd>
          </dl>
          <div className="mt-3 border-t border-line pt-3">
            <p className="text-[11px] font-medium text-ink-3">Waiting for you</p>
            {INVITE.certificates.map((c) => (
              <p key={c.number} className="mt-1.5 flex items-center gap-2 text-[13px] text-ink">
                <Award className="size-4 text-ink-3" /> {c.kind} <span className="num ml-auto text-[11px] text-ink-3">{c.number}</span>
              </p>
            ))}
          </div>
          <p className="mt-3 text-[10px] text-ink-3">Sample invitation. Nothing here is connected to a real account.</p>
        </section>

        {signedIn ? (
          <div className="flex flex-col gap-2">
            <p className="flex items-center gap-2 rounded-xl bg-sunken px-3 py-2 text-xs text-ink-2">
              <UserRoundCheck className="size-4 text-ink-3" /> Signed in as <span className="num text-ink">{email}</span>
            </p>
            <Button
              className="w-full"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                await wait(900);
                setBusy(false);
                setResult(outcome);
              }}
            >
              {busy ? <LoaderCircle className="animate-spin" /> : <BadgeCheck />} {busy ? "Connecting" : "Connect to my account"}
            </Button>
          </div>
        ) : (
          <AuthCard
            mode="sign-in"
            defaultEmail=""
            copy={{ email: { title: "Sign in with the invited email", description: `Use ${maskEmail(INVITE.email)}. New to ScholarVault? The same step makes your account.` } }}
            onEmail={async () => {
              await wait(600);
              return "code" as const;
            }}
            onCode={async () => {
              await wait(700);
            }}
            onResend={async () => {
              await wait(400);
            }}
            onSuccess={() => setSignedHere(true)}
            codeLength={6}
            resendAfter={30}
          />
        )}
      </div>
    </Frame>
  );
}

function Frame({ children }: { children: ReactNode }) {
  return (
    <PublicFrame width="sm" states={STATES}>
      {children}
    </PublicFrame>
  );
}

const LOOK: Record<Outcome, { icon: ReactNode; tone: "ok" | "warn" | "bad"; title: string; line: (email: string) => string }> = {
  claimed: { icon: <BadgeCheck />, tone: "ok", title: "Connected to your account", line: () => `Your ${INVITE.role.toLowerCase()} record for ${INVITE.edition} and its certificate are now in your account. The link is used up.` },
  already_claimed: { icon: <BadgeCheck />, tone: "ok", title: "This is already yours", line: () => "This record was connected to your account before. Nothing changed." },
  wrong_email: { icon: <MailWarning />, tone: "warn", title: "You're signed in with another email", line: (e) => `You're signed in as ${e}, but this invitation is for ${maskEmail(INVITE.email)}. Nothing changed. Sign in with the invited email, or ask the organizers to correct it.` },
  needs_review: { icon: <ShieldAlert />, tone: "warn", title: "We stopped to be safe", line: () => "This record already points at a different account, so we didn't connect it. Nothing changed. The organizers have been asked to check who it belongs to." },
  expired: { icon: <Clock3 />, tone: "warn", title: "This link has expired", line: () => `Claim links work for a week. Ask the ${INVITE.organizer} for a fresh one; your record is safe.` },
  revoked: { icon: <CircleSlash />, tone: "bad", title: "This link was withdrawn", line: () => "The organizers withdrew this invitation. If you still need the record, write to them." },
  invalid: { icon: <Link2Off />, tone: "bad", title: "We don't recognise this link", line: () => "Part of it may have been cut off when it was copied. Open it again from the email, or ask the organizers for a new one." },
};

function Result({ outcome, email, onRetry }: { outcome: Outcome; email: string; onRetry?: () => void }) {
  const look = LOOK[outcome];
  const wash = { ok: "bg-ok-wash text-ok", warn: "bg-warn-wash text-warn", bad: "bg-bad-wash text-bad" }[look.tone];
  const good = outcome === "claimed" || outcome === "already_claimed";
  return (
    <div className="mt-6 flex flex-col items-center gap-3 rounded-2xl border border-line bg-surface p-6 text-center shadow-card">
      <span className={cn("grid size-12 place-items-center rounded-2xl [&_svg]:size-5", wash)}>{look.icon}</span>
      <h1 className="text-lg font-semibold tracking-tight">{look.title}</h1>
      <p className="text-[13px] leading-relaxed text-ink-2">{look.line(email)}</p>
      <div className="flex w-full flex-col gap-2">
        {good ? (
          <>
            <Button className="w-full" render={<Link to="/v/$number" params={{ number: INVITE.certificates[0].number }} />}>
              See the certificate <ArrowRight />
            </Button>
            <Button variant="ghost" className="w-full" render={<Link to="/" />}>
              Go to my dashboard
            </Button>
          </>
        ) : outcome === "wrong_email" ? (
          <Button variant="outline" className="w-full" onClick={onRetry}>
            Use a different account
          </Button>
        ) : (
          <Button variant="outline" className="w-full" render={<a href={`mailto:?subject=${encodeURIComponent(`${INVITE.edition} claim link`)}`} />}>
            Write to the organizers
          </Button>
        )}
      </div>
      <p className="num text-[10px] text-ink-3">{credentialUrl(INVITE.certificates[0].number)}</p>
    </div>
  );
}
