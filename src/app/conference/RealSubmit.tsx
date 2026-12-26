import { validateAbstractAttachment } from "./abstract-attachment";
/**
 * Submit an abstract on real data (12 Dec 2026), for a signed-in author.
 *
 * Same rules and the same endpoint as production (POST /api/conferences/:slug/abstracts, ported in worker/prod):
 * title 5–500 characters, abstract 50–10,000, a track, 3–8 keywords, co-authors with name and email, an optional PDF or DOCX up
 * to 20 MB, and the ethics declaration. While typing, the draft is saved on the server (PUT …/abstracts/draft)
 * and the attempt is logged to the funnel, so an author who leaves halfway finds it again and is reminded.
 */
import { trackCompleted } from "@/lib/analytics";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, FileUp, Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useTokenGetter } from "@/app/api";
import { burst } from "@/components/fx/festive";
import { usePublicConference } from "./real-edition";

type Coauthor = { name: string; email: string; institution: string };
type Draft = { title: string; abstract: string; track_id: string; submission_type: string; keywords: string; coauthors: Coauthor[]; ethics: boolean; ai_use: "none" | "disclosed" };
const EMPTY: Draft = { title: "", abstract: "", track_id: "", submission_type: "abstract", keywords: "", coauthors: [], ethics: false, ai_use: "none" };
const TYPES = [
  { id: "abstract", label: "Abstract", line: "Finished or near-finished work" },
  { id: "proposal", label: "Proposal", line: "Work in progress, for feedback" },
  { id: "poster", label: "Poster", line: "A short visual session" },
];

/** One attempt per tab and conference, shared with the funnel, as production does (clientFunnel.ts). */
function attemptId(slug: string) {
  const key = `sv:conference-attempt:${slug}:abstract`;
  let v = sessionStorage.getItem(key);
  if (!v) {
    v = crypto.randomUUID();
    sessionStorage.setItem(key, v);
  }
  return v;
}

const field = "w-full rounded-xl border border-line-strong bg-surface px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-brand/20";
const words = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);

