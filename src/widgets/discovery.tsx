import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, BookMarked, BookOpen, Bookmark, Check, Flame, Radio, RefreshCw, X } from "lucide-react";
import { Widget } from "./kit";
import { useLocalChoice } from "@/app/use-local-choice";
import { useProfile, isSampleProfile } from "@/app/profile/profile";
import { useResearcherOverview } from "@/app/real/researcher";
import { useResearchJobs } from "@/app/research-jobs";
import { useDemo } from "@/app/demo";
import { Button } from "@/components/ui/button";

type Paper = { doi: string; title: string; journal: string };
export type Search = { weekly?:boolean; term: string; total: number; papers: Paper[]; at: string };
type RecordItem = { DOI?: string; title?: string[]; "container-title"?: string[] };
const input = "w-full rounded-xl border border-line bg-paper px-3 py-2 text-sm text-ink";
const small = "text-xs leading-5 text-ink-2";
const topicKey = "followed-topics";
const searchKey = "topic-results";

async function findPapers(term: string, weekly: boolean) {
  const now = new Date();
  const since = new Date(now.getTime() - 6 * 86400000);
  const date = (d: Date) => d.toISOString().slice(0, 10);
  const filter = "type:journal-article,until-pub-date:" + date(now) + (weekly ? ",from-pub-date:" + date(since) : "");
  const params = new URLSearchParams({ "query.title": term, filter, rows: "30", select: "DOI,title,container-title" });
  const response = await fetch("https://api.crossref.org/works?" + params, {
    credentials: "omit",
    referrerPolicy: "no-referrer",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw Error("lookup");
  const data = (await response.json()).message as { items: RecordItem[]; "total-results": number };
  const papers: Paper[] = [];
  for (const item of data.items) {
    const title = item.title?.[0]?.replace(/<[^>]*>/g, "").trim();
    if (title && item.DOI?.startsWith("10.")) papers.push({ title, doi: item.DOI, journal: item["container-title"]?.[0] ?? "" });
  }
  return { weekly, term, at: now.toISOString(), total: data["total-results"], papers };
}

export function useLookup() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const run = async (term: string, weekly: boolean, onSuccess: (s: Search) => void) => {
    if (!term.trim() || busy) return;
    setError(false);
    setBusy(true);
    try {
      onSuccess(await findPapers(term.trim(), weekly));
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };
  return {
    run,
    busy,
    message: busy ? (
      <p role="status" className={small}>
        Searching Crossref…
      </p>
    ) : error ? (
      <p role="alert" className="text-xs text-bad">
        Crossref didn’t respond. Check your connection and retry.
      </p>
    ) : null,
  };
}
export function TopicPicker() {
  const [topics, setTopics] = useLocalChoice<string[]>(topicKey, []);
  const [term, setTerm] = useState("");
  const [demo] = useDemo();
  const profile = useProfile();
  const areas = !demo && isSampleProfile(profile) ? [] : profile.areas;
  const pick = (text: string) => {
    const t = text.trim();
    if (!t || topics.length >= 5 || topics.some((v) => v.toLowerCase() === t.toLowerCase())) return;
    setTopics([...topics, t]);
    setTerm("");
  };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {[...new Set([...areas, "Machine learning", "Biology", "Research integrity"])]
          .filter((t) => !topics.includes(t))
          .slice(0, 3)
          .map((t) => (
            <button
              key={t}
              onClick={() => pick(t)}
              className="max-w-full break-words rounded-full border border-line px-2.5 py-1.5 text-left text-xs"
            >
              + {t}
            </button>
          ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          pick(term);
        }}
        className="flex items-center gap-2"
      >
        <input
          aria-label="Research topic"
          className={input + " min-w-0"}
          maxLength={80}
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder="Enter a topic"
        />
        <Button type="submit" size="sm" disabled={!term.trim() || topics.some((t) => t.toLowerCase() === term.trim().toLowerCase())}>
          Follow
        </Button>
      </form>
    </div>
  );
}
export function PaperLink({ paper }: { paper: Paper }) {
  return (
    <a
      className="block min-w-0 break-words text-[13px] font-medium leading-[1.4] hover:underline"
      target="_blank"
      rel="noopener noreferrer"
      href={"https://doi.org/" + encodeURI(paper.doi).replaceAll("#", "%23").replaceAll("?", "%3F")}
    >
      {paper.title} <ArrowUpRight className="inline size-3.5" />
    </a>
  );
}
export function Pulse() {
  const [topics, setTopics] = useLocalChoice<string[]>(topicKey, []);
  const [results, save] = useLocalChoice<Search[]>(searchKey, []);
  const [adding, setAdding] = useState(false);
  const [expanded, setExpanded] = useState("");
  const lookup = useLookup();
  return (
    <Widget title="Topic pulse" icon={<Flame />} meta={topics.length + "/5 topics"} state="active">
      <div className="space-y-3">
        {topics.map((t) => {
          const latest = results.find((r) => r.term === t);
          return (
            <div key={t} className="border-b border-line pb-2">
              <div className="flex items-center gap-1">
                <button
                  className="min-w-0 flex-1 break-words text-left text-[13px] font-semibold"
                  disabled={!latest}
                  onClick={() => setExpanded(expanded === t ? "" : t)}
                >
                  {t}
                </button>
                <button
                  disabled={lookup.busy}
                  aria-label={"Refresh papers on " + t}
                  className="flex items-center gap-1 rounded-full border border-line px-2 py-1.5 text-xs"
                  onClick={() =>
                    lookup.run(t, true, (r) => {
                      save([r, ...results.filter((v) => v.term !== t)].slice(0, 5));
                      setExpanded(t);
                    })
                  }
                >
                  <RefreshCw className="size-3" />
                  {latest ? "Refresh" : "Find papers"}
                </button>
                <button
                  disabled={lookup.busy}
                  aria-label={"Unfollow " + t}
                  className="p-2"
                  onClick={() => {
                    setTopics(topics.filter((a) => a !== t));
                    save(results.filter((r) => r.term !== t));
                  }}
                >
                  <X className="size-4" />
                </button>
              </div>
              {latest && (
                <button onClick={() => setExpanded(expanded === t ? "" : t)} className={small}>
                  {latest.total.toLocaleString()} title matches · 7 days to {latest.at.slice(0, 10)}
                </button>
              )}
              {latest && expanded === t && (
                <div className="mt-2 space-y-2">
                  {latest.papers.slice(0, 3).map((p) => (
                    <PaperLink key={p.doi} paper={p} />
                  ))}
                </div>
              )}
            </div>
          );
        })}
        {lookup.message}
        {topics.length === 0 && <p className={small}>Follow up to five topics to tailor Stories and Read next.</p>}
        {topics.length < 5 &&
          (!topics.length || adding ? (
            <TopicPicker />
          ) : (
            <button className="text-xs font-medium text-brand-ink" onClick={() => setAdding(true)}>
              + Follow another topic
            </button>
          ))}
        <p className="text-[11px] text-ink-3">Saved on this device. Find papers sends only the topic to Crossref.</p>
      </div>
    </Widget>
  );
}

const starter: Paper[] = [
  { title: "Ten Simple Rules for Writing a Literature Review", journal: "PLOS Computational Biology", doi: "10.1371/journal.pcbi.1003149" },
  {
    title: "Ten Simple Rules for Reproducible Computational Research",
    journal: "PLOS Computational Biology",
    doi: "10.1371/journal.pcbi.1003285",
  },
  { title: "Highly accurate protein structure prediction with AlphaFold", journal: "Nature", doi: "10.1038/s41586-021-03819-2" },
];

export function Reading() {
  const [topics, setTopics] = useLocalChoice<string[]>(topicKey, []);
  const [results, save] = useLocalChoice<Search[]>(searchKey, []);
  const [kept, keep] = useLocalChoice<Paper[]>("kept-papers", []);
  const [skipped, skip] = useLocalChoice<string[]>("skip-papers", []);
  const [saved, toggle] = useState(false);
  const lookup = useLookup();
  const [choose, setChoose] = useState(false);
  const papers = topics.length ? results.filter((r) => topics.includes(r.term)).flatMap((r) => r.papers) : starter;
  const list = saved
    ? kept
    : papers
        .filter((p, i) => papers.findIndex((a) => a.doi === p.doi) === i && !skipped.includes(p.doi) && !kept.some((k) => k.doi === p.doi))
        .slice(0, 3);
  return (
    <Widget
      title="Read next"
      icon={<BookOpen />}
      meta={!topics.length && !saved ? "Editor’s picks" : undefined}
      state="active"
      actions={
        <button className="px-1 py-2 text-xs" onClick={() => toggle(!saved)}>
          {saved ? "Back" : "Saved · " + kept.length}
        </button>
      }
    >
      <div className="divide-y divide-line">
        {list.map((p) => (
          <div key={p.doi} className="py-2.5">
            <PaperLink paper={p} />
            <p className={small}>{p.journal}</p>
            <div className="mt-1 flex items-center gap-3 text-xs">
              <button
                className="flex items-center gap-1 py-1.5 font-medium"
                onClick={() => keep(saved ? kept.filter((k) => k.doi !== p.doi) : [p, ...kept])}
              >
                <Bookmark className="size-3.5" />
                {saved ? "Remove" : "Save here"}
              </button>
              {!saved && <button onClick={() => skip([...skipped, p.doi])}>Skip</button>}
            </div>
          </div>
        ))}
      </div>
      {!list.length && (
        <p className={small + " mb-2"}>
          {saved
            ? "Your saved papers will appear here."
            : topics.length
              ? results.length
                ? "No more papers in this selection. Try another topic or refresh your search."
                : "Search your topics for papers from the last seven days."
              : "You’ve reached the end of this selection."}
        </p>
      )}
      {!saved &&
        !topics.length &&
        (choose ? (
          <TopicPicker />
        ) : (
          <button onClick={() => setChoose(true)} className="mt-1 rounded-full border border-line px-3 py-2 text-xs font-medium">
            Choose my topics
          </button>
        ))}
      {!saved && topics.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {topics.map((t) => (
            <button
              disabled={lookup.busy}
              className="max-w-full break-words rounded-xl border border-line px-3 py-2 text-xs"
              key={t}
              onClick={() => lookup.run(t, true, (r) => save([r, ...results.filter((v) => v.term !== t)].slice(0, 5)))}
            >
              Search Crossref · {t}
            </button>
          ))}
        </div>
      )}
      {lookup.message}
      {!saved && topics.length > 0 && (
        <button onClick={() => setChoose(!choose)} className="mt-2 mr-3 py-1 text-xs font-medium text-brand-ink">
          Manage topics
        </button>
      )}
      {!saved && topics.length > 0 && choose && (
        <div className="mt-2">
          {topics.map((t) => (
            <button
              className="mr-1 mb-1 inline-flex items-center gap-1 rounded-lg border border-line px-2 py-1 text-xs"
              key={t}
              aria-label={"Remove " + t}
              onClick={() => {
                setTopics(topics.filter((v) => v !== t));
                save(results.filter((r) => r.term !== t));
              }}
            >
              {t}
              <X className="size-3" />
            </button>
          ))}
          {topics.length < 5 && <TopicPicker />}
        </div>
      )}
      {!saved && !!skipped.length && (
        <button className="mt-2 text-xs underline" onClick={() => skip([])}>
          Restore skipped papers
        </button>
      )}
      {saved && <p className="mt-2 text-[11px] text-ink-3">Saved in this browser only.</p>}
    </Widget>
  );
}

export function Updates() {
  const overview = useResearcherOverview();
  const jobs = useResearchJobs();
  const [results] = useLocalChoice<Search[]>(searchKey, []);
  const [saved] = useLocalChoice<string[]>("story-saved", []);
  const lines = [
    ...(overview.data?.submissions ?? []).map((s) => ({
      title: s.title,
      detail: s.decision ?? s.screening ?? "Submitted",
      at: s.updatedAt,
      page: "papers",
    })),
    ...(overview.data?.checks?.recent ?? []).map((s) => ({ title: s.title || s.domain, detail: "Conference check", at: s.at, page: "venue" })),
    ...(overview.data?.drafts ?? []).map((d) => ({
      title: d.title || "Untitled draft",
      detail: "Draft updated",
      at: d.updatedAt,
      page: d.kind === "manuscript" ? "studio" : "polish",
    })),
  ]
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, 3);
  return (
    <Widget title="Research updates" state="active" icon={<Radio />}>
      <div className="space-y-2 text-[13px]">
        {lines.map((l, i) => (
          <Link key={i} className="block border-b border-line pb-2" to="/$space/$page" params={{ space: "research", page: l.page }}>
            <span className={small}>
              {l.detail} · {l.at.slice(0, 10)}
            </span>
            <span className="block font-medium">{l.title}</span>
          </Link>
        ))}
        {jobs
          .filter((j) => j.status === "done")
          .slice(0, 2)
          .map((j) => (
            <Link className="block" key={j.id} to="/$space/$page" params={{ space: "research", page: j.tool }} search={{ task: j.id } as never}>
              {j.title} · {j.step} ↗
            </Link>
          ))}
        {results.slice(0, 2).map((r) => (
          <p key={r.term}>
            {r.term} · {r.total} Crossref matches as of {r.at.slice(0, 10)}
          </p>
        ))}
        {!!saved.length && <p>{saved.length} saved in Research Stories</p>}
        {overview.error ? (
          <p>Couldn’t load account activity.</p>
        ) : overview.isLoading ? (
          <p>Loading account activity…</p>
        ) : (
          !lines.length &&
          !results.length &&
          !saved.length &&
          !jobs.length && <p className={small}>Drafts, submissions, checks and saved stories will appear here.</p>
        )}
        <Link
          to="/$space/$page"
          params={{ space: "research", page: "inbox" }}
          className="inline-flex items-center gap-1 py-1 font-medium text-brand-ink"
        >
          Open inbox <ArrowUpRight className="size-3.5" />
        </Link>
      </div>
    </Widget>
  );
}

