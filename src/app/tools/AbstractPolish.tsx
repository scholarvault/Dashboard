/**
 * Abstract polish (/research/polish): get an abstract inside the venue's word
 * limit, in the order reviewers expect, without sounding unsure. Production's
 * tone studio does this job (IMRAD structure, a word budget per venue, tone
 * and hedging measures, a phrasebank); this page is designed fresh:
 *
 *   draft      your text, measured as you type: words against the venue's
 *              limit, hedges, average sentence length, and which IMRAD parts
 *              it covers. These measures run on any text, here in the page.
 *   edits      each suggested change is a card: what changes, and why.
 *              Take it or leave it; the text updates as you go, and any
 *              change can be undone.
 *   out        the clean text, copied, or carried into Manuscript Studio.
 *
 * Local phrase suggestions are optional. The researcher can review a draft in Ask AI before sending.
 */
import { useKeptText } from "@/lib/kept-text";
import { useEffect, useMemo, useState } from "react";
import { prepareAbstract, takeHandoff } from "@/chat/handoff";
import { Link, useNavigate } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Check, RotateCcw, Undo2, Wand2 } from "lucide-react";
import { CopyButton } from "@/components/hairline/copy-button";
import { InfoTip } from "@/components/hint";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useDemo } from "@/app/demo";

const EASE = [0.16, 1, 0.3, 1] as const;

const LIMITS = { IEEE: 200, Elsevier: 250, ACM: 150, Nature: 150 } as const;
type Venue = keyof typeof LIMITS;

const SAMPLE = `In this paper we try to look at how authors disclose AI assistance, which is something that is done in very different ways and it leaves reviewers unsure what was actually done. We made a rubric. It has five lines. Forty volunteer authors rewrote one of their abstracts using it and two reviewers rated them before and after. The results were really good, reviewers agreed on what the AI did in 34 of 40 rubric abstracts compared to 15 of 40 before. This might possibly suggest that a short rubric could maybe make disclosures more comparable.`;

type Edit = { id: string; before: string; after: string; why: string; part: Part };
const EDITS: Edit[] = [
  { id: "e1", part: "Background", before: "In this paper we try to look at how authors disclose AI assistance, which is something that is done in very different ways and it leaves reviewers unsure what was actually done.", after: "Authors disclose AI assistance in very different ways, which leaves reviewers unsure what was done.", why: "Open on the problem, not on \"this paper\". Same point in half the words." },
  { id: "e2", part: "Aim", before: "We made a rubric. It has five lines.", after: "We propose a five-line rubric for disclosing AI assistance.", why: "One contribution, one sentence, and it says what the rubric is for." },
  { id: "e3", part: "Methods", before: "Forty volunteer authors rewrote one of their abstracts using it and two reviewers rated them before and after.", after: "Forty volunteer authors rewrote one of their own abstracts with it, and two reviewers rated each version.", why: "Says exactly what the reviewers rated." },
  { id: "e4", part: "Results", before: "The results were really good, reviewers agreed", after: "Reviewers agreed", why: "Let the numbers show it worked; \"really good\" is a judgement reviewers distrust." },
  { id: "e5", part: "Conclusion", before: "This might possibly suggest that a short rubric could maybe make disclosures more comparable.", after: "This suggests that a short, fixed rubric can make disclosures comparable.", why: "Four hedges in one sentence read as doubt. One is enough for a forty-person study." },
];

type Part = "Background" | "Aim" | "Methods" | "Results" | "Conclusion";
const PARTS: Part[] = ["Background", "Aim", "Methods", "Results", "Conclusion"];
const PART_TONE: Record<Part, string> = { Background: "bg-ink-3", Aim: "bg-brand", Methods: "bg-ink", Results: "bg-ok", Conclusion: "bg-warn" };

const HEDGES = /\b(may|might|could|possibly|perhaps|maybe|suggests?|seems?|appears?|likely|somewhat)\b/gi;

