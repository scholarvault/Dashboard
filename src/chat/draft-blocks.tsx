/**
 * Drafts in an answer (16 Dec 2026). When the assistant writes text the user will paste (a rewritten abstract, an
 * email to an organizer, a title), it puts it between the lines ‹draft› and ‹/draft› (worker/ai.ts asks for this).
 * The answer is drawn as prose with each draft as a card: the text, its word count against a limit when the
 * question named one, and Copy. While the answer is still streaming, an open draft shows as it grows.
 * Pieces: Hairline `copy-button`, StreamingText for the prose, own card.
 */
import { FileText } from "lucide-react";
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

export function DraftCard({ text, limit, open }: { text: string; limit?: number; open?: boolean }) {
  const n = words(text);
  const over = limit ? n > limit : false;
  return (
    <div className="rounded-2xl border border-line bg-surface shadow-card">
      <div className="flex items-center gap-2 border-b border-line px-3 py-2">
        <FileText className="size-3.5 text-ink-3" />
        <span className="text-[12px] font-medium text-ink-2">Draft</span>
        <span className={`num text-[11px] ${over ? "font-semibold text-warn" : "text-ink-3"}`}>
          {n} word{n === 1 ? "" : "s"}
          {limit ? ` of ${limit}` : ""}
        </span>
        <span className="ml-auto">{!open && <CopyButton text={text} label="Copy" size="xs" variant="ghost" />}</span>
      </div>
      <p className="whitespace-pre-wrap px-3 py-2.5 text-[13.5px] leading-relaxed text-ink">{text}</p>
    </div>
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
