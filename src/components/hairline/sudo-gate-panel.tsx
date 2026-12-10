"use client";

import * as React from "react";
import { Fingerprint, KeyRound, Mail, X } from "lucide-react";
import { CodeInput } from "./code-input";
import { StatusButton, type ActionStatus } from "./status-button";
import { SudoGateMark } from "./sudo-gate-mark";
import { TextMorph } from "./text-morph";

/* ─────────────────────────────────────────────────────────
 * SUDO GATE PANEL: what the button turns into when it asks
 *
 *   passkey   one button; the browser's own passkey prompt does
 *             the rest
 *   code      the code is sent as the view opens, then six boxes
 *             (one-time-code autofill, paste, resend clock)
 *   password  one field and Confirm
 *
 * Every method throws its reason back into the panel, in place;
 * the others are a click away underneath. The panel only ever
 * calls `verify` and `sendCode`: the app keeps its auth.
 * ───────────────────────────────────────────────────────── */

export type SudoMethod = "passkey" | "code" | "password";
export type SudoProof = { method: "passkey" } | { method: "code"; code: string } | { method: "password"; password: string };

const EASE = "cubic-bezier(0.16,1,0.3,1)";
const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40";
const SWITCH: Record<SudoMethod, { label: string; icon: React.ReactNode }> = {
  passkey: { label: "Use a passkey", icon: <Fingerprint /> },
  code: { label: "Email me a code", icon: <Mail /> },
  password: { label: "Use my password", icon: <KeyRound /> },
};

