/**
 * The ScholarVault team's console (/team), sample: the requests researchers
 * send from Help, Conference check and Showcase (expert reviews, evidence
 * to check, bugs, ideas), open first. Answering closes the request and the
 * answer lands in the asker's inbox (answerTeam in the flow store), so the
 * round trip can be tried end to end on this device.
 *
 * Sample: no sign-in and no real requests. With real data on: the team's own
 * sign-in, a team_requests table in Supabase, and the answer emailed through
 * the Worker.
 */
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CheckCheck, Inbox, LifeBuoy, ShieldQuestion } from "lucide-react";
import { RelativeTime } from "@/components/hairline/relative-time";
import { Textarea } from "@/components/hairline/textarea";
import { toast } from "@/components/hairline/toast-stack";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { answerTeam, TEAM_TOPIC, teamRequests, useFlow, type TeamRequest, type TeamTopic } from "@/app/flow/store";
import { PublicFrame } from "@/app/public/PublicFrame";

const FILTERS: { id: "open" | "answered" | "all"; label: string }[] = [
  { id: "open", label: "Open" },
  { id: "answered", label: "Answered" },
  { id: "all", label: "All" },
];
const TONE: Record<TeamTopic, string> = { expert_review: "bg-warn-wash text-warn", evidence: "bg-info-wash text-info", help: "bg-sunken text-ink-2", bug: "bg-bad-wash text-bad", idea: "bg-ok-wash text-ok" };

export function TeamConsole() {
  const flow = useFlow();
  const [filter, setFilter] = useState<"open" | "answered" | "all">("open");
  const all = teamRequests(flow);
  const open = all.filter((r) => r.status === "open");
  const list = (filter === "all" ? all : all.filter((r) => r.status === filter)).slice().sort((a, b) => (a.status === b.status ? b.at.localeCompare(a.at) : a.status === "open" ? -1 : 1));

  return (
    <PublicFrame width="lg" mark={{ text: "SV", name: "ScholarVault team console" }}>
      <div className="mx-auto flex max-w-3xl flex-col gap-5 py-8">
        <header>
          <span className="rounded-full bg-sunken px-2 py-0.5 text-[10.5px] font-medium text-ink-3">Sample console</span>
          <h1 className="mt-2 text-[22px] font-semibold tracking-tight text-ink">Requests to the team</h1>
          <p className="mt-1 text-[13px] text-ink-2">
            {open.length ? `${open.length} waiting for an answer. We promise two working days.` : "Nothing waiting. Answers have gone to everyone who asked."} Your answer reaches the researcher's inbox.
          </p>
        </header>

        <div className="flex gap-1 self-start rounded-xl border border-line bg-surface p-1" role="tablist" aria-label="Which requests">
          {FILTERS.map((f) => (
            <button key={f.id} type="button" role="tab" aria-selected={filter === f.id} onClick={() => setFilter(f.id)} className="relative rounded-lg px-3 py-1.5 text-[12.5px] font-medium text-ink-3 aria-selected:text-paper">
              {filter === f.id && <motion.span layoutId="team-filter" className="absolute inset-0 rounded-lg bg-ink" transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
              <span className="relative">
                {f.label}
                {f.id === "open" && open.length > 0 && <span className="num ml-1.5">{open.length}</span>}
              </span>
            </button>
          ))}
        </div>

        {list.length === 0 ? (
          <div className="flex flex-col items-center rounded-2xl border border-dashed border-line py-12 text-center">
            <Inbox className="size-5 text-ink-3" />
            <p className="mt-2 text-[13px] font-medium text-ink">Nothing here</p>
            <p className="text-[12px] text-ink-3">Ask something from the researcher's Help page and it arrives here.</p>
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            <AnimatePresence initial={false}>
              {list.map((r) => (
                <motion.li key={r.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }}>
                  <Request r={r} />
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        )}
      </div>
    </PublicFrame>
  );
}

function Request({ r }: { r: TeamRequest }) {
  const [answer, setAnswer] = useState("");
  const Icon = r.topic === "expert_review" || r.topic === "evidence" ? ShieldQuestion : LifeBuoy;
  return (
    <article className="rounded-2xl border border-line bg-surface p-4 shadow-card">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-sunken text-ink-2">
          <Icon className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className={cn("rounded px-1.5 py-px text-[10.5px] font-medium", TONE[r.topic])}>{TEAM_TOPIC[r.topic]}</span>
            <span className="text-[11px] text-ink-3">
              <RelativeTime date={r.at} />
            </span>
            {r.status === "answered" && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ok">
                <CheckCheck className="size-3.5" /> Answered
              </span>
            )}
          </div>
          <p className="mt-1 text-[14px] font-semibold text-ink">{r.subject}</p>
          <p className="mt-0.5 whitespace-pre-wrap text-[12.5px] leading-relaxed text-ink-2">{r.body}</p>
          {r.ref && <p className="mt-1 font-mono text-[11px] text-ink-3">{r.ref}</p>}
        </div>
      </div>
      {r.status === "answered" ? (
        <div className="mt-3 rounded-xl bg-sunken/70 px-3 py-2.5">
          <p className="text-[11px] font-medium text-ink-3">
            Your answer{r.answeredAt && <> · <RelativeTime date={r.answeredAt} /></>}
          </p>
          <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink">{r.answer}</p>
        </div>
      ) : (
        <form
          className="mt-3 flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!answer.trim()) return;
            answerTeam(r.id, answer.trim());
            toast.success("Answer sent", { description: "It's in their inbox now." });
          }}
        >
          <Textarea value={answer} onValueChange={setAnswer} minRows={2} maxRows={8} placeholder="What you found, and what they should do next. Plain words; it goes to their inbox." aria-label={`Answer to ${r.subject}`} />
          <Button type="submit" size="sm" className="self-end" disabled={!answer.trim()}>
            Send the answer
          </Button>
        </form>
      )}
    </article>
  );
}