/** Measures that run on any text, right here: nothing is sent anywhere. */
function measure(text: string) {
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const sentences = text.split(/(?<=[.!?])\s+/).filter((s) => s.trim());
  const hedges = (text.match(HEDGES) ?? []).length;
  const avg = sentences.length ? Math.round(words / sentences.length) : 0;
  const has = {
    Background: /\b(problem|gap|unsure|unclear|differ|lack|little is known|often)\b/i.test(text),
    Aim: /\b(we (propose|present|introduce|ask|test|study)|this (paper|study) (proposes|presents|asks))\b/i.test(text),
    Methods: /\b(we (surveyed|recruited|rated|measured|compared|ran)|participants|volunteers?|sample|rated|reviewers rated|dataset)\b/i.test(text),
    Results: /\b\d+(\.\d+)?\s?(%|of \d+)|\bagreed\b|\bfound\b/i.test(text),
    Conclusion: /\b(suggests?|shows?|therefore|we conclude|can make|implies)\b/i.test(text),
  } as Record<Part, boolean>;
  return { words, sentences: sentences.length, hedges, avg, has };
}

const phrases = [
  ["in order to","to"],["due to the fact that","because"],["at the present time","currently"],
  ["on a weekly basis","weekly"],["in the event that","if"],["for the purpose of","for"],["has the ability to","can"],
];
function localSuggestions(text:string) {
  return phrases.flatMap(([phrase,short])=>{
    const found = new RegExp("\\b"+phrase+"\\b","i").exec(text);
    if(!found || !short)return [];
    const before = found[0];
    const after = before[0]===before[0].toUpperCase()?short[0].toUpperCase()+short.slice(1):short;
    return [{before,after,at:found.index}];
  });
}

