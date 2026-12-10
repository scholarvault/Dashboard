/**
 * Where the link in a confirmation or "new link" email lands
 * (/c/:slug/access?token=…, and production's /conference/:slug/access).
 *
 * The page waits for one tap before it uses the token: mail scanners open
 * links on their own, and a one-time link they open is spent before the
 * author ever sees it. After the tap the paper's passport opens, unlocked.
 */
import { useState } from "react";
import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { ArrowRight, Clock3, Link2Off, LoaderCircle, MailCheck, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useDemo } from "@/app/demo";
import { PublicFrame } from "./PublicFrame";
import { usePageState } from "./preview";
import { paperUrl } from "./records";

type State = "ready" | "expired" | "used" | "invalid";
const STATES = {
  page: "access",
  label: "Link state",
  options: [
    { value: "ready", label: "Fresh link" },
    { value: "expired", label: "Expired (over a day old)" },
    { value: "used", label: "Already used" },
    { value: "invalid", label: "Broken or missing token" },
  ],
};

/** Sample: every token opens the newest sample paper. */
const SAMPLE_REFERENCE = "SV-ICDS-261205-7A1";
export const unlockKey = (reference: string) => `sv:unlocked:${reference}`;

export function AccessLink() {
  const { slug } = useParams({ strict: false }) as { slug: string };
  const search = useSearch({ strict: false }) as { token?: string };
  const [demo] = useDemo();
  const [previewed] = usePageState<State>("access", "ready");
  const state: State = !search.token || !demo ? "invalid" : previewed;
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  const confirm = async () => {
    setBusy(true);
    await new Promise((r) => setTimeout(r, 900));
    sessionStorage.setItem(unlockKey(SAMPLE_REFERENCE), "1");
    navigate({ to: "/p/$reference", params: { reference: SAMPLE_REFERENCE } });
  };

  return (
    <PublicFrame width="sm" states={STATES} mark={{ text: "ICDS", name: "ICDS 2027", to: `/c/${slug}` }}>
      {state === "ready" ? (
        <Card icon={<MailCheck />} tone="brand" title="Confirm it's your email" line="One tap confirms the address and opens your paper's page. Nothing is sent or charged.">
          <Button className="w-full" onClick={confirm} disabled={busy}>
            {busy ? <LoaderCircle className="animate-spin" /> : <ShieldCheck />} {busy ? "Confirming" : "Confirm and open my paper"}
          </Button>
          <p className="text-[11px] text-ink-3">Sample: the link is not checked against a server.</p>
        </Card>
      ) : state === "expired" ? (
        <Card icon={<Clock3 />} tone="warn" title="This link has expired" line="Links from our emails work for a day. Your paper is safe; get a fresh code on its page, or find it by its reference.">
          <Retry />
        </Card>
      ) : state === "used" ? (
        <Card icon={<Link2Off />} tone="warn" title="This link was already used" line="Each link opens once, so a forwarded email can't open your paper. If that was you, carry on from the paper's page; if not, nothing was shown to anyone.">
          <Retry />
        </Card>
      ) : (
        <Card icon={<Link2Off />} tone="bad" title="This link isn't complete" line="Part of it may have been cut off when it was copied. Open it again from the email, or find your paper by its reference.">
          <Retry />
        </Card>
      )}
    </PublicFrame>
  );
}

function Retry() {
  return (
    <div className="flex w-full flex-col gap-2">
      <Button className="w-full" render={<Link to="/p/$reference" params={{ reference: SAMPLE_REFERENCE }} />}>
        Go to my paper <ArrowRight />
      </Button>
      <Button variant="ghost" className="w-full" render={<Link to="/p/$reference" params={{ reference: "find" }} />}>
        Find a paper by reference
      </Button>
    </div>
  );
}

function Card({ icon, tone, title, line, children }: { icon: React.ReactNode; tone: "brand" | "warn" | "bad"; title: string; line: string; children: React.ReactNode }) {
  const wash = { brand: "bg-brand-wash text-brand-ink", warn: "bg-warn-wash text-warn", bad: "bg-bad-wash text-bad" }[tone];
  return (
    <div className="mt-6 flex flex-col items-center gap-3 rounded-2xl border border-line bg-surface p-6 text-center shadow-card">
      <span className={`grid size-12 place-items-center rounded-2xl ${wash} [&_svg]:size-5`}>{icon}</span>
      <h1 className="text-lg font-semibold tracking-tight">{title}</h1>
      <p className="text-[13px] leading-relaxed text-ink-2">{line}</p>
      {children}
    </div>
  );
}

/** Production's old record links keep working: /conference/:slug/submission/:reference → the passport. */
export function LegacyRecord() {
  const { reference } = useParams({ strict: false }) as { reference: string };
  const navigate = useNavigate();
  queueMicrotask(() => navigate({ to: "/p/$reference", params: { reference }, replace: true }));
  return <p className="p-6 text-sm text-ink-3">Opening {paperUrl(reference)}…</p>;
}
