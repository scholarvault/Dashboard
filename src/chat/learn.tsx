/**
 * Learning from the chat (13 Dec 2026): what the user tells us about an answer.
 *
 *   AnswerFeedback   Hairline `AnswerActions` thumbs (copy, sources, up/down) wired to POST /api/chat/feedback.
 *                    A thumbs down opens one row of reason chips (Motion); a tap sends that reason, or Skip.
 *   TellUs           "Can't find it? Tell us": one tap files the question in ai_missing_requests
 *                    (POST /api/chat/missing) and a toast confirms. Shown only when a tool came back empty
 *                    or the answer itself says nothing was found.
 *
 * Saving turns is explained in Settings → Privacy (`AiTrainingRow`), not under the composer.
 * Hairline `feedback` (the NPS card) was looked at and is too big to sit under every answer.
 */
import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Check, MessageSquareWarning } from "lucide-react";
import { AnswerActions } from "@/components/hairline/streaming-answer";
import { toast } from "@/components/hairline/toast-stack";
import { usePost } from "@/app/api";
import { cn } from "@/lib/utils";

const REASONS = ["Wrong", "Not found", "Outdated", "Unsafe venue", "Too long"] as const;

export type MissingKind = "conference" | "paper" | "venue" | "other";

/** The answer says, in so many words, that nothing was found. English and Hindi. */
const NOTHING = /\b(no (open |matching |relevant |such )?(conferences?|papers?|results?|records?|events?)\b|(couldn't|could not|didn't|did not|was unable to|unable to) find|nothing (open |on that )?(matched|found|in (the|our|scholarvault's) index)|no record|not (in|on) (scholarvault's|our|the) (index|records)|not found)|कोई .{0,20}नहीं (मिल|है)|नहीं मिल/i;

export function saysNothingFound(text: string): boolean {
  return NOTHING.test(text);
}

/** A best guess at what kind of thing was missing, from the question, when no tool said. */
export function guessKind(prompt: string): MissingKind {
  if (/conference|symposium|workshop|summit|सम्मेलन|call for papers|cfp/i.test(prompt)) return "conference";
  if (/journal|venue|predatory|publisher|indexed|ugc|scopus/i.test(prompt)) return "venue";
  if (/paper|doi|article|study|studies|literature|शोध/i.test(prompt)) return "paper";
  return "other";
}

export function AnswerFeedback({ turnId, copyText, sources }: { turnId: string | null; copyText: string; sources: { name: string }[] }) {
  const post = usePost();
  const reduce = useReducedMotion();
  const [rating, setRating] = useState<"up" | "down" | null>(null);
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState<string | null>(null);

  const send = async (r: "up" | "down", why?: string) => {
    try {
      await post("/chat/feedback", { turnId, rating: r, reason: why });
    } catch {
      toast.error("Your rating didn't reach us", { description: "Try again in a moment." });
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <AnswerActions
        copyText={copyText}
        sources={sources}
        feedback={rating}
        onFeedback={(next) => {
          setRating(next);
          setReason(null);
          if (next === "up") {
            setAsking(false);
            void send("up");
          } else if (next === "down") setAsking(true);
          else setAsking(false);
        }}
      />
      <AnimatePresence initial={false}>
        {asking && rating === "down" && (
          <motion.div
            key="reasons"
            initial={reduce ? false : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
            transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
            className="overflow-hidden"
          >
            <div className="flex flex-wrap items-center gap-1.5 pointer-coarse:gap-2" role="group" aria-label="What was wrong?">
              <span className="text-[11px] text-ink-3">What was off?</span>
              {REASONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    setReason(r);
                    setAsking(false);
                    void send("down", r.toLowerCase());
                    toast.success("Thanks, noted", { description: `"${r}" goes to the team that tunes these answers.` });
                  }}
                  className="tap relative rounded-full border border-line bg-surface px-2.5 py-1 text-[11px] text-ink-2 transition-colors hover:border-line-strong hover:text-ink pointer-coarse:min-h-9"
                >
                  {r}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setAsking(false);
                  void send("down");
                }}
                className="tap relative px-1.5 py-1 text-[11px] text-ink-3 hover:text-ink pointer-coarse:min-h-9"
              >
                Skip
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      {reason && (
        <p className="flex items-center gap-1 text-[10.5px] text-ink-3">
          <Check className="size-3" /> Noted: {reason.toLowerCase()}
        </p>
      )}
    </div>
  );
}

export function TellUs({ query, kind, turnId, className }: { query: string; kind: MissingKind; turnId: string | null; className?: string }) {
  const post = usePost();
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const file = async () => {
    if (state !== "idle") return;
    setState("sending");
    try {
      const r = await post<{ already?: boolean }>("/chat/missing", { turnId, query, kind });
      setState("sent");
      toast.success(r.already ? "Already with us" : "Thanks, we'll look for it", {
        description: r.already ? "You told us about this one today." : kind === "conference" ? "If it's real and safe, it goes into the conference index." : "It goes on the list of things the assistant should find.",
      });
    } catch (e) {
      setState("idle");
      toast.error("That didn't reach us", { description: e instanceof Error ? e.message : "Try again in a moment." });
    }
  };
  return (
    <button
      type="button"
      onClick={() => void file()}
      disabled={state !== "idle"}
      className={cn(
        "tap relative inline-flex w-fit items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-medium transition-colors pointer-coarse:min-h-10",
        state === "sent" ? "border-ok/30 bg-ok-wash/50 text-ok" : "border-line bg-surface text-ink-2 shadow-card hover:border-line-strong hover:text-ink",
        className,
      )}
    >
      {state === "sent" ? <Check className="size-3.5" /> : <MessageSquareWarning className="size-3.5" />}
      {state === "sent" ? "Sent to the team" : state === "sending" ? "Sending" : "Can't find it? Tell us"}
    </button>
  );
}
