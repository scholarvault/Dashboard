import { useSyncExternalStore } from "react";
import { useLocalScope } from "./use-local-choice";
import type { Audit } from "@/chat/audit-card";
import type { IntegrityResult } from "./tools/integrity-run";
import type { CitationRun } from "./tools/CitationAudit";

type Outputs = { integrity: IntegrityResult; cite: CitationRun; venue: Audit };
type Tool = keyof Outputs;
type Job = {
  id: string;
  scope: string;
  tool: Tool;
  title: string;
  step: string;
  status: "running" | "done" | "failed";
  result?: Outputs[Tool];
  progress?: { completed: number; total: number };
};
const watchers = new Set<() => void>();
let tasks: Job[] = [];
function subscribe(fn: () => void) {
  watchers.add(fn);
  return () => {
    watchers.delete(fn);
  };
}
function emit() {
  for (const fn of watchers) fn();
}
export function useResearchJobs() {
  const scope = useLocalScope();
  const all = useSyncExternalStore(subscribe, () => tasks);
  return all.filter((j) => j.scope === scope);
}
export function dismissJob(id: string) {
  tasks = tasks.filter((j) => j.id !== id || j.status === "running");
  emit();
}

// Keep results in this tab only. Do not persist document content or send additional requests.
export function useResearchJob<K extends Tool>(tool: K) {
  const scope = useLocalScope();
  const selected = new URLSearchParams(location.search).get("task");
  const previous = tasks.find((j) => j.id === selected && j.scope === scope && j.tool === tool);
  const start = (title: string, step: string) => {
    const id = crypto.randomUUID();
    tasks = [{ id, scope, tool, title, step, status: "running" }, ...tasks];
    emit();
    function update(patch: Partial<Job>) {
      let recent = 0;
      tasks = tasks
        .map((job) => (job.id === id ? { ...job, ...patch } : job))
        .filter((job) => job.scope !== scope || job.status === "running" || ++recent <= 6);
      emit();
    }
    return {
      stage: (step: string, progress?: Job["progress"]) => update({ step, progress }),
      finish: (result: Outputs[K], step: string) => update({ status: "done", step, result, progress: undefined }),
      fail: () => update({ status: "failed", step: "Couldn’t finish · Open tool to retry", progress: undefined }),
    };
  };
  return { start, previous, result: previous?.result as Outputs[K] | undefined };
}
