/**
 * The paper's header, on top of every desk (Peer review, Decision, Accepted):
 * production's per-submission actions, rebuilt from Hairline parts rather
 * than a row of identical buttons.
 *  - Where it is: `steps` (Screening → Peer review → Decision → Accepted),
 *    which folds to "Step 2 of 4" in a narrow space.
 *  - Quick tools: an `expanding-button-group` that names the tool you point
 *    at: Copy tracker (the public /p/<reference> page), Abstract PDF, the
 *    paper's page, Resend confirmation and, after a decision, Resend
 *    acceptance or revision (the resends ask once, then draw a check).
 *  - Emails: not here. Every email lives in Messages → Email log (one list
 *    per conference, from Resend's delivery events); the Emails tool opens
 *    it filtered to this paper, and bounces and letter downloads reach the
 *    Inbox.
 *  - Fee waiver: its own tile. The evidence shows as checks (applied, student,
 *    ROR country, World Bank income); 50%, hold to waive 100% (money, so not
 *    by accident) or Dismiss; once approved, the code and whether it was
 *    redeemed. Rules in grant.ts, carried over from production.
 *  - Accepted: a `status-capsule` for the letter: downloaded (with the date)
 *    or not yet, with Resend.
 * Sample data with Demo data on: nothing is sent, downloaded or saved. With
 * it off the board passes `ops`: every tool calls production's submissions
 * route (resend confirmation, decision, waiver, waiver email), the WhatsApp
 * re-send, and the paper's file and acceptance letter.
 */
import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Award, BadgeCheck, Check, ExternalLink, FileDown, GraduationCap, Link2, Mail, MailPlus, Minus, RotateCw, Send } from "lucide-react";
import { ConfirmAction } from "@/components/hairline/confirm-action";
import { CopyButton } from "@/components/hairline/copy-button";
import { ExpandingButtonGroup, type ExpandingButtonItem } from "@/components/hairline/expanding-button-group";
import { HoldToConfirm } from "@/components/hairline/hold-to-confirm";
import { StatusCapsule } from "@/components/hairline/status-capsule";
import type { LightPalette } from "@/components/hairline/light-surface";

/** Hairline's light, in the brand: cream core, a faint amber rim, ink marks. */
const PAPER_LIGHT: LightPalette = {
  outerFringe: "rgba(232, 196, 128, 0.42)",
  core: "rgba(255, 251, 240, 0.9)",
  innerFringe: "rgba(214, 160, 72, 0.34)",
  ambient: "rgba(240, 214, 160, 0.18)",
  sparkle: ["#FFFFFF", "#F6E7C4", "#EAD3A2"],
  rimPrimary: "rgba(226, 188, 118, 0.42)",
  rimSecondary: "rgba(200, 170, 120, 0.3)",
  rimAccent: "rgba(246, 231, 196, 0.4)",
  ink: "#1f1d1a",
  strength: 0.5,
};
import { Steps } from "@/components/hairline/steps";
import { Button } from "@/components/ui/button";
import { Sheet, SheetHeader, SheetTitle, SheetDescription, SheetPanel, SheetPopup, SheetTrigger } from "@/components/ui/sheet";
import { Ellipsis } from "lucide-react";
import { toast } from "@/components/hairline/toast-stack";
import { cn } from "@/lib/utils";
import { AsyncButton, wait } from "../kit";
import { checkGrant, waiverLabel, type GrantFacts, type Waiver } from "./grant";

export type PaperStage = "review" | "decide" | "accepted";
export type Decided = "accepted" | "revision" | "rejected";

export type PaperFacts = GrantFacts & { id: string; author: string; email?: string; alternateContact?: string };

/** One paper's real actions (Demo data off). */
export type BarOps = {
  pdf?: () => void;
  resendConfirmation: () => Promise<void>;
  resendDecision: () => Promise<void>;
  whatsapp: () => Promise<void>;
  waiver: (status: "concession_50" | "full_waiver" | "dismissed") => Promise<string | undefined>;
  resendWaiver: () => Promise<void>;
  letter: () => void;
};
/** Run a real action with a toast either way. */
const act = (p: Promise<unknown>, ok: string, description?: string) =>
  p.then(
    () => void toast.success(ok, { description }),
    (e: unknown) => void toast.error("That didn't go through", { description: e instanceof Error ? e.message : undefined }),
  );