export function RealSubmit() {
  const { slug = "" } = useParams({ strict: false }) as { slug?: string };
  const conf = usePublicConference(slug);
  const token = useTokenGetter();
  const qc = useQueryClient();
  const [d, setD] = useState<Draft>(EMPTY);
  const [file, setFile] = useState<File | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState<{ number: string; title: string } | null>(null);
  const started = useRef(false);

  const call = async (path: string, init: RequestInit = {}) => {
    const t = await token();
    const res = await fetch(`/api${path}`, { ...init, headers: { ...(init.headers ?? {}), ...(t ? { Authorization: `Bearer ${t}` } : {}) } });
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) throw new Error(String(json.error ?? `The server answered ${res.status}`));
    return json;
  };
  const funnel = (event_type: string) =>
    void call(`/conferences/${encodeURIComponent(slug)}/funnel`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ attempt_id: attemptId(slug), flow_type: "abstract", event_type }), keepalive: true }).catch(() => undefined);

  // Pick up a saved draft once.
  useEffect(() => {
    if (!slug) return;
    void call(`/conferences/${encodeURIComponent(slug)}/abstracts/draft`)
      .then((r) => {
        const x = r.draft as Record<string, unknown> | null;
        if (x) {
          if (typeof x.attempt_id === "string") sessionStorage.setItem(`sv:conference-attempt:${slug}:abstract`, x.attempt_id);
          const ca = (x.custom_answers ?? {}) as Record<string, unknown>;
          setD({
            title: String(x.title ?? ""),
            abstract: String(x.abstract ?? ""),
            track_id: String(x.track_id ?? ""),
            submission_type: String(x.submission_type ?? "abstract"),
            keywords: ((x.keywords as string[]) ?? []).join(", "),
            coauthors: (x.coauthors as Coauthor[]) ?? [],
            ethics: false,
            ai_use: ca.ai_use === "disclosed" ? "disclosed" : "none",
          });
          setSaved(String(x.updated_at ?? ""));
          started.current = true;
        }
      })
      .catch(() => undefined)
      .finally(() => setLoaded(true));
  }, [slug]); // eslint-disable-line react-hooks/exhaustive-deps

  // Save the draft a moment after typing stops; log the start once.
  useEffect(() => {
    if (!loaded || done) return;
    const has = d.title.trim() || d.abstract.trim();
    if (!has) return;
    if (!started.current) {
      started.current = true;
      funnel("abstract_started");
    }
    const t = setTimeout(() => {
      void call(`/conferences/${encodeURIComponent(slug)}/abstracts/draft`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ attempt_id: attemptId(slug), title: d.title, abstract: d.abstract, track_id: d.track_id, submission_type: d.submission_type, keywords: d.keywords.split(",").map((k) => k.trim()).filter(Boolean), coauthors: d.coauthors, custom_answers: { ai_use: d.ai_use }, step: "form" }),
      })
        .then((r) => {
          setSaved(String(r.savedAt ?? new Date().toISOString()));
          void qc.invalidateQueries({ queryKey: ["me-notifications"] });
        })
        .catch(() => undefined);
    }, 1500);
    return () => clearTimeout(t);
  }, [d, loaded, done]); // eslint-disable-line react-hooks/exhaustive-deps

  const kw = useMemo(() => [...new Map(d.keywords.split(",").map((k) => k.trim()).filter(Boolean).map((k) => [k.toLowerCase(), k])).values()], [d.keywords]);
  const limits = conf.data?.abstractWords;
  const count = words(d.abstract);
  const wordProblem = limits && (count < limits.min || count > limits.max)
    ? `an abstract of ${limits.min}–${limits.max} words (currently ${count})` : null;
  const problems = [
    d.title.trim().length < 5 && "a title (5 characters or more)",
    d.abstract.trim().length < 50 && "an abstract (50 characters or more)",
    wordProblem,
    !d.track_id && "a track",
    (kw.length < 3 || kw.length > 8) && "3 to 8 keywords",
    d.coauthors.some((a) => !a.name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a.email.trim())) && "a name and email for each co-author",
    !d.ethics && "the declaration",
  ].filter(Boolean) as string[];

  const submit = async () => {
    setError(null);
    funnel("abstract_submit_attempt");
    const attachmentError = validateAbstractAttachment(file);
    if (attachmentError) { setError(attachmentError); return; }
    if (problems.length) {
      setError(`Still needed: ${problems.join(", ")}.`);
      return;
    }
    setSending(true);
    try {
      const form = new FormData();
      form.set("title", d.title.trim());
      form.set("abstract", d.abstract.trim());
      form.set("track_id", d.track_id);
      form.set("submission_type", d.submission_type);
      form.set("keywords", kw.join(", "));
      form.set("coauthors", JSON.stringify(d.coauthors.map((a) => ({ name: a.name.trim(), email: a.email.trim(), institution: a.institution.trim() }))));
      form.set("custom_answers", JSON.stringify({ ethics_confirmed: true, ai_use: d.ai_use, submitted_from: "dashboard" }));
      form.set("attempt_id", attemptId(slug));
      if (file) form.set("paper", file);
      const r = await call(`/conferences/${encodeURIComponent(slug)}/abstracts`, { method: "POST", body: form });
      const s = r.submission as { submission_number: string; title: string };
      sessionStorage.removeItem(`sv:conference-attempt:${slug}:abstract`);
      burst("confetti");
      if(s.submission_number)void trackCompleted("abstract_submission_completed",s.submission_number);
      setDone({ number: s.submission_number, title: s.title });
      void qc.invalidateQueries({ queryKey: ["research"] });
      void qc.invalidateQueries({ queryKey: ["me-notifications"] });
    } catch (e) {
      setError(e instanceof Error ? e.message : "The abstract couldn't be sent.");
    } finally {
      setSending(false);
    }
  };

  const p = conf.data;
  if (conf.isLoading || !loaded) return <div className="mx-auto mt-16 h-64 max-w-2xl animate-pulse rounded-2xl bg-sunken" />;
  if (!p) return <p className="mx-auto mt-16 max-w-md text-center text-[13px] text-ink-2">No published conference at this address.</p>;
  if (!p.open.abstracts) return <p className="mx-auto mt-16 max-w-md text-center text-[13px] text-ink-2">Abstract submission is closed for {p.short ?? p.name}.</p>;

  if (done)
    return (
      <div className="mx-auto mt-16 flex max-w-md flex-col items-center gap-3 px-6 text-center">
        <span className="grid size-12 place-items-center rounded-2xl bg-ok-wash text-ok">
          <Check className="size-6" />
        </span>
        <h1 className="text-xl font-semibold tracking-tight">Abstract received</h1>
        <p className="font-mono text-[13px] text-ink">{done.number}</p>
        <p className="text-[13px] text-ink-2">“{done.title}” is with the {p.short ?? p.name} organizers. A confirmation is on its way to your email, and every step shows in your papers and your inbox.</p>
        <div className="mt-2 flex gap-2">
          <Button render={<Link to="/$space/$page" params={{ space: "research", page: "papers" }} />}>
            Open my papers <ArrowRight />
          </Button>
          <Button variant="outline" render={<Link to="/c/$slug" params={{ slug }} />}>
            Back to the conference
          </Button>
        </div>
      </div>
    );

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5 px-4 py-8">
      <div>
        <p className="text-[11px] font-medium uppercase tracking-wide text-ink-3">{p.short ?? p.name}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">Submit an abstract</h1>
        <p className="mt-1 text-[13px] text-ink-2">
          {p.submissionCloses && <>Closes {new Date(p.submissionCloses).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}. </>}
          {saved ? <span className="text-ink-3">Draft saved {new Date(saved).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}. You can leave and come back.</span> : <span className="text-ink-3">Your draft saves as you type.</span>}
        </p>
      </div>

      <label className="flex flex-col gap-1.5">
        <span className="text-[13px] font-medium">Title</span>
        <input className={field} value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} maxLength={500} placeholder="The title as it should appear in the programme" />
      </label>

      <label className="flex flex-col gap-1.5">
        <span className="flex justify-between text-[13px] font-medium">
          Abstract <span className={cn("num text-[11px] font-normal", count > 0 && wordProblem ? "text-bad" : "text-ink-3")} aria-live="polite">{count} {limits ? `/ ${limits.min}–${limits.max}` : ""} words</span>
        </span>
        <Textarea aria-invalid={count > 0 && !!wordProblem} value={d.abstract} onChange={(e) => setD({ ...d, abstract: e.target.value })} rows={9} maxLength={10000} placeholder="Background, what you did, what you found, why it matters." />
      </label>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium">Track</span>
          <select className={field} value={d.track_id} onChange={(e) => setD({ ...d, track_id: e.target.value })}>
            <option value="">Choose a track</option>
            {p.tracks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="flex justify-between text-[13px] font-medium">
            Keywords <span className={cn("num text-[11px] font-normal", kw.length && (kw.length < 3 || kw.length > 8) ? "text-bad" : "text-ink-3")}>{kw.length} of 3–8</span>
          </span>
          <input className={field} value={d.keywords} onChange={(e) => setD({ ...d, keywords: e.target.value })} placeholder="Separated by commas" />
        </label>
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] font-medium">Type</span>
        <div className="grid gap-2 sm:grid-cols-3">
          {TYPES.map((t) => (
            <button key={t.id} type="button" onClick={() => setD({ ...d, submission_type: t.id })} className={cn("rounded-xl border p-3 text-left", d.submission_type === t.id ? "border-ink bg-sunken" : "border-line hover:bg-sunken/60")}>
              <p className="text-[13px] font-medium">{t.label}</p>
              <p className="text-[11px] text-ink-3">{t.line}</p>
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-[13px] font-medium">Co-authors</span>
        {d.coauthors.map((a, i) => (
          <div key={i} className="grid grid-cols-[1fr_1fr_1fr_auto] gap-2">
            {(["name", "email", "institution"] as const).map((k) => (
              <input key={k} className={field} value={a[k]} placeholder={k === "name" ? "Name" : k === "email" ? "Email" : "Institution"} onChange={(e) => setD({ ...d, coauthors: d.coauthors.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)) })} />
            ))}
            <Button size="icon" variant="ghost" aria-label="Remove co-author" onClick={() => setD({ ...d, coauthors: d.coauthors.filter((_, j) => j !== i) })}>
              <Trash2 />
            </Button>
          </div>
        ))}
        {d.coauthors.length < 20 && (
          <Button size="sm" variant="outline" className="self-start" onClick={() => setD({ ...d, coauthors: [...d.coauthors, { name: "", email: "", institution: "" }] })}>
            <Plus /> Add a co-author
          </Button>
        )}
      </div>

      <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-line-strong p-4 hover:bg-sunken/60">
        <FileUp className="size-5 text-ink-3" />
        <span className="min-w-0 flex-1 text-[13px]">{file ? <b className="font-medium">{file.name}</b> : "Attach a PDF or DOCX (optional), up to 20 MB"}</span>
        <input type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="sr-only" onChange={(e) => { setFile(e.currentTarget.files?.[0] ?? null); e.currentTarget.value = ""; }} />
      </label>
      {file && <Button type="button" size="sm" variant="ghost" className="self-start" onClick={() => setFile(null)}>Remove attachment</Button>}
      <p className="text-xs text-ink-3">You can submit the written abstract without attaching a file.</p>

      <div className="flex flex-col gap-2 rounded-xl bg-sunken/60 p-3 text-[13px]">
        <label className="flex items-start gap-2">
          <input type="checkbox" checked={d.ai_use === "disclosed"} onChange={(e) => setD({ ...d, ai_use: e.target.checked ? "disclosed" : "none" })} className="mt-0.5" />
          <span>I used AI tools while writing, and say how in the abstract.</span>
        </label>
        <label className="flex items-start gap-2">
          <input type="checkbox" checked={d.ethics} onChange={(e) => setD({ ...d, ethics: e.target.checked })} className="mt-0.5" />
          <span>The authors listed wrote this work, agree to submit it, and it follows the conference's ethics and authorship policy.</span>
        </label>
      </div>

      {error && <p className="rounded-xl bg-bad-wash px-3 py-2 text-[13px] text-bad">{error}</p>}
      <Button size="lg" onClick={() => void submit()} disabled={sending}>
        {sending ? <Loader2 className="animate-spin" /> : null} Submit the abstract
      </Button>
    </div>
  );
}
