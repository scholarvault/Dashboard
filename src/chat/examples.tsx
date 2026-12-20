import { useState } from "react";
import { DraftCard } from "./draft-blocks";
import { LiveCardsView, type LiveCards } from "./live-cards";
import { AuditChanges, PlanDialog, ResearchProgress } from "./research-plan";
import type { Audit } from "./audit-card";

const samples = ["Draft", "Sources", "Conferences", "Journals", "References", "Plan", "Activity", "Changes"];
const question = "How does solar storage perform in coastal microgrids?";
const papers = ["Battery life in coastal microgrids", "Storage under variable loads", "Solar storage in rural clinics"].map((title, i) => ({
  title,
  authors: [["A. Rao", "M. Sen"], ["A. Rao", "L. Lee"], ["M. Sen"]][i],
  year: 2025 - i,
  doi: "10.1234/sample." + i,
  snippet: [
    "A cohort of 48 households was monitored. We compared two systems in a field trial. Output increased by 12%. A limitation was the short follow-up.",
    "A simulation compared 22 sites. Battery losses declined by 7%.",
    "Records from 16 clinics were analysed.",
  ][i],
}));
const cards: Record<string, LiveCards[]> = {
  Sources: [{ kind: "papers", data: papers }],
  Conferences: [
    {
      kind: "conferences",
      data: ["Energy Systems Forum", "Applied Power Summit", "Microgrid Symposium"].map((title, i) => ({
        title,
        city: ["Chennai", "Kochi", "Pune"][i],
        country: "India",
        starts: "2027-04-22",
        mode: i ? "online" : "hybrid",
        deadline_state: "unknown",
      })),
    },
  ],
  Journals: [
    {
      kind: "journal",
      data: ["Solar Systems", "Power Review", "Energy Letters"].map((name, i) => ({
        name,
        id: name,
        publisher: "Sample Press",
        apcUsd: [650, 1250, null][i],
        openAccess: i !== 1,
      })),
    },
  ],
  References: [
    {
      kind: "citations",
      data: {
        total: 3,
        ok: 1,
        missing: 1,
        retracted: 0,
        differs: 1,
        refs: ["ok", "missing", "differs"].map((status, i) => ({ n: i + 1, status, wrote: papers[i].title, fields: ["Year"] })),
      },
    },
  ],
};
const previous: Audit = {
  name: "Energy Systems Forum",
  url: "https://example.org/forum",
  domain: "example.org",
  plan: "free",
  found: "link",
  verdict: "careful",
  verdictLabel: "Check first",
  why: "Proceedings publisher needs confirmation.",
  checkedAt: "2026-12-18T10:00:00Z",
  areas: [{ id: "venue", title: "Venue", level: 2, label: "Unclear", line: "Room unconfirmed" }],
  actions: [],
  organiser: { name: "Sample team", line: null, reports: 0 },
  indexingWarning: null,
  score: 68,
  total: 5,
  checked: 4,
  reportId: null,
  reused: false,
  left: null,
};

export default function Examples() {
  const [tab, setTab] = useState("Draft");
  const [plan, setPlan] = useState(false);
  const [prompt, setPrompt] = useState(question);
  return (
    <div className="h-full overflow-y-auto px-3 pt-5 pb-32">
      <div className="mx-auto max-w-2xl space-y-4">
        <h2 className="text-lg font-semibold">Explore Ask AI</h2>
        <p className="text-xs text-ink-2">Local sample · Fictional sources and prices · No requests or credits. Changes reset when you leave a sample.</p>
        <div className="flex flex-wrap gap-1.5">
          {samples.map((s) => (
            <button
              className="rounded-full border border-line bg-surface px-3 py-2 text-xs aria-pressed:bg-ink aria-pressed:text-surface"
              key={s}
              aria-pressed={tab === s}
              onClick={() => setTab(s)}
            >
              {s}
            </button>
          ))}
        </div>
        {tab === "Draft" && (
          <DraftCard text="We measured battery performance in 48 households. Output increased by 12% over the study period [1]." limit={150} />
        )}
        {cards[tab] && <LiveCardsView key={tab} cards={cards[tab]} answer="Output increased in the field trial (10.1234/sample.0)." />}
        {tab === "Plan" && (
          <>
            <p className="whitespace-pre-wrap text-sm">{prompt}</p>
            <button className="rounded-full bg-ink px-4 py-2 text-sm text-surface" onClick={() => setPlan(true)}>
              Plan research
            </button>
            {plan && (
              <PlanDialog
                previewLabel="Preview prompt"
                initial={question}
                planning
                files={[]}
                live={false}
                close={() => setPlan(false)}
                send={(p) => {
                  setPrompt(p);
                  setPlan(false);
                }}
              />
            )}
          </>
        )}
        {tab === "Activity" && (
          <ResearchProgress
            labels={{ papers: "Search papers", doi: "Resolve DOI" }}
            steps={[
              { name: "papers", status: "done", detail: "3 papers" },
              { name: "doi", status: "done", detail: "Record found" },
            ]}
            estimate={1}
            charged={1}
            streaming={false}
          />
        )}
        {tab === "Changes" && (
          <AuditChanges
            history={[previous]}
            current={{
              ...previous,
              score: 79,
              checkedAt: "2026-12-20T10:00:00Z",
              areas: [{ ...previous.areas[0], level: 4, label: "Confirmed", line: "Room confirmed by host" }],
            }}
          />
        )}
      </div>
    </div>
  );
}
