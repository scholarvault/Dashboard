/**
 * Rate the conferences you reviewed for (Phase A, 11 Dec 2026).
 *
 * A reviewer sees from the inside what a researcher can't: whether reviews were taken seriously, whether deadlines
 * were humane, whether the chair answered. Each conference they finished a review for can be rated once (and
 * changed later). Researchers see only an average, and only once five reviewers have rated, in the audit engine's
 * verdict card. One reviewer's opinion is never shown on its own; the note is read by the ScholarVault team only.
 *
 * Real data: GET/POST /api/review/ratings (the Worker checks you finished a review there). Demo data on: samples,
 * not saved. Scales are chosen by what they mean, like the review desk's scores.
 */
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, ClipboardCheck, Lock, Star } from "lucide-react";
import { StatusButton, type ActionStatus } from "@/components/hairline/status-button";
import { Textarea } from "@/components/hairline/textarea";
import { toast } from "@/components/hairline/toast-stack";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { useDemo } from "@/app/demo";
import { liveState, usePost, useReviewRatings, type ReviewedEdition, type ReviewerRating } from "@/app/api";
import { SampleNote, Widget } from "./kit";

const SCALES: { key: "process_quality" | "timeliness" | "communication"; q: string; words: [string, string, string, string, string] }[] = [
  { key: "process_quality", q: "Were the reviews taken seriously?", words: ["Ignored", "Barely", "Mostly", "Yes", "Rigorously"] },
  { key: "timeliness", q: "Were the review deadlines fair?", words: ["Impossible", "Tight", "Workable", "Fair", "Generous"] },
  { key: "communication", q: "Did the chair answer you?", words: ["Never", "Rarely", "Usually", "Promptly", "Always, clearly"] },
];

const SAMPLE: ReviewedEdition[] = [
  { editionId: "sample-1", name: "ICDS 2026", fullName: "International Conference on Data Systems", year: 2026, place: "Chennai, India", reviews: 3, rating: null },
  { editionId: "sample-2", name: "NCRA 2025", fullName: "National Conference on Research Analytics", year: 2025, place: "Pune, India", reviews: 2, rating: { process_quality: 4, timeliness: 3, communication: 5, decisions_followed_reviews: true, would_review_again: true, comment: null, updated_at: "2026-11-02T10:00:00Z" } },
];

export function ReviewerRateWidget() {
  const [demo] = useDemo();
  const q = useReviewRatings();
  const client = useQueryClient();
  const list = q.live ? (q.data?.editions ?? []) : demo ? SAMPLE : [];
  const sample = !q.live;
  const left = list.filter((e) => !e.rating).length;
  return (
    <Widget
      title="Rate the conferences you reviewed for"
      icon={<Star />}
      meta={left ? `${left} waiting for your rating` : list.length ? "All rated" : "anonymous to researchers"}
      span={2}
      skeleton="list"
      source="Your reviews"
      state={q.live ? liveState(q, (d) => d.editions.length === 0) : list.length ? undefined : "empty"}
      footer={sample ? <SampleNote /> : undefined}
      empty={{ icon: <ClipboardCheck />, title: "Finish a review to rate its conference", body: "Once a review is done, you can tell other researchers how that conference treats its reviewers. Only an average of five or more ratings is ever shown." }}
    >
      <p className="mb-3 flex items-start gap-1.5 text-[11.5px] leading-snug text-ink-3">
        <Lock className="mt-0.5 size-3.5 shrink-0" /> Researchers see only an average, once five reviewers have rated a conference. Your note is read by the ScholarVault team only.
      </p>
      <ul className="flex flex-col gap-2">
        {list.map((e, i) => (
          <RateRow key={e.editionId} e={e} sample={sample} defaultOpen={i === 0 && !e.rating} onSaved={() => void client.invalidateQueries({ queryKey: ["review-ratings"] })} />
        ))}
      </ul>
    </Widget>
  );
}