export function PaperBar({
  paper,
  stage,
  reviews,
  decided,
  downloaded,
  waiver,
  onWaiver,
  ops,
}: {
  paper: PaperFacts;
  stage: PaperStage;
  /** "1 of 2 in" */
  reviews: string;
  decided?: Decided;
  downloaded?: string | false;
  waiver: Waiver;
  onWaiver: (w: Waiver) => void;
  ops?: BarOps;
}) {
  const navigate = useNavigate();
  const tracker = `${typeof window === "undefined" ? "" : window.location.origin}/p/${paper.id}`;
  const at = stage === "review" ? 1 : stage === "decide" ? 2 : 4;

  const tools: ExpandingButtonItem[] = [
    {
      id: "tracker",
      label: "Copy tracker",
      icon: <Link2 />,
      confirmLabel: "Copied",
      onClick: () =>
        void navigator.clipboard
          ?.writeText(tracker)
          .then(() => toast.success("Tracker link copied", { description: "The public page for this paper: its status, never the reviews." }))
          .catch(() => toast.error("Couldn't copy", { description: tracker })),
    },
    { id: "pdf", label: "Download abstract PDF", icon: <FileDown />, onClick: () => (ops ? (ops.pdf ? ops.pdf() : toast("No file yet", { description: "The author sent the abstract only." })) : toast.success("Abstract PDF", { description: "Sample papers have no file. With real data this downloads the author's PDF." })) },
    { id: "page", label: "Open paper page", icon: <ExternalLink />, onClick: () => window.open(`/p/${paper.id}`, "_blank", "noopener") },
    { id: "emails", label: "Email history", icon: <Mail />, onClick: () => navigate({ href: `/organize/messages?log=${encodeURIComponent(paper.id)}` }) },
    {
      id: "confirm",
      label: "Resend confirmation",
      icon: <MailPlus />,
      confirm: "Resend confirmation?",
      confirmLabel: "Resent",
      onClick: () => (ops ? void act(ops.resendConfirmation(), "Confirmation sent again", paper.email) : toast.success("Confirmation ready to resend", { description: "Submission received, with the author portal link. Sample: nothing was sent." })),
    },
    ...(ops
      ? [{ id: "wa", label: "Send on WhatsApp", icon: <Send />, confirm: "Send on WhatsApp?", confirmLabel: "Sent", onClick: () => void act(ops.whatsapp(), "Sent on WhatsApp", decided === "accepted" ? "With the acceptance letter." : undefined) }]
      : []),
    ...(decided
      ? [
          {
            id: "decision",
            label: decided === "accepted" ? "Resend acceptance" : decided === "revision" ? "Resend revision request" : "Resend decision",
            icon: <RotateCw />,
            tone: "primary" as const,
            confirm: decided === "accepted" ? "Resend acceptance?" : "Resend decision?",
            confirmLabel: "Resent",
            onClick: () => (ops ? void act(ops.resendDecision(), "Decision email sent again", paper.email) : toast.success("Decision email ready to resend", { description: decided === "accepted" ? "The acceptance, with the letter and the registration link. Sample: nothing was sent." : "Sample: nothing was sent." })),
          },
        ]
      : []),
  ];

  return (
    <section className="@container flex min-w-0 flex-col gap-3 rounded-2xl border border-line bg-surface p-3">
      {/* Where the paper is, with the quick tools beside it. */}
      <div className="flex min-w-0 flex-col gap-3 @min-[850px]:flex-row @min-[850px]:items-center">
        <Steps
          className="min-w-0 flex-1"
          current={at}
          steps={[
            { label: "Screening", description: "Passed" },
            { label: "Peer review", description: stage === "review" ? reviews : "Done" },
            { label: "Decision", description: decided ? (decided === "accepted" ? "Accepted" : decided === "revision" ? "Revision" : "Rejected") : stage === "decide" ? "Yours to make" : "Waiting" },
            { label: "Accepted", description: stage === "accepted" ? "Letter sent" : "Next" },
          ]}
        />
        <div className="hidden @min-[580px]:block pointer-coarse:!hidden">
          <ExpandingButtonGroup size="md" defaultExpandedId="tracker" label={`Tools for ${paper.id}`} items={tools} />
        </div>
        <PaperActions key={paper.id} paper={paper} tools={tools} />
      </div>

      {paper.alternateContact && <p className="break-words text-sm text-ink-2">Alternate contact for submission updates · <span className="select-all font-medium text-ink">{paper.alternateContact}</span></p>}
      {/* The waiver and, once accepted, the letter. */}
      {stage === "accepted" ? (
        <div className="grid min-w-0 items-start gap-2.5 lg:grid-cols-2">
          <StatusCapsule
            className="min-w-0"
            palette={PAPER_LIGHT}
            status={downloaded ? "done" : "idle"}
            icon={<Award className="size-5" />}
            title="Letter"
            subtitle={downloaded ? `Downloaded ${downloaded}` : "Not downloaded yet"}
            log={
              downloaded
                ? [
                    { id: "d", label: "The author downloaded the letter", time: downloaded },
                    ...(ops ? [] : [{ id: "s", label: "Acceptance email sent, letter attached", time: "5 Dec" }]),
                  ]
                : undefined
            }
            logLabel="Acceptance letter"
            action={
              downloaded
                ? { label: "PDF", icon: <FileDown className="size-4" />, onClick: () => (ops ? ops.letter() : navigate({ to: "/$space/$page", params: { space: "organize", page: "letter" } })) }
                : { label: "Resend", icon: <RotateCw className="size-4" />, onClick: () => (ops ? void act(ops.resendDecision(), "Acceptance sent again", "The same email, with the letter.") : toast.success("Acceptance ready to resend", { description: "The same email, with the letter. Sample: nothing was sent." })) }
            }
          />
          <WaiverTile paper={paper} waiver={waiver} onWaiver={onWaiver} ops={ops} />
        </div>
      ) : (
        <div className="grid min-w-0 items-start gap-2.5 lg:grid-cols-2">
          <WaiverTile paper={paper} waiver={waiver} onWaiver={onWaiver} ops={ops} />
        </div>
      )}
    </section>
  );
}