export function JournalFinder() {
  const { data } = useResearcherOverview();
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<Search>();
  const lookup = useLookup();
  const [saved, save] = useLocalChoice<string[]>("journal-shortlist", []);
  const groups = new Map<string, Paper[]>();
  for (const p of results?.papers ?? []) if (p.journal) groups.set(p.journal, [...(groups.get(p.journal) ?? []), p]);
  return (
    <Widget title="Journal matches" icon={<BookMarked />} state="active">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          lookup.run(term, false, setResults);
        }}
        className="space-y-2"
      >
        <p className={small}>Find journals that published articles on your topic.</p>
        {!!data?.drafts?.length && (
          <select
            className={input}
            aria-label="Select draft to suggest keywords"
            defaultValue=""
            onChange={(e) => {
              const selected = data.drafts.find((d) => d.id === e.target.value);
              setTerm(
                selected?.title
                  ?.split(/\s+/)
                  .filter((w) => w.length > 4)
                  .slice(0, 5)
                  .join(" ") ?? "",
              );
            }}
          >
            <option value="">Use keywords from a draft</option>
            {data.drafts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title || "Untitled draft"}
              </option>
            ))}
          </select>
        )}
        <input
          aria-label="Journal keywords"
          className={input}
          placeholder="e.g. federated learning"
          value={term}
          maxLength={120}
          onChange={(e) => setTerm(e.target.value)}
        />
        <p className="text-[11px] text-ink-3">Only these keywords are sent to Crossref when you search.</p>
        <Button type="submit" disabled={!term.trim() || lookup.busy} size="sm">
          Search journals
        </Button>
      </form>
      {lookup.message}
      {results && (
        <div className="mt-3 divide-y divide-line">
          <p className={small}>
            {groups.size
              ? "Based on " + results.papers.length + " article matches for “" + results.term + "”. Review scope and fees with each publisher."
              : "No journal records found. Try broader keywords."}
          </p>
          {[...groups]
            .sort((a, b) => b[1].length - a[1].length)
            .slice(0, 5)
            .map(([name, items]) => (
              <div key={name} className="py-3">
                <div className="mb-1 flex items-start justify-between gap-2 text-sm font-semibold">
                  <span>{name}</span>
                  <button
                    className="shrink-0 p-1"
                    aria-label={"Shortlist " + name}
                    aria-pressed={saved.includes(name)}
                    onClick={() => save(saved.includes(name) ? saved.filter((t) => t !== name) : [...saved, name])}
                  >
                    {saved.includes(name) ? <Check className="size-4" /> : <Bookmark className="size-4" />}
                  </button>
                </div>
                <PaperLink paper={items[0]} />
              </div>
            ))}
        </div>
      )}
      {saved.length > 0 && (
        <details className="mt-3 text-xs">
          <summary className="cursor-pointer">Local shortlist · {saved.length}</summary>
          {saved.map((s) => (
            <button className="flex w-full justify-between py-2 text-left" key={s} onClick={() => save(saved.filter((t) => t !== s))}>
              {s}
              <X className="size-4 shrink-0" />
            </button>
          ))}
        </details>
      )}
    </Widget>
  );
}
