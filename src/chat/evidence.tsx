import { useState } from "react";
import { ArrowUpRight, Network, Table2, ScanSearch, X, Download } from "lucide-react";
import type { Paper } from "./paper-explorer";

type Row = Paper & { key: string; title: string; doi: string; year: string; inAnswer: boolean };
const columns = ["Cohort", "Sample size", "Method", "Findings", "Caveats"];
const clues = [
  /cohort|participants|patients|households|respondents/i,
  /\b(?:n\s*=\s*\d+|\d+ (?:subjects|patients|cases|adults|participants|households|sites|clinics|students|samples))\b/i,
  /\b(trial|simulation|review|survey|analysis|regression|experiment|interviews?|randomized|randomised)\b/i,
  /\b(found|results?|showed|increased|improved|declined|decreased|associated|reduced|higher|lower)\b/i,
  /limitation|limited|bias|caution|uncertain|small sample/i,
];
const excerpts = (p: Row) => columns.map((_, i) => p.snippet?.split(/(?<=[.!?])\s+/).find((s) => clues[i].test(s)) ?? "");
const chip =
  "inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-2 text-xs font-medium aria-pressed:bg-ink aria-pressed:text-surface";
function save(rows: Row[]) {
  const content = rows.map((p) => [p.title, p.doi, p.year, ...excerpts(p)]);
  const csv = [["Title", "DOI", "Year", ...columns.map((c) => c + " (excerpt candidate)")], ...content]
    .map((row) => row.map((s) => '"' + (/^\s*[=+@-]/.test(s) ? "'" : "") + s.replaceAll('"', '""') + '"').join(","))
    .join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = "evidence-excerpts.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

export function Evidence({ rows, answer }: { rows: Row[]; answer: string }) {
  const [tab, setTab] = useState("");
  const [key, setKey] = useState("");
  const [query, setQuery] = useState("");
  const [field, setField] = useState("");
  const [references, setReferences] = useState<Record<string, string[] | "loading" | "error">>({});
  const [checking, check] = useState(false);
  async function loadReferences(doi: string) {
    check(false);
    setReferences((s) => ({ ...s, [doi]: "loading" }));
    try {
      const response = await fetch("https://api.crossref.org/works/" + encodeURIComponent(doi), {
        credentials: "omit",
        referrerPolicy: "no-referrer",
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw Error("Lookup failed");
      const data = await response.json();
      if (data?.message?.DOI?.toLowerCase() !== doi.toLowerCase()) throw Error("No matching record");
      const refs: string[] = (data.message.reference ?? []).flatMap((r: { DOI?: string }) => (typeof r?.DOI === "string" ? [r.DOI.toLowerCase()] : []));
      setReferences((s) => ({ ...s, [doi]: refs }));
    } catch {
      setReferences((s) => ({ ...s, [doi]: "error" }));
    }
  }
  const [chosenColumn, choose] = useState(0);
  const paper = rows.find((p) => p.key === key) ?? rows[0];
  const filtered = rows.filter((p) => [p.title, p.snippet, p.year, p.authors?.join(" ")].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const context = paper?.inAnswer ? answer.split(/\n|(?<=[!?\.])\s+/).find((s) => s.toLowerCase().includes(paper.doi.toLowerCase())) : undefined;
  const select = (r: Row, highlight = "") => {
    setKey(r.key);
    setField(highlight);
    check(false);
  };
  if (!paper) return null;
  const idx = field ? (paper.snippet?.indexOf(field) ?? -1) : -1;
  const center = 155,
    radius = 110;
  const angle = (i: number) => (i * 2 * Math.PI) / rows.length;
  const linked = rows.flatMap((p, i) => {
    const refs = references[p.doi];
    if (!Array.isArray(refs)) return [];
    return rows.flatMap((other, j) => (i !== j && other.doi && refs.includes(other.doi.toLowerCase()) ? [{ i, j }] : []));
  });
  const record = references[paper.doi];
  const shared = rows.flatMap((p, i) =>
    rows.slice(i + 1).flatMap((other, n) => {
      const names = p.authors?.filter((a) => a.trim().length > 2 && other.authors?.includes(a)) ?? [];
      return names.length ? [{ i, j: i + n + 1, names }] : [];
    }),
  );
  return (
    <div className="border-t border-line">
      <div className="flex flex-wrap gap-1.5 px-3 py-2">
        {(["Sources", "Matrix", "Map"] as const).map((t, i) => {
          const Icon = [ScanSearch, Table2, Network][i];
          return (
            <button
              key={t}
              type="button"
              className={chip}
              aria-pressed={tab === t}
              onClick={() => {
                check(false);
                setTab(tab === t ? "" : t);
                setField("");
                setQuery("");
              }}
            >
              <Icon className="size-3.5" />
              {t}
            </button>
          );
        })}
      </div>
      {tab && (
        <div className="space-y-3 border-t border-line bg-paper p-3 text-xs">
          <div className="flex items-center justify-between">
            <h4 className="font-semibold text-sm">{tab === "Sources" ? "Source inspector" : tab === "Matrix" ? "Evidence matrix" : "Source map"}</h4>
            <button onClick={() => setTab("")} aria-label="Close evidence" className="grid size-8 place-items-center">
              <X className="size-4" />
            </button>
          </div>
          {tab === "Sources" && (
            <div className="flex flex-wrap gap-1">
              {rows.map((r, i) => (
                <button key={r.key} onClick={() => select(r)} className={chip} aria-pressed={r === paper}>
                  {i + 1} · {r.year || "Unknown"}
                </button>
              ))}
            </div>
          )}
          {tab === "Map" && (
            <>
              <div
                className="relative mx-auto aspect-square w-full max-w-[310px] rounded-xl border border-line bg-surface"
                style={{ backgroundImage: "radial-gradient(#a28c6530 1px, transparent 1px)", backgroundSize: "14px 14px" }}
              >
                <svg viewBox="0 0 310 310" className="absolute inset-0 size-full" aria-hidden>
                  <circle cx={center} cy={center} r={radius} fill="none" stroke="currentColor" opacity=".09" />
                  {shared.map(({ i, j }) => (
                    <path
                      key={i + "-" + j}
                      d={
                        "M " +
                        (center + radius * Math.sin(angle(i))) +
                        " " +
                        (center - radius * Math.cos(angle(i))) +
                        " Q " +
                        center +
                        " " +
                        (center - radius * 0.4) +
                        " " +
                        (center + radius * Math.sin(angle(j))) +
                        " " +
                        (center - radius * Math.cos(angle(j)))
                      }
                      fill="none"
                      stroke="#b07725"
                      strokeWidth={2}
                      opacity={rows[i] === paper || rows[j] === paper ? 0.9 : 0.13}
                    />
                  ))}
                  {linked.map(({ i, j }) => (
                    <line
                      key={i + "c" + j}
                      x1={center + radius * Math.sin(angle(i))}
                      y1={center - radius * Math.cos(angle(i))}
                      x2={center + radius * Math.sin(angle(j))}
                      y2={center - radius * Math.cos(angle(j))}
                      stroke="#197553"
                      strokeWidth="3"
                    />
                  ))}
                  {rows.map((p, i) => {
                    const a = (i * 2 * Math.PI) / rows.length;
                    return (
                      <line
                        key={p.key}
                        x1={center}
                        y1={center}
                        x2={center + radius * Math.sin(a)}
                        y2={center - radius * Math.cos(a)}
                        stroke="currentColor"
                        strokeDasharray={p.inAnswer ? undefined : "3 5"}
                        opacity={p.inAnswer ? 0.8 : 0.3}
                      />
                    );
                  })}
                </svg>
                <span className="absolute left-1/2 top-1/2 grid size-[28%] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-ink text-surface">
                  Answer
                </span>
                {rows.map((p, i) => {
                  const a = (i * 2 * Math.PI) / rows.length;
                  return (
                    <button
                      type="button"
                      key={p.key}
                      aria-label={"Inspect " + p.title}
                      aria-pressed={p === paper}
                      onClick={() => select(p)}
                      style={{ left: 50 + 35.5 * Math.sin(a) + "%", top: 50 - 35.5 * Math.cos(a) + "%" }}
                      className="absolute grid size-[18%] -translate-x-1/2 -translate-y-1/2 place-content-center rounded-full border border-line bg-paper text-center font-medium shadow-card aria-pressed:border-brand aria-pressed:bg-brand-wash"
                    >
                      <b>{i + 1}</b>
                      <span className="text-[10px]">{p.year}</span>
                    </button>
                  );
                })}
              </div>
              <p className="text-ink-2">
                Dark lines mark DOIs in the answer. Dotted lines show other results. Gold curves connect matching author names. Green lines show Crossref
                citation matches.
              </p>
              {linked.map(({ i, j }) => (
                <button key={i + "c" + j} className={chip} onClick={() => select(rows[j])}>
                  Source {i + 1} cites {j + 1}
                </button>
              ))}
              {paper.doi && !new URLSearchParams(window.location.search).has("examples") && (
                <div className="space-y-2">
                  {Array.isArray(record) ? (
                    <p>
                      {record.length} reference DOIs returned for source {rows.indexOf(paper) + 1}. {linked.filter((l) => rows[l.i] === paper).length} match
                      other results here. Coverage may be incomplete.
                    </p>
                  ) : checking ? (
                    <div className="space-y-2 rounded-lg bg-surface p-3">
                      <p>Send only {paper.doi} to Crossref to check for references to other results? No AI credits.</p>
                      <button className={chip} onClick={() => check(false)}>
                        Cancel
                      </button>{" "}
                      <button className={chip} onClick={() => void loadReferences(paper.doi)}>
                        Check references
                      </button>
                    </div>
                  ) : (
                    <button disabled={record === "loading"} className={chip} onClick={() => check(true)}>
                      {record === "loading"
                        ? "Checking…"
                        : record === "error"
                          ? "Lookup failed · Retry"
                          : "Find citation links · Source " + (rows.indexOf(paper) + 1)}
                    </button>
                  )}
                </div>
              )}
            </>
          )}
          {tab === "Matrix" && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  className="min-w-0 flex-1 rounded-lg border border-line bg-surface p-2"
                  aria-label="Filter evidence"
                  placeholder="Filter by keyword or year"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setField("");
                  }}
                />
                <button type="button" disabled={!filtered.length} onClick={() => save(filtered)} className={chip}>
                  <Download className="size-3.5" />
                  CSV
                </button>
              </div>
              <p className="leading-relaxed text-ink-2">
                Suggested passages from search excerpts. Select a cell to read it in context. A dash means no passage matched. Choose a field to compare on
                small screens.
              </p>
              <label className="flex items-center justify-between gap-2 @lg:hidden">
                Compare by
                <select
                  className="rounded-lg border border-line bg-surface p-2"
                  value={chosenColumn}
                  onChange={(e) => {
                    choose(Number(e.target.value));
                    setField("");
                  }}
                >
                  {columns.map((col, i) => (
                    <option key={col} value={i}>
                      {col}
                    </option>
                  ))}
                </select>
              </label>
              <div className="max-h-72 overflow-auto rounded-xl border border-line bg-surface">
                <table className="w-full border-separate border-spacing-0 text-left text-[11px]">
                  <thead>
                    <tr>
                      {["Study", ...columns].map((c, i) => (
                        <th
                          key={c}
                          className={
                            "sticky top-0 border-b border-line bg-sunken p-2 " +
                            (!i ? "left-0 z-20" : i - 1 === chosenColumn ? "z-10" : "hidden @lg:table-cell z-10")
                          }
                        >
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((r) => (
                      <tr key={r.key}>
                        <th className="sticky left-0 min-w-24 max-w-28 border-b border-line bg-surface p-2">
                          <button onClick={() => select(r)} className="text-left">
                            {r.title} · {r.year}
                          </button>
                        </th>
                        {excerpts(r).map((x, i) => (
                          <td key={i} className={"min-w-36 border-b border-line p-1 " + (chosenColumn === i ? "" : "hidden @lg:table-cell")}>
                            {x ? (
                              <button
                                aria-label={columns[i] + " · " + r.title + " · " + x}
                                aria-pressed={paper === r && field === x}
                                onClick={() => select(r, x)}
                                className="line-clamp-3 rounded-md p-1 text-left leading-relaxed hover:bg-sunken aria-pressed:bg-brand-wash"
                              >
                                {x}
                              </button>
                            ) : (
                              "—"
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!filtered.length && <p className="p-3">No matching papers.</p>}
              </div>
            </>
          )}
          {(tab !== "Matrix" || filtered.includes(paper)) && (
            <article className="space-y-2 rounded-xl border border-line bg-surface p-3 leading-relaxed">
              <div className="flex flex-wrap gap-2 text-ink-2">
                <span>
                  Source {rows.indexOf(paper) + 1} · {paper.year || "Year unavailable"}
                </span>
                <span className="ml-auto text-brand-ink">{paper.snippet ? "Excerpt available" : "Metadata only"}</span>
              </div>
              <h5 className="text-[13px] font-semibold">{paper.title}</h5>
              <p className="text-ink-2">{paper.authors?.join(", ")}</p>
              {tab === "Map" &&
                shared
                  .filter(({ i, j }) => rows[i] === paper || rows[j] === paper)
                  .map(({ i, j, names }) => (
                    <p key={i + "-" + j}>
                      Also listed on source {(rows[i] === paper ? j : i) + 1} · {names.join(", ")}
                    </p>
                  ))}
              {context && (
                <div className="rounded-lg bg-sunken p-2">
                  <b>In the answer</b>
                  <p>{context}</p>
                </div>
              )}
              {paper.snippet && (
                <>
                  <b className="block">Retrieved excerpt</b>
                  <blockquote className="border-l-2 border-brand pl-3">
                    {idx >= 0 ? (
                      <>
                        {paper.snippet.slice(0, idx)}
                        <mark className="bg-brand-wash text-ink">{field}</mark>
                        {paper.snippet.slice(idx + field.length)}
                      </>
                    ) : (
                      paper.snippet
                    )}
                  </blockquote>
                </>
              )}
              {paper.doi ? (
                <a
                  href={"https://doi.org/" + paper.doi.split("/").map(encodeURIComponent).join("/")}
                  className="block font-medium text-brand-ink underline"
                  target="_blank"
                  rel="noreferrer"
                >
                  {paper.doi}
                  <ArrowUpRight className="inline size-3.5" />
                </a>
              ) : (
                "No DOI returned"
              )}
              <p className="text-[11px] text-ink-2">Check the original claim and retraction status before citing.</p>
            </article>
          )}
        </div>
      )}
    </div>
  );
}