/* ── fee waiver ──────────────────────────────────────────── */

function WaiverTile({ paper, waiver, onWaiver, ops }: { paper: PaperFacts; waiver: Waiver; onWaiver: (w: Waiver) => void; ops?: BarOps }) {
  const g = checkGrant(paper);
  const [offer, setOffer] = useState(false);
  const active = waiver.status === "full_waiver" || waiver.status === "concession_50";
  const flagged = waiver.status === "none" && (g.applied || g.candidate);
  const developing = g.income === "Low income" || g.income === "Lower-middle income";
  const decide = async (status: "concession_50" | "full_waiver" | "dismissed") => {
    if (ops) {
      try {
        const code = await ops.waiver(status);
        onWaiver({ status, code });
        setOffer(false);
        if (status !== "dismissed") toast.success(status === "full_waiver" ? "100% waiver approved" : "50% concession approved", { description: code ? `Code ${code} goes to the author with the registration link.` : "The author is emailed." });
      } catch (e) {
        toast.error("Not saved", { description: e instanceof Error ? e.message : undefined });
        throw e;
      }
      return;
    }
    await wait(500);
    const code = status === "dismissed" ? undefined : `${status === "full_waiver" ? "TGFULL" : "TG50"}-${paper.id.slice(-4)}`;
    onWaiver({ status, code });
    setOffer(false);
    if (status !== "dismissed")
      toast.success(status === "full_waiver" ? "100% waiver approved" : "50% concession approved", { description: `Code ${code} goes to the author with the registration link. Sample: nothing was sent.` });
  };

  return (
    <div className={cn("flex min-w-0 flex-col gap-2.5 rounded-[26px] border p-3.5 transition-colors", active ? "border-ok/30 bg-ok-wash/40" : flagged ? "border-brand/35 bg-brand-wash/50" : "border-line bg-paper")}>
      <div className="flex items-center gap-3">
        <span className={cn("grid size-11 shrink-0 place-items-center rounded-full", active ? "bg-ok text-white" : flagged ? "bg-brand text-white" : "bg-sunken text-ink-2")}>
          {active ? <BadgeCheck className="size-5" /> : <GraduationCap className="size-5" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-medium tracking-[-0.01em] text-ink">{waiverLabel(waiver, g)}</span>
          <span className="block truncate text-[13px] text-ink-3">
            {active ? (waiver.redeemedBy ? `Redeemed with ${waiver.redeemedBy}` : "Not redeemed yet") : waiver.status === "dismissed" ? "Standard fee" : g.applied ? "Asked on the form" : g.income === "Unknown" ? "Check the country" : g.candidate ? "Check eligibility" : "Nothing suggests one"}
          </span>
        </span>
        {!ops && <span className="shrink-0 rounded-full border border-dashed border-line-strong px-1.5 text-[10px] text-ink-3">Sample</span>}
      </div>

      {/* The evidence as checks, so the decision is one glance. */}
      <ul className="flex flex-wrap gap-1.5" aria-label="Why">
        <Proof on={g.applied} label={g.applied ? "Applied" : "Didn't apply"} />
        <Proof on={g.student} label="Student" />
        <Proof on={g.country !== "Unknown"} label={g.country === "Unknown" ? "Country unconfirmed" : paper.ror ? `ROR · ${g.country}` : g.country} />
        {g.income !== "Unknown" && <Proof on={developing} label={g.income} />}
      </ul>

      {active ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-lg bg-surface px-2 py-1 font-mono text-[12px] text-ink">{waiver.code}</span>
          <CopyButton text={waiver.code ?? ""} size="sm" label="Copy code" />
          <ConfirmAction
            className="ml-auto"
            icon={<Send />}
            label="Resend the waiver email"
            labels={{ idle: "Resend", pending: "Resending", success: "Resent" }}
            onConfirm={async () => {
              if (ops) return act(ops.resendWaiver(), "Waiver email sent again", paper.email);
              await wait(500);
              toast.success("Waiver email ready to resend", { description: "Sample: nothing was sent." });
            }}
          />
        </div>
      ) : waiver.status === "dismissed" ? (
        <button type="button" className="self-start text-xs font-medium text-ink underline underline-offset-2" onClick={() => onWaiver({ status: "none" })}>
          Reconsider
        </button>
      ) : flagged || offer ? (
        <div className="flex flex-col gap-2">
          <p className="text-xs leading-relaxed text-ink-2">{g.reason}</p>
          <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2">
            <AsyncButton variant="outline" labels={{ idle: "50%", pending: "Approving", success: "Approved" }} run={() => decide("concession_50")} />
            <HoldToConfirm className="w-full" duration={900} labels={{ idle: "Hold to waive 100%", holding: "Keep holding", pending: "Approving", success: "Waived" }} icon={<GraduationCap />} onConfirm={() => decide("full_waiver")} />
          </div>
          <button type="button" className="tap relative self-start text-[11px] text-ink-3 hover:text-ink" onClick={() => void decide("dismissed").catch(() => undefined)}>
            Dismiss
          </button>
        </div>
      ) : (
        <button type="button" className="self-start text-xs font-medium text-ink underline underline-offset-2" onClick={() => setOffer(true)}>
          Offer a waiver anyway
        </button>
      )}
    </div>
  );
}

