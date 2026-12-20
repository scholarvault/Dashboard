/**
 * Drafts in an answer (16 Dec 2026). When the assistant writes text the user will paste (a rewritten abstract, an
 * email to an organizer, a title), it puts it between the lines ‹draft› and ‹/draft› (worker/ai.ts asks for this).
 * The answer is drawn as prose with each draft as a card: the text, its word count against a limit when the
 * question named one, and Copy. While the answer is still streaming, an open draft shows as it grows.
 * Pieces: Hairline `copy-button`, StreamingText for the prose, own card.
 */
import { useState } from "react";
import { FileText, PencilLine } from "lucide-react";
import { CopyButton } from "@/components/hairline/copy-button";
import { StreamingText } from "@/components/hairline/streaming-answer";

type Part = { kind: "prose" | "draft"; text: string; open?: boolean };

/** Prose and drafts, in order. A draft not yet closed (still streaming) is kept, marked open. */
export function splitDrafts(text: string): Part[] {
  const out: Part[] = [];
  const re = /‹draft›\s*\n?([\s\S]*?)(?:\n?\s*‹\/draft›|$)/g;
  let at = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > at) out.push({ kind: "prose", text: text.slice(at, m.index) });
    out.push({ kind: "draft", text: m[1].trim(), open: !m[0].includes("‹/draft›") });
    at = m.index + m[0].length;
    if (m[0].length === 0) break;
  }
  if (at < text.length) out.push({ kind: "prose", text: text.slice(at) });
  return out.filter((p) => p.text.trim());
}

export const hasDraft = (text: string) => text.includes("‹draft›");

const words = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;

const protectedParts = (value: string) =>
  value.match(/https?:\/\/\S+|10\.\d{4,9}\/\S+|\[[^\]\n]+\]|\([^()\n]*\b(?:19|20)\d{2}[a-z]?\b[^()\n]*\)|[+-]?\d+(?:[.,]\d+)*%?/gi) ?? [];