export function AbstractPolish() {
  const navigate=useNavigate();
  const [previous,setPrevious]=useState<string[]>([]);

  const [demo] = useDemo();
  const [text, setText] = useKeptText("abstract-polish", demo ? SAMPLE : "");
  // Ask AI's "Continue in Abstract polish" carries the abstract over. Once, on arrival.
  useEffect(() => {
    const h = takeHandoff("polish");
    if (h?.text) setText(h.text);
  }, []);
  const [venue, setVenue] = useState<Venue>("ACM");
  const [taken, setTaken] = useState<string[]>([]);
  const [left, setLeft] = useState<string[]>([]);
  const m = useMemo(() => measure(text), [text]);
  const suggestions=useMemo(()=>localSuggestions(text),[text]);
  const isSample = demo && EDITS.some((e) => text.includes(e.before) || taken.includes(e.id));
  const open = EDITS.filter((e) => !taken.includes(e.id) && !left.includes(e.id) && text.includes(e.before));

  const take = (e: Edit) => {
    setText((t) => t.replace(e.before, e.after));
    setTaken((x) => [...x, e.id]);
  };
  const undo = (e: Edit) => {
    setText((t) => t.replace(e.after, e.before));
    setTaken((x) => x.filter((id) => id !== e.id));
  };
  const limit = LIMITS[venue];
  const over = m.words - limit;

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="flex min-w-0 flex-col gap-4">
        <section className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[15px] font-semibold tracking-tight text-ink">Your abstract</h2>
            <div className="ml-auto flex gap-1 rounded-lg bg-sunken p-0.5" role="radiogroup" aria-label="Venue word limit">
              {(Object.keys(LIMITS) as Venue[]).map((v) => (
                <button key={v} type="button" role="radio" aria-checked={venue === v} onClick={() => setVenue(v)} className="tap relative rounded-md px-2.5 py-1 text-[11.5px] font-medium text-ink-2 aria-checked:text-ink">
                  {venue === v && <motion.span layoutId="polish-venue" className="absolute inset-0 rounded-md bg-surface shadow-sm" transition={{ type: "spring", stiffness: 500, damping: 36 }} />}
                  <span className="relative">{v}</span>
                </button>
              ))}
            </div>
          </div>
          <Textarea
            value={text}
            onChange={(e) => {
              setPrevious([]); setText(e.target.value);
            }}
            rows={8}
            aria-label="Your abstract"
            className="mt-3 text-[13.5px] leading-relaxed"
          />
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <CopyButton text={text} label="Copy" showLabel size="sm" variant="outline" />
            <Button size="sm" variant="outline" render={<Link to="/$space/$page" params={{ space: "research", page: "studio" }} />}>
              Use it in Manuscript Studio <ArrowRight />
            </Button>
            {demo && (taken.length > 0 || text !== SAMPLE) && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setText(SAMPLE);
                  setTaken([]);
                  setLeft([]);
                }}
              >
                <RotateCcw /> Back to the sample
              </Button>
            )}
          </div>
        </section>

        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Meter label="Words" value={m.words} note={over > 0 ? `${over} over ${venue}'s ${limit}` : `${-over} under ${venue}'s ${limit}`} bad={over > 0} fill={Math.min(1, m.words / limit)} tip={`${venue} abstracts are capped at ${limit} words.`} />
          <Meter label="Hedges" value={m.hedges} note={m.hedges > 3 ? "reads unsure" : "about right"} bad={m.hedges > 3} fill={Math.min(1, m.hedges / 6)} tip="Words like may, might, could, possibly. One or two keep a claim honest; more and it reads as doubt." />
          <Meter label="Words a sentence" value={m.avg} note={m.avg > 25 ? "long" : "easy to follow"} bad={m.avg > 25} fill={Math.min(1, m.avg / 40)} tip="Under about 25 is easy to read once through." />
          <Meter label="Sentences" value={m.sentences} note={`${PARTS.filter((p) => m.has[p]).length} of 5 parts`} fill={PARTS.filter((p) => m.has[p]).length / 5} tip="Background, aim, methods, results, conclusion: the order reviewers expect." />
        </section>

        <section className="rounded-2xl border border-line bg-surface p-4 shadow-card">
          <div className="flex items-center gap-1.5">
            <h3 className="text-[13px] font-semibold text-ink">What it covers</h3>
            <InfoTip>Read from your words as you type. A part shows as missing when nothing in the text sounds like it.</InfoTip>
          </div>
          <ol className="mt-3 grid grid-cols-5 gap-1.5">
            {PARTS.map((p) => (
              <li key={p} className="flex flex-col gap-1.5">
                <motion.span layout className={cn("h-1.5 rounded-full transition-colors", m.has[p] ? PART_TONE[p] : "bg-sunken")} />
                <span className={cn("text-[10.5px] sm:text-[11.5px]", m.has[p] ? "text-ink" : "text-ink-3")}>
                  {p}
                  {!m.has[p] && <span className="block text-[10px] text-warn">missing</span>}
                </span>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <aside className="flex min-w-0 flex-col gap-3 xl:sticky xl:top-4 xl:self-start">
        <div className="flex items-center gap-2 px-1">
          <Wand2 className="size-4 text-ink-3" />
          <h2 className="text-[13px] font-semibold text-ink">Suggested changes</h2>
          <span className="num ml-auto text-[11px] text-ink-3">
            {isSample?taken.length:previous.length} taken · {isSample?open.length:suggestions.length} left
          </span>
        </div>
        {!isSample && suggestions.map(({before,after,at})=>
          <div key={at} className="rounded-2xl border border-line bg-surface p-3.5 text-sm shadow-card">
            <p className="mb-2 text-xs text-ink-2">Shorter wording · On this device</p>
            <p>{at>40?"…":""}{text.slice(Math.max(0,at-40),at)}<del className="text-ink-3">{before}</del>{" "}<ins className="text-ok">{after}</ins>{text.slice(at+before.length,at+before.length+60)}{text.length>at+before.length+60?"…":""}</p>
            <Button className="mt-3" size="xs" onClick={()=>{setPrevious(p=>[...p.slice(-19),text]);setText(text.slice(0,at)+after+text.slice(at+before.length))}}>Take it</Button>
          </div>)}
        {!isSample && previous.length>0 && <Button variant="outline" size="sm" onClick={()=>{setText(previous[previous.length-1]);setPrevious(p=>p.slice(0,-1))}}><Undo2/> Undo</Button>}
        {!isSample ? (
          <p className="rounded-2xl border border-dashed border-line-strong p-4 text-[12.5px] leading-relaxed text-ink-2">
            Check each edit against your intended meaning. For a full rewrite, review the prompt in Ask AI before sending.{" "}
            {demo ? (
              <button type="button" className="font-medium text-ink underline-offset-2 hover:underline" onClick={() => (setText(SAMPLE), setTaken([]), setLeft([]))}>
                Load the sample
              </button>
            ) : (
              <button type="button" className="font-medium text-ink hover:underline" onClick={()=>{
                if(text.trim())prepareAbstract(text.trim());
                void navigate({to:"/$space/$page", params:{space:"research",page:"ask"}});
              }}>Review in Ask AI</button>
            )}
          </p>
        ) : (
          <ul className="flex flex-col gap-2.5">
            <AnimatePresence initial={false}>
              {EDITS.filter((e) => text.includes(e.before) || taken.includes(e.id)).map((e) => {
                const done = taken.includes(e.id);
                const skipped = left.includes(e.id);
                return (
                  <motion.li key={e.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: skipped ? 0.55 : 1, y: 0 }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.3, ease: EASE }} className={cn("rounded-2xl border bg-surface p-3.5 shadow-card", done ? "border-ok/40" : "border-line")}>
                    <div className="flex items-center gap-2">
                      <span className={cn("size-2 rounded-full", PART_TONE[e.part])} />
                      <span className="text-[11px] font-medium text-ink-3">{e.part}</span>
                      {done && (
                        <span className="ml-auto inline-flex items-center gap-1 text-[11px] font-medium text-ok">
                          <Check className="size-3" /> Taken
                        </span>
                      )}
                    </div>
                    {!done && <p className="mt-2 text-[12.5px] leading-relaxed text-bad line-through decoration-bad/40">{e.before}</p>}
                    <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink">{e.after}</p>
                    <p className="mt-2 text-[11.5px] leading-snug text-ink-3">{e.why}</p>
                    <div className="mt-2.5 flex gap-2">
                      {done ? (
                        <Button size="xs" variant="ghost" onClick={() => undo(e)}>
                          <Undo2 /> Undo
                        </Button>
                      ) : skipped ? (
                        <Button size="xs" variant="ghost" onClick={() => setLeft((x) => x.filter((id) => id !== e.id))}>
                          Reconsider
                        </Button>
                      ) : (
                        <>
                          <Button size="xs" onClick={() => take(e)}>
                            <Check /> Take it
                          </Button>
                          <Button size="xs" variant="ghost" onClick={() => setLeft((x) => [...x, e.id])}>
                            Leave it
                          </Button>
                        </>
                      )}
                    </div>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ul>
        )}
        {isSample && open.length > 1 && (
          <Button size="sm" variant="outline" onClick={() => open.forEach(take)}>
            Take all {open.length}
          </Button>
        )}
      </aside>
    </div>
  );
}

function Meter({ label, value, note, bad, fill, tip }: { label: string; value: number; note: string; bad?: boolean; fill: number; tip: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-3 shadow-card">
      <div className="flex items-center gap-1">
        <p className="text-[11px] text-ink-3">{label}</p>
        <InfoTip className="size-4">{tip}</InfoTip>
      </div>
      <motion.p key={value} initial={{ y: -4, opacity: 0.4 }} animate={{ y: 0, opacity: 1 }} className="num text-2xl font-semibold tracking-tight text-ink">
        {value}
      </motion.p>
      <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-sunken">
        <motion.div className={cn("h-full rounded-full", bad ? "bg-warn" : "bg-ink")} animate={{ width: `${fill * 100}%` }} transition={{ duration: 0.5, ease: EASE }} />
      </div>
      <p className={cn("mt-1 text-[10.5px]", bad ? "text-warn" : "text-ink-3")}>{note}</p>
    </div>
  );
}