function RateRow({ e, sample, defaultOpen, onSaved }: { e: ReviewedEdition; sample: boolean; defaultOpen: boolean; onSaved: () => void }) {
  const post = usePost();
  const [open, setOpen] = useState(defaultOpen);
  const [r, setR] = useState<Partial<ReviewerRating>>(e.rating ?? {});
  const [status, setStatus] = useState<ActionStatus>("idle");
  const complete = Boolean(r.process_quality && r.timeliness && r.communication);
  const avg = e.rating ? Math.round(((e.rating.process_quality + e.rating.timeliness + e.rating.communication) / 3) * 10) / 10 : null;

  const save = async () => {
    if (!complete) return;
    setStatus("pending");
    try {
      if (sample) {
        await new Promise((res) => setTimeout(res, 500));
      } else {
        await post("/review/ratings", { editionId: e.editionId, ...r });
      }
      setStatus("success");
      haptic("success");
      toast.success(sample ? "Sample: not saved" : "Rating saved", { description: `${e.name}. Anonymous to researchers.` });
      setTimeout(() => {
        setOpen(false);
        setStatus("idle");
        onSaved();
      }, 700);
    } catch (err) {
      setStatus("error");
      toast.error(err instanceof Error ? err.message : "Could not save the rating.");
    }
  };

  return (
    <li className="overflow-hidden rounded-xl border border-line bg-surface">
      <button type="button" onClick={() => (haptic("tap"), setOpen((o) => !o))} aria-expanded={open} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-sunken/40">
        <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", e.rating ? "bg-ok-wash text-ok" : "bg-sunken text-ink-2")}>{e.rating ? <Check className="size-4" /> : <Star className="size-4" />}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium text-ink">{e.name}</span>
          <span className="block truncate text-[11px] text-ink-3">
            You reviewed {e.reviews} {e.reviews === 1 ? "paper" : "papers"}
            {e.place ? ` · ${e.place}` : ""}
          </span>
        </span>
        {avg !== null ? <span className="num shrink-0 text-[12px] font-semibold text-ink">{avg} / 5</span> : <span className="shrink-0 text-[11px] font-medium text-brand-ink">Rate</span>}
        <ChevronDown className={cn("size-4 shrink-0 text-ink-3 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="flex flex-col gap-3 border-t border-line px-3 py-3">
          {SCALES.map((s) => (
            <fieldset key={s.key}>
              <legend className="text-[12px] font-medium text-ink">{s.q}</legend>
              <div className="mt-1.5 grid grid-cols-5 gap-1">
                {s.words.map((w, i) => {
                  const v = i + 1;
                  const on = r[s.key] === v;
                  return (
                    <button
                      key={w}
                      type="button"
                      aria-pressed={on}
                      onClick={() => (haptic("select"), setR((x) => ({ ...x, [s.key]: v })))}
                      className={cn(
                        "tap relative flex min-h-11 flex-col items-center justify-center rounded-lg border px-1 py-1.5 text-center transition-colors",
                        on ? "border-ink bg-ink text-paper" : "border-line text-ink-2 hover:bg-sunken",
                      )}
                    >
                      <span className="num text-[12px] font-semibold leading-none">{v}</span>
                      <span className={cn("mt-0.5 text-[9.5px] leading-tight", on ? "text-paper/80" : "text-ink-3")}>{w}</span>
                    </button>
                  );
                })}
              </div>
            </fieldset>
          ))}
          <div className="grid gap-2 sm:grid-cols-2">
            <YesNo label="Did decisions follow the reviews?" value={r.decisions_followed_reviews} onChange={(v) => setR((x) => ({ ...x, decisions_followed_reviews: v }))} />
            <YesNo label="Would you review for them again?" value={r.would_review_again} onChange={(v) => setR((x) => ({ ...x, would_review_again: v }))} />
          </div>
          <Textarea label="A note for the ScholarVault team (optional)" placeholder="What should we know about how this conference runs its reviews?" minRows={2} value={r.comment ?? ""} onValueChange={(v) => setR((x) => ({ ...x, comment: v }))} />
          <div className="flex items-center gap-2">
            <span className="mr-auto text-[11px] text-ink-3">{complete ? "Anonymous to researchers." : "Choose all three to save."}</span>
            <StatusButton status={status} disabled={!complete} onClick={() => void save()} labels={{ idle: e.rating ? "Update rating" : "Save rating", pending: "Saving", success: "Saved", error: "Try again" }} />
          </div>
        </div>
      )}
    </li>
  );
}

function YesNo({ label, value, onChange }: { label: string; value: boolean | null | undefined; onChange: (v: boolean | null) => void }) {
  return (
    <div>
      <p className="text-[12px] font-medium text-ink">{label}</p>
      <div className="mt-1.5 flex gap-1">
        {([
          [true, "Yes"],
          [false, "No"],
          [null, "Not sure"],
        ] as const).map(([v, l]) => (
          <button
            key={l}
            type="button"
            aria-pressed={value === v}
            onClick={() => (haptic("select"), onChange(v))}
            className={cn("tap relative h-8 flex-1 rounded-full border px-2 text-[11.5px] transition-colors pointer-coarse:h-10", value === v ? "border-ink bg-ink text-paper" : "border-line text-ink-2 hover:bg-sunken")}
          >
            {l}
          </button>
        ))}
      </div>
    </div>
  );
}