function diff(a: string, b: string) {
  const before = a.split(/(\s+)/),
    after = b.split(/(\s+)/);
  // Cap the edit matrix on long manuscripts.
  if (before.length * after.length > 160000 || before.length + after.length > 3000)
    return (
      <div className="space-y-2 whitespace-pre-wrap [overflow-wrap:anywhere]">
        <p className="text-bad">Earlier · {a}</p>
        <p className="text-ok">Edited · {b}</p>
      </div>
    );
  const lengths = Array.from({ length: before.length + 1 }, () => new Uint16Array(after.length + 1));
  for (let i = before.length - 1; i >= 0; i--)
    for (let j = after.length - 1; j >= 0; j--) {
      lengths[i][j] = before[i] === after[j] ? 1 + lengths[i + 1][j + 1] : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
    }
  let i = 0,
    j = 0;
  const parts = [];
  while (i < before.length || j < after.length) {
    if (before[i] === after[j]) {
      parts.push(before[i++]);
      j++;
    } else if (j === after.length || (i < before.length && lengths[i + 1][j] >= lengths[i][j + 1])) {
      parts.push(
        <del className="mr-1 rounded bg-bad-wash text-bad" key={"old" + i}>
          {before[i++]}
        </del>,
      );
    } else
      parts.push(
        <ins className="rounded bg-ok-wash text-ok" key={"new" + j}>
          {after[j++]}
        </ins>,
      );
  }
  return <p className="whitespace-pre-wrap text-[13px] leading-relaxed [overflow-wrap:anywhere]">{parts}</p>;
}
export function DraftCard({ text, limit, open }: { text: string; limit?: number; open?: boolean }) {
  const [versions, setVersions] = useState<string[]>([]);
  const [index, setIndex] = useState(0);
  const [edit, setEdit] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const current = index === 0 ? text : versions[index - 1];
  const value = edit ?? current,
    n = words(value);
  const changed = current !== value;
  const sensitive = changed && JSON.stringify(protectedParts(current)) !== JSON.stringify(protectedParts(value));
  const button = "inline-flex min-h-9 items-center justify-center gap-1 rounded-lg px-2.5 text-xs font-medium hover:bg-sunken disabled:opacity-40";
  return (
    <section aria-label="Draft editor" className="overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
      <header className="flex flex-wrap items-center gap-2 border-b border-line bg-gradient-to-r from-brand/10 to-surface px-3 py-2">
        <FileText className="size-4 text-brand" />
        <strong className="text-[13px]">Draft</strong>
        <span className={limit && n > limit ? "text-xs text-warn" : "text-xs text-ink-2"}>
          {n}
          {limit ? " / " + limit : ""} words
        </span>
        {!open && edit === null && (
          <span className="ml-auto">
            <CopyButton text={value} label="Copy" showLabel size="xs" variant="ghost" />
          </span>
        )}
      </header>
      {edit === null ? (
        <p className="whitespace-pre-wrap p-4 text-[14px] leading-relaxed [overflow-wrap:anywhere]">{value}</p>
      ) : (
        <div className="space-y-3 p-3">
          <textarea
            aria-label="Edit draft"
            spellCheck
            rows={6}
            autoFocus
            value={value}
            onChange={(e) => {
              setEdit(e.target.value);
              setConfirmed(false);
            }}
            className="w-full rounded-xl border border-line-strong bg-paper p-3 text-base leading-relaxed outline-offset-2 sm:text-sm"
          />
          {changed && (
            <div className="rounded-xl border border-line p-3">
              <h4 className="mb-2 text-xs font-semibold">Changes from version {index + 1}</h4>
              {diff(current, value)}
            </div>
          )}
          {sensitive && (
            <label className="flex items-start gap-2 rounded-xl bg-warn-wash p-3 text-xs leading-relaxed text-warn">
              <input className="mt-0.5" type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />I checked the changes to numbers,
              links or citations.
            </label>
          )}
        </div>
      )}
      {!open && (
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-line p-2">
          {edit === null ? (
            <>
              <select
                aria-label="Draft version"
                className="rounded-lg bg-paper px-2 py-2 text-xs"
                value={index}
                onChange={(e) => setIndex(Number(e.target.value))}
              >
                {[text, ...versions].map((_, i) => (
                  <option key={i} value={i}>
                    {i ? "Version " + (i + 1) : "Original"}
                  </option>
                ))}
              </select>
              <button
                className={button}
                onClick={() => {
                  setConfirmed(false);
                  setEdit(current);
                }}
              >
                <PencilLine className="size-3.5" />
                Edit draft
              </button>
            </>
          ) : (
            <>
              <button className={button} onClick={() => setEdit(null)}>
                Cancel
              </button>
              <button
                disabled={!changed || !value.trim() || (sensitive && !confirmed)}
                className="min-h-9 rounded-lg bg-ink px-3 text-xs font-medium text-surface disabled:opacity-40"
                onClick={() => {
                  setVersions([...versions, value]);
                  setIndex(versions.length + 1);
                  setEdit(null);
                }}
              >
                Save version
              </button>
            </>
          )}
          {(edit !== null || versions.length > 0) && (
            <span className="w-full px-2 pb-1 text-[11px] text-ink-2">Versions stay in this view. Copy before leaving.</span>
          )}
        </footer>
      )}
    </section>
  );
}
/** The answer with its drafts as cards. `limit`: a word limit named in the question ("to 120 words"). */
export function AnswerWithDrafts({ text, streaming, limit }: { text: string; streaming: boolean; limit?: number }) {
  return (
    <div className="flex flex-col gap-2.5">
      {splitDrafts(text).map((p, i) =>
        p.kind === "draft" ? (
          <DraftCard key={i} text={p.text} limit={limit} open={streaming && p.open} />
        ) : (
          <StreamingText key={i} content={[p.text.trim()]} status={streaming ? "streaming" : "done"} className="text-[14px] leading-relaxed text-ink" />
        ),
      )}
    </div>
  );
}

/** "to 120 words", "under 250 words", "150-word": the limit the user asked for, if any. */
export function wordLimit(prompt: string): number | undefined {
  const m = prompt.match(/(?:to|under|within|in|max(?:imum)?|at most)\s+(\d{2,4})\s*words?/i) ?? prompt.match(/(\d{2,4})[-\s]words?/i);
  return m ? Number(m[1]) : undefined;
}