function message(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

/** A line that crossfades whole when its text changes (sentences don't morph well). */
function Line({ text, tone, reduced }: { text: string; tone: string; reduced: boolean }) {
  const [shown, setShown] = React.useState(text);
  const [phase, setPhase] = React.useState<"in" | "out">("in");
  if (text !== shown && phase === "in") setPhase("out");
  React.useEffect(() => {
    if (phase !== "out") return;
    const t = window.setTimeout(() => {
      setShown(text);
      setPhase("in");
    }, reduced ? 0 : 140);
    return () => window.clearTimeout(t);
  }, [phase, text, reduced]);
  return (
    <span
      className={`block ${tone}`}
      style={{
        opacity: phase === "in" ? 1 : 0,
        filter: phase === "in" || reduced ? "none" : "blur(3px)",
        transition: reduced ? "none" : `opacity ${phase === "in" ? 260 : 140}ms ${EASE}, filter 260ms ${EASE}`,
      }}
    >
      {shown}
    </span>
  );
}

export interface SudoGatePanelProps {
  methods: SudoMethod[];
  reason: string;
  codeHint?: string;
  sendCode?: () => Promise<unknown>;
  /** Resolves when the proof is accepted (with what verify returned); throws with the reason it wasn't. */
  attempt: (proof: SudoProof) => Promise<void>;
  onCancel: () => void;
  verified: boolean;
  reduced: boolean;
  markRef: React.Ref<HTMLSpanElement>;
  titleId: string;
}

export function SudoGatePanel({ methods, reason, codeHint, sendCode, attempt, onCancel, verified, reduced, markRef, titleId }: SudoGatePanelProps) {
  const [method, setMethod] = React.useState<SudoMethod>(methods[0] ?? "passkey");
  const [status, setStatus] = React.useState<ActionStatus>("idle");
  const [error, setError] = React.useState("");
  const [sent, setSent] = React.useState<"idle" | "sending" | "sent" | "failed">("idle");
  const [password, setPassword] = React.useState("");
  const viewRef = React.useRef<HTMLDivElement>(null);
  const run = React.useRef(0);

  const send = React.useCallback(async () => {
    if (!sendCode) return;
    const mine = ++run.current;
    setSent("sending");
    setError("");
    try {
      await sendCode();
      if (run.current === mine) setSent("sent");
    } catch (e) {
      if (run.current !== mine) return;
      setSent("failed");
      setError(message(e, "We couldn't send a code. Try again."));
    }
  }, [sendCode]);

  // The code goes out as the code view opens, the first time it opens.
  React.useEffect(() => {
    if (method !== "code" || sent !== "idle" || !sendCode) return;
    const t = window.setTimeout(send, 0);
    return () => window.clearTimeout(t);
  }, [method, sent, sendCode, send]);

  // Each view takes focus as it arrives.
  React.useEffect(() => {
    const t = window.setTimeout(() => {
      viewRef.current?.querySelector<HTMLElement>("input, button:not([aria-disabled='true'])")?.focus({ preventScroll: true });
    }, 30);
    return () => window.clearTimeout(t);
  }, [method]);

  const choose = (next: SudoMethod) => {
    run.current++;
    setMethod(next);
    setStatus("idle");
    setError("");
  };

  const prove = async (proof: SudoProof) => {
    if (status === "pending") return;
    const mine = ++run.current;
    setStatus("pending");
    setError("");
    try {
      await attempt(proof);
      if (run.current === mine) setStatus("success");
    } catch (e) {
      if (run.current !== mine) return;
      setStatus("error");
      setError(message(e, proof.method === "passkey" ? "The passkey didn't go through. Try again." : "That didn't work. Try again."));
    }
  };

  const others = methods.filter((m) => m !== method);
  const codeLabel = sent === "sending" ? "Sending a code" : codeHint ? `Enter the code sent to ${codeHint}` : "Enter the code we sent you";

  return (
    <div className="relative px-6 pb-5 pt-7">
      <button
        type="button"
        aria-label="Cancel"
        onClick={onCancel}
        disabled={verified}
        className={`absolute right-3 top-3 grid size-8 cursor-pointer place-items-center rounded-full text-muted-foreground transition-colors duration-150 hover:bg-accent hover:text-foreground disabled:cursor-default disabled:opacity-0 ${FOCUS}`}
      >
        <X className="size-4" aria-hidden="true" />
      </button>
      <div className="flex flex-col items-center text-center">
        <span ref={markRef} className="block size-16 shrink-0">
          <SudoGateMark open={verified} level={verified ? 1 : 0} reduced={reduced} className="size-16" />
        </span>
        <h2 id={titleId} className="mt-4 text-[18px] font-medium leading-6 tracking-[-0.02em] text-foreground">
          <TextMorph>{verified ? "Unlocked" : "Confirm it's you"}</TextMorph>
        </h2>
        <p className="mt-1 text-balance text-[13.5px] leading-[1.45] text-muted-foreground">{reason}</p>
      </div>

      <div ref={viewRef} className="mt-5">
        {method === "passkey" && (
          <StatusButton
            status={status}
            icon={<Fingerprint />}
            labels={{ idle: "Use passkey", pending: "Verifying", success: "Verified", error: "Try again" }}
            onClick={() => prove({ method: "passkey" })}
            className="h-11! w-full text-[14px]!"
          />
        )}

        {method === "code" && (
          <CodeInput
            key={sent === "sent" ? "sent" : "waiting"}
            className="text-center [&>div]:mx-auto"
            label={codeLabel}
            autoFocus
            onComplete={async (code) => {
              try {
                await attempt({ method: "code", code });
                return true;
              } catch {
                // The boxes say it themselves: they shake, turn red and clear.
                return false;
              }
            }}
            onResend={sendCode && sent === "sent" ? send : undefined}
          />
        )}

        {method === "password" && (
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (password) prove({ method: "password", password });
            }}
          >
            <input
              type="password"
              autoComplete="current-password"
              aria-label="Your password"
              placeholder="Your password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (status === "error") setStatus("idle");
              }}
              className="h-11 min-w-0 flex-1 rounded-full bg-background px-4 text-[16px] text-foreground shadow-[inset_0_0_0_1px_var(--border)] outline-none transition-shadow duration-200 placeholder:text-muted-foreground focus-visible:shadow-[inset_0_0_0_1px_var(--ring)] sm:text-[13.5px]"
            />
            <StatusButton
              type="submit"
              status={status}
              labels={{ idle: "Confirm", pending: "Checking", success: "Verified", error: "Try again" }}
              className="h-11! shrink-0"
            />
          </form>
        )}

        <div
          className="grid"
          style={{ gridTemplateRows: error ? "1fr" : "0fr", transition: reduced ? "none" : `grid-template-rows 320ms ${EASE}` }}
        >
          <div className="min-h-0 overflow-clip">
            <p role="alert" className="pt-2 text-center text-[12.5px] leading-snug">
              <Line text={error} tone="text-red-600 dark:text-red-400" reduced={reduced} />
            </p>
            {sent === "failed" && method === "code" && (
              <button type="button" onClick={send} className={`mx-auto mt-1 block cursor-pointer rounded text-[12.5px] font-medium text-foreground underline decoration-dashed underline-offset-4 ${FOCUS}`}>
                Send again
              </button>
            )}
          </div>
        </div>
      </div>

      {others.length > 0 && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-x-1 gap-y-1 border-t border-border pt-3">
          {others.map((m) => (
            <button
              key={m}
              type="button"
              disabled={verified}
              onClick={() => choose(m)}
              className={`inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[12.5px] text-muted-foreground transition-colors duration-150 hover:bg-accent hover:text-foreground disabled:cursor-default disabled:opacity-50 [&_svg]:size-3.5 ${FOCUS}`}
            >
              {SWITCH[m].icon}
              {SWITCH[m].label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