function Proof({ on, label }: { on: boolean; label: string }) {
  return (
    <li className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium", on ? "bg-surface text-ink ring-1 ring-line ring-inset" : "border border-dashed border-line text-ink-3")}>
      {on ? <Check className="size-3 text-ok" /> : <Minus className="size-3" />}
      {label}
    </li>
  );
}

function PaperActions({ paper, tools }: { paper: PaperFacts; tools: ExpandingButtonItem[] }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [tracker, ...others] = tools;
  const action = others.find((t) => t.id === pending);
  const close = () => { setOpen(false); setPending(null); };
  return (
    <div className="flex flex-wrap items-center justify-between gap-1 @min-[580px]:hidden pointer-coarse:!flex">
      <Button variant="outline" className="min-h-10 rounded-full px-3 text-xs" onClick={tracker.onClick}>{tracker.icon} Copy tracker</Button>
      <Sheet open={open} onOpenChange={(next) => { setOpen(next); setPending(null); }}>
        <SheetTrigger render={<Button className="min-h-10 rounded-full px-3 text-xs" aria-label={`Paper actions for ${paper.id}`} />}>
          <Ellipsis /> Actions ({others.length})
        </SheetTrigger>
        <SheetPopup side="bottom" className="mx-auto max-h-[85dvh] max-w-lg rounded-t-3xl">
          <SheetHeader>
            <SheetTitle>{action?.confirm ?? "Paper actions"}</SheetTitle>
            <SheetDescription className="break-words pr-5">{paper.id} · {paper.author}</SheetDescription>
          </SheetHeader>
          <SheetPanel className="pb-[max(20px,env(safe-area-inset-bottom))]">
            {action ? (
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => setPending(null)}>Cancel</Button>
                <Button onClick={() => { close(); action.onClick?.(); }}>{action.label}</Button>
              </div>
            ) : (
              <div className="divide-y divide-line">
                {others.map((t) => (
                  <button type="button" key={t.id} disabled={t.disabled}
                    onClick={() => { if (t.confirm) setPending(t.id); else { close(); t.onClick?.(); } }}
                    className="flex min-h-12 w-full items-center gap-3 px-1 py-2 text-left text-sm hover:bg-sunken [&_svg]:size-4">
                    {t.icon} {t.label}
                  </button>
                ))}
              </div>
            )}
          </SheetPanel>
        </SheetPopup>
      </Sheet>
    </div>
  );
}
