import { useState } from "react";
import { Check, ArrowRight, CircleAlert, Loader2, Route } from "lucide-react";
import { Dialog, DialogPopup, DialogPanel, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import type { Audit } from "./audit-card";

const btn = "rounded-full border border-line px-3 py-2 text-xs font-medium aria-pressed:bg-ink aria-pressed:text-surface";
const input = "mt-1.5 w-full rounded-xl border border-line-strong bg-paper p-3 text-base sm:text-sm";
export function PlanDialog({
  initial, quote,
  files,
  remaining,
  live,
  planning,
  close,
  send,
  topUp,
  previewLabel = "Use in composer",
}: {
  initial: string; quote?:(request:string)=>number;
  files: string[];
  topUp?: (request: string) => void;
  previewLabel?: string;
  remaining?: number;
  live: boolean;
  planning: boolean;
  close: () => void;
  send: (text: string) => void;
}) {
  const [question, setQuestion] = useState(initial);
  const [scope, setScope] = useState("");
  const [task, setTask] = useState("Compare studies");
  const [review, setReview] = useState(!planning);
  const request = planning
    ? [question.trim(), "Focus — " + task.toLowerCase() + ". Include sources, limitations and gaps.", scope.trim()].filter(Boolean).join("\n")
    : initial;
  const cost=quote?.(request)??(files.length?2:1);
  const needsCredits=review&&live&&remaining!==undefined&&remaining<cost;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogPopup bottomStickOnMobile={false} className="sm:max-w-lg">
        <DialogPanel className="space-y-4 p-4 sm:p-6">
          <div className="flex items-center gap-2 text-xs font-semibold text-brand-ink">
            <Route className="size-4" />
            Ask AI · {live ? "One request" : "Preview only"}
          </div>
          <DialogTitle>{review ? "Review request" : "Research plan"}</DialogTitle>
          <DialogDescription>
            {review ? "Check what will be sent and the estimated credits." : "Set the scope before asking. You can change the plan before sending."}
          </DialogDescription>
          {review ? (
            <div className="max-h-52 overflow-auto whitespace-pre-wrap rounded-xl border border-line bg-paper p-3 text-sm leading-relaxed [overflow-wrap:anywhere]">
              {request}
            </div>
          ) : (
            <>
              <label className="block text-xs font-semibold">
                Research question
                <textarea
                  className={input}
                  rows={3}
                  maxLength={4000}
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="What are you investigating?"
                />
              </label>
              <div className="flex flex-wrap gap-1.5">
                {["Compare studies", "Find gaps", "Check citations"].map((t) => (
                  <button key={t} type="button" className={btn} aria-pressed={task === t} onClick={() => setTask(t)}>
                    {t}
                  </button>
                ))}
              </div>
              <label className="block text-xs font-semibold">
                Inclusion criteria
                <textarea
                  className={input}
                  rows={2}
                  value={scope}
                  maxLength={1000}
                  onChange={(e) => setScope(e.target.value)}
                  placeholder="Years, methods, sample size, exclusions…"
                />
              </label>
            </>
          )}
          {files.length > 0 && <p className="text-xs text-ink-2 [overflow-wrap:anywhere]">Includes extracted text from {files.join(", ")}.</p>}
          <div className="rounded-xl bg-sunken px-3 py-3 text-xs">
            <div className="flex justify-between">
              <span>Estimated charge</span>
              <b>
                {live ? cost : 0} credit{!live || cost !== 1 ? "s" : ""}
              </b>
            </div>
            {live && (
              <p className="mt-1.5 text-ink-2">
                {remaining === undefined ? "Balance unavailable" : remaining + " credits available"} · Includes this conversation’s context
              </p>
            )}
            {!live && <p className="mt-1">No request will be sent in preview mode.</p>}
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <button className={btn} onClick={close}>
              Cancel
            </button>
            {review && planning && (
              <button className={btn} onClick={() => setReview(false)}>
                Edit plan
              </button>
            )}
            <button
              className="inline-flex items-center gap-2 rounded-full bg-ink px-4 py-2.5 text-xs font-medium text-surface disabled:opacity-40"
              disabled={!question.trim() || (needsCredits && !topUp)}
              onClick={() => (needsCredits ? topUp?.(request) : review ? send(request) : setReview(true))}
            >
              {needsCredits ? "Add credits" : review ? (live ? "Confirm and send" : previewLabel) : "Review request"}
              <ArrowRight className="size-3.5" />
            </button>
          </div>
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}

type Step = { name: string; status: string; detail?: string; failed?: boolean; empty?: boolean };
export function ResearchProgress({
  steps,
  streaming,
  labels,
  estimate,
  charged,
  retry,
}: {
  steps: Step[];
  streaming: boolean;
  labels: Record<string, string>;
  estimate?: number;
  charged?: number;
  retry?: () => void;
}) {
  const finished = steps.filter((s) => s.status === "done").length;
  const failed = steps.some((s) => s.failed || (!streaming && s.status !== "done"));
  const [expanded, setExpanded] = useState<boolean>();
  if (!steps.length && charged === undefined) return null;
  const costs =
    charged !== undefined
      ? "Charged " + charged + (charged === 1 ? " credit" : " credits")
      : estimate !== undefined
        ? "Estimated " + estimate + (estimate === 1 ? " credit" : " credits")
        : "";
  if (!steps.length) return <p className="text-xs text-ink-2">{costs}</p>;
  const open = expanded ?? (streaming || failed || steps.length > 1);
  return (
    <section className="rounded-2xl border border-line bg-surface p-3 text-xs shadow-card">
      <button aria-expanded={open} onClick={() => setExpanded(!open)} className="flex w-full flex-wrap items-center justify-between gap-2 text-left">
        <span className="inline-flex items-center gap-2 font-semibold">
          <Route className="size-4 text-brand" />
          Research activity
        </span>
        <span>
          {finished}/{steps.length} finished · {open ? "Hide" : "Details"}
        </span>
      </button>
      {open && (
        <ol className="mt-3 space-y-2">
          {steps.map((s, i) => {
            const busy = streaming && s.status !== "done";
            const problem = s.failed || (!busy && s.status !== "done");
            return (
              <li key={i} className="flex items-start gap-2">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-paper">
                  {busy ? (
                    <Loader2 className="size-3.5 motion-safe:animate-spin" />
                  ) : problem ? (
                    <CircleAlert className="size-4 text-warn" />
                  ) : (
                    <Check className="size-4 text-ok" />
                  )}
                </span>
                <div>
                  <p className="font-medium">{labels[s.name] ?? s.name}</p>
                  <p className="text-ink-2">{busy ? "Running…" : problem ? "Incomplete" : s.empty ? "No results" : s.detail || "Complete"}</p>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-1 border-t border-line pt-2 text-ink-2">
        {estimate !== undefined && charged !== undefined && <span>Estimate · {estimate}</span>}
        <span>{costs}</span>
        {failed && !streaming && retry && (
          <button className={btn} onClick={retry}>
            Review retry
          </button>
        )}
      </div>
    </section>
  );
}

export function AuditChanges({ current, history }: { current: Audit; history: Audit[] }) {
  if (!current.url || !current.name) return null;
  const time = (a: Audit) => Date.parse(a.checkedAt);
  const previous = history.filter((a) => a.name === current.name && a.url === current.url && time(a) < time(current)).sort((a, b) => time(b) - time(a))[0];
  if (!previous) return null;
  const changes = current.areas.flatMap((a) => {
    const old = previous.areas.find((x) => x.id === a.id);
    if (!old || (old.level === a.level && old.line === a.line && old.label === a.label)) return [];
    return [{ title: a.title, before: old.label + " · " + old.line, after: a.label + " · " + a.line }];
  });
  if (previous.indexingWarning !== current.indexingWarning)
    changes.push({ title: "Indexing warning", before: previous.indexingWarning || "None recorded", after: current.indexingWarning || "None recorded" });
  return (
    <details className="rounded-2xl border border-line bg-surface p-3 text-xs shadow-card" open>
      <summary className="cursor-pointer text-[13px] font-semibold">
        Changes in this conversation · {previous.score} → {current.score}
      </summary>
      <p className="my-2 text-ink-2">
        {new Date(time(previous)).toLocaleString()} → {new Date(time(current)).toLocaleString()}
      </p>
      {changes.map((c) => (
        <div key={c.title} className="mt-3 space-y-1.5 border-l-2 border-brand pl-3">
          <b>{c.title}</b>
          <p className="text-ink-2">Earlier · {c.before}</p>
          <p>Latest · {c.after}</p>
        </div>
      ))}
      {!changes.length && <p>No changes in the areas covered by both reports.</p>}
      <p className="mt-2 text-ink-2">Reports can change when evidence becomes available. Verify changes with the organizer.</p>
    </details>
  );
}
