import { Link } from "@tanstack/react-router";
import { ArrowUpRight, CircleAlert, CircleCheck, Clock3, LoaderCircle, X } from "lucide-react";
import { dismissJob, useResearchJobs } from "@/app/research-jobs";
import { useMyChecks } from "@/app/real/researcher";
import { useDemo } from "@/app/demo";
import { Widget } from "./kit";

const names = { venue: "Conference check", integrity: "Integrity check", cite: "Citation audit" };

export function RunningWidget() {
  const jobs = useResearchJobs();
  const [demo] = useDemo();
  const checks = useMyChecks(20);
  const current = jobs.filter((j) => j.status === "running");
  const recent = jobs.filter((j) => j.status !== "running");
  const last = checks.data?.items?.[0];
  return (
    <Widget
      title="Running for you"
      icon={<Clock3 />}
      state="active"
      meta={jobs.length ? [current.length + " running", recent.length + " recent"].join(" · ") : "This tab"}
    >
      <div className="divide-y divide-line">
        {[...current, ...recent].map((j) => {
          const working = j.status === "running";
          const progress = j.progress;
          return (
            <div key={j.id} className="py-2.5 first:pt-0 last:pb-0">
              <div className="flex items-start gap-2">
                {working ? (
                  <LoaderCircle className="mt-0.5 size-4 shrink-0 text-brand motion-safe:animate-spin" />
                ) : j.status === "failed" ? (
                  <CircleAlert className="mt-0.5 size-4 shrink-0 text-bad" />
                ) : (
                  <CircleCheck className="mt-0.5 size-4 shrink-0 text-ok" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="break-words text-[13px] font-semibold">
                    {names[j.tool]}
                    {j.title !== names[j.tool] && <span className="font-normal text-ink-2"> · {j.title}</span>}
                  </p>
                  <p className="mt-0.5 text-xs text-ink-2" role="status">
                    {j.step}
                  </p>
                  {!working && (
                    <Link
                      className="mt-1 inline-flex items-center gap-1 py-1 text-xs font-semibold text-brand-ink"
                      to="/$space/$page"
                      params={{ space: "research", page: j.tool }}
                      search={{ task: j.id } as never}
                    >
                      {j.status === "done" ? "View result" : "Open tool"}
                      <ArrowUpRight className="size-3.5" />
                    </Link>
                  )}
                </div>
                {!working && (
                  <button
                    className="grid size-7 place-items-center rounded-full hover:bg-sunken"
                    aria-label={"Dismiss " + j.title}
                    onClick={() => dismissJob(j.id)}
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </div>
              {progress && progress.total > 0 && (
                <div className="mt-2 flex items-center gap-2 text-xs">
                  <progress
                    className="h-1.5 flex-1 accent-current"
                    aria-label="Reference batches completed"
                    value={progress.completed}
                    max={progress.total}
                  />
                  {progress.completed}/{progress.total}
                </div>
              )}
            </div>
          );
        })}
        {!jobs.length && (
          <div className="text-xs leading-5 text-ink-2">
            {last ? <p>Latest conference check · {last.domain}</p> : <p>Start a check and return here to follow it. Keep this tab open.</p>}
            <div className="mt-2 flex flex-wrap gap-2">
              {Object.entries(names).map(([page, name]) => (
                <Link
                  key={page}
                  className="rounded-full border border-line px-3 py-1.5 font-medium text-ink hover:bg-sunken"
                  to="/$space/$page"
                  params={{ space: "research", page }}
                >
                  {name}
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>
      {(jobs.length > 0 || demo) && (
        <p className="mt-3 text-[11px] text-ink-3">
          {demo ? "Sample runs stay in demo mode." : "Results stay here until this tab closes or reloads."}
        </p>
      )}
    </Widget>
  );
}
