/**
 * Certificate corrections, on the organizer's side (/organize/corrections).
 * Each request shows what's printed now, what it should read, and the
 * certificate as it would be re-issued, with the changed parts marked.
 *
 *   approve   re-issue from the template with the corrections applied, or
 *             upload a corrected PDF. Either way it is a new number; the old
 *             one stays on record as "Replaced" and points to the new one.
 *             Behind a step-up check (Hairline SudoGate), like any change to
 *             an issued record.
 *   decline   with an answer the author reads on their card.
 *
 * Sample with Demo data on. The organizer's Certificates → Corrections tab
 * passes `real` (src/app/real/corrections.ts) with Demo data off: the
 * conference's own requests, approved by uploading the corrected PDF
 * (production's reissue route) or declined with a note.
 */
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, BadgeCheck, CircleSlash, FilePlus2, FileSignature, Paperclip, Stamp as StampIcon } from "lucide-react";
import { DropZoneMembrane } from "@/components/hairline/drop-zone-membrane";
import { RelativeTime } from "@/components/hairline/relative-time";
import { SudoGate } from "@/components/hairline/sudo-gate";
import { toast } from "@/components/hairline/toast-stack";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useDemo } from "@/app/demo";
import { useViewer } from "@/app/conference/viewer";
import { findCredential } from "@/app/public/records";
import { OutlineFrame, SectionHead } from "@/preview/organizer/OutlineFrame";
import { MiniCertificate } from "./MyCertificates";
import { cue } from "./sound";
import { approveCorrection, declineCorrection, FIELD_LABEL, useFlow, type Correction } from "./store";
import type { Credential } from "@/app/public/records";

/** The same queue on real records: the requests, each one's certificate, and production's own actions. */
export type RealCorrectionsFeed = {
  open: Correction[];
  done: Correction[];
  credentialOf: (number: string) => Credential | null;
  approve: (req: Correction, file: File) => Promise<string>;
  decline: (req: Correction, answer: string) => Promise<void>;
  loading?: boolean;
};

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const SECTIONS = [
  { id: "cc-open", title: "Waiting" },
  { id: "cc-done", title: "Answered" },
];

export function CorrectionsQueue({ real }: { real?: RealCorrectionsFeed } = {}) {
  const [sampleDemo] = useDemo();
  const flow = useFlow();
  const demo = sampleDemo || !!real;
  const open = real ? real.open : flow.corrections.filter((c) => c.status === "open");
  const done = real ? real.done : flow.corrections.filter((c) => c.status === "approved" || c.status === "declined");
  return (
    <OutlineFrame title="Certificate corrections" items={SECTIONS.map((s) => ({ ...s, level: 2 }))}>
      <div className="flex flex-col gap-10">
        <section id="cc-open" className="scroll-mt-4">
          <SectionHead icon={<FileSignature />} title={`Waiting · ${open.length}`} line="Recipients ask here when something on their certificate is wrong. Approving re-issues it under a new number; the old one points to it." />
          {!demo ? (
            <Empty line="Correction requests appear here." />
          ) : real?.loading ? (
            <div className="h-40 animate-pulse rounded-2xl border border-line bg-surface" aria-busy="true" />
          ) : open.length === 0 ? (
            <Empty line={real ? "Nothing waiting. Recipients ask here when something on their certificate is wrong." : "Nothing waiting. To try it, open Research → Certificates and request a correction on the sample certificate."} />
          ) : (
            <ul className="flex flex-col gap-3">
              {open.map((c) => (
                <li key={c.id}>
                  <Request req={c} real={real} />
                </li>
              ))}
            </ul>
          )}
        </section>
        <section id="cc-done" className="scroll-mt-4">
          <SectionHead icon={<BadgeCheck />} title="Answered" line="What you decided. Re-issued certificates link to their new number." />
          {done.length === 0 ? (
            <Empty line="Requests you answer move here." />
          ) : (
            <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
              {done.map((c) => (
                <li key={c.id} className="flex flex-col gap-1 px-3 py-2.5 text-xs sm:flex-row sm:items-center sm:gap-3">
                  <span className={cn("inline-flex w-28 shrink-0 items-center gap-1 font-medium [&_svg]:size-3.5", c.status === "approved" ? "text-ok" : "text-ink-2")}>
                    {c.status === "approved" ? <BadgeCheck /> : <CircleSlash />} {c.status === "approved" ? "Re-issued" : "Declined"}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-ink">
                      {c.recipient} · {c.items.map((i) => (i.label ?? FIELD_LABEL[i.field]).toLowerCase()).join(", ")}
                    </span>
                    <span className="num block truncate text-[11px] text-ink-3">
                      {c.number}
                      {c.replacement && ` → ${c.replacement}`}
                      {c.answer && ` · “${c.answer}”`}
                    </span>
                  </span>
                  {c.replacement && (
                    <Link to="/v/$number" params={{ number: c.replacement }} target="_blank" className="inline-flex items-center gap-1 text-[11px] font-medium text-brand-ink hover:underline">
                      Its page <ArrowRight className="size-3" />
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </OutlineFrame>
  );
}

function Empty({ line }: { line: string }) {
  return <p className="rounded-xl border border-dashed border-line-strong px-4 py-8 text-center text-[13px] text-ink-3">{line}</p>;
}

function Request({ req, real }: { req: Correction; real?: RealCorrectionsFeed }) {
  const [demo] = useDemo();
  const v = useViewer();
  const old = real ? real.credentialOf(req.number) : findCredential(req.number, demo);
  const [mode, setMode] = useState<"approve" | "decline" | null>(null);
  // Real certificates are PDFs made outside the template, so a correction is always a new upload.
  const [via, setVia] = useState<"template" | "upload">(real ? "upload" : "template");
  const [file, setFile] = useState<string | null>(null);
  const [upload, setUpload] = useState<File | null>(null);
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  if (!old) return null;
  const fields = req.items.map((i) => i.field);
  const set = (f: string) => req.items.find((i) => i.field === f)?.should;
  const after = { ...old, recipient: set("recipient") ?? old.recipient, kind: set("kind") ?? old.kind, for: set("for") ?? old.for, edition: { ...old.edition, dates: set("dates") ?? old.edition.dates } };

  const approve = () => {
    if (real) {
      if (!upload) return setError("Add the corrected PDF first.");
      real.approve(req, upload).then(
        (number) => (cue("card"), toast.success(`Re-issued as ${number}`, { description: `${req.number} now shows “Replaced” and points to it. ${req.recipient} has been told.` })),
        (e: unknown) => setError(e instanceof Error ? e.message : "It didn't re-issue."),
      );
      return;
    }
    const number = approveCorrection(req.id, old, via);
    cue("card");
    toast.success(`Re-issued as ${number}`, { description: `${req.number} now shows “Replaced” and points to it. ${req.recipient} has been told.` });
  };

  return (
    <article className="rounded-2xl border border-line bg-surface p-4 shadow-card">
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        <span className="num text-ink-3">{req.number}</span>
        <span className="rounded-full bg-sunken px-2 py-0.5 text-ink-2">{old.kind}</span>
        <span className="ml-auto text-ink-3">
          <RelativeTime date={req.at} />
        </span>
      </div>
      <h3 className="mt-2 text-[15px] font-semibold tracking-tight">{req.recipient} asks for a correction</h3>

      <div className="mt-3 grid gap-4 sm:grid-cols-[1fr_auto]">
        <div className="flex flex-col gap-2">
          <ul className="flex flex-col gap-1.5">
            {req.items.map((i) => (
              <li key={i.field} className="rounded-lg border border-line px-3 py-2 text-xs">
                <span className="block text-[11px] text-ink-3">{i.label ?? FIELD_LABEL[i.field]}</span>
                {i.field !== "other" && <span className="mr-1.5 text-ink-3 line-through decoration-ink-3/60">{i.now}</span>}
                <span className="font-medium text-ink">{i.field === "other" ? i.should : `→ ${i.should}`}</span>
              </li>
            ))}
          </ul>
          {req.why && <p className="rounded-lg bg-sunken px-3 py-2 text-xs text-ink-2">“{req.why}”</p>}
          {req.proof && (
            <span className="inline-flex w-fit items-center gap-1 rounded-md border border-line px-2 py-0.5 text-[11px] text-ink-2">
              <Paperclip className="size-3 text-ink-3" /> {req.proof} {!real && <span className="text-ink-3">· sample, not stored</span>}
            </span>
          )}
        </div>
        <div className="flex items-start gap-3 justify-self-center">
          <figure className="flex flex-col items-center gap-1">
            <MiniCertificate c={old} className="w-[96px] opacity-70" />
            <figcaption className="text-[10px] text-ink-3">Now</figcaption>
          </figure>
          <figure className="flex flex-col items-center gap-1">
            <MiniCertificate c={after} highlight={fields} className="w-[96px]" />
            <figcaption className="text-[10px] text-ink-3">{fields.includes("other") ? "After (plus the note)" : "After re-issue"}</figcaption>
          </figure>
        </div>
      </div>

      {mode === null && (
        <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-3">
          <Button size="sm" onClick={() => setMode("approve")}>
            <StampIcon /> Approve and re-issue
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setMode("decline")}>
            <CircleSlash /> Decline
          </Button>
          <Button size="sm" variant="ghost" className="ml-auto" render={<Link to="/v/$number" params={{ number: req.number }} target="_blank" />}>
            Its page <ArrowRight />
          </Button>
        </div>
      )}

      {mode === "approve" && (
        <div className="mt-4 flex flex-col gap-3 rounded-xl border border-line bg-paper p-3">
          {!real && <div role="radiogroup" aria-label="How to re-issue" className="grid gap-2 sm:grid-cols-2">
            {(
              [
                ["template", "Re-issue from the template", "The corrections go into the edition's certificate design, with the same signatures."],
                ["upload", "Upload a corrected PDF", "For certificates made outside ScholarVault, or a change the template can't make."],
              ] as const
            ).map(([id, title, line]) => (
              <button key={id} type="button" role="radio" aria-checked={via === id} onClick={() => setVia(id)} className={cn("rounded-xl border p-3 text-left", via === id ? "border-ink bg-surface" : "border-line bg-surface/60 hover:bg-surface")}>
                <span className="block text-[13px] font-medium text-ink">{title}</span>
                <span className="block text-[11px] leading-snug text-ink-3">{line}</span>
              </button>
            ))}
          </div>}
          {via === "upload" &&
            (file ? (
              <p className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs">
                <FilePlus2 className="size-3.5 text-ink-3" /> {file}
                <button type="button" className="ml-1 text-[11px] text-ink-3 hover:text-ink" onClick={() => setFile(null)}>
                  Change
                </button>
              </p>
            ) : (
              <DropZoneMembrane
                accept=".pdf,application/pdf"
                maxSize={10 * 1024 * 1024}
                multiple={false}
                title="Drop the corrected certificate"
                hint={real ? "PDF, up to 10 MB. It replaces the old certificate when you re-issue." : "PDF, up to 10 MB. Sample: it stays in this browser."}
                onUpload={async (f, { progress }) => {
                  setUpload(f);
                  for (let i = 1; i <= 6; i++) {
                    await wait(90);
                    progress(i / 6);
                  }
                  setFile(f.name);
                }}
              />
            ))}
          {error && <p className="text-[11px] text-bad">{error}</p>}
          <div className="flex flex-wrap gap-2">
{real ? (
              <Button
                size="sm"
                onClick={() => {
                  if (via === "upload" && !file) return setError("Add the corrected PDF first.");
                  approve();
                }}
              >
                <BadgeCheck /> Re-issue {old.number.slice(-6)} as a new number
              </Button>
            ) : (
                        <SudoGate
              scope="certificates"
              reason="Re-issuing changes a record anyone can check."
              methods={["code", "passkey"]}
              codeHint={v.email || "your email"}
              sendCode={() => wait(400)}
              verify={async (proof) => {
                await wait(600);
                if (proof.method === "code" && proof.code.length < 6) throw new Error("Enter all 6 digits.");
                return 5 * 60_000;
              }}
            >
              <Button
                size="sm"
                onClick={() => {
                  if (via === "upload" && !file) return setError("Add the corrected PDF first.");
                  approve();
                }}
              >
                <BadgeCheck /> Re-issue {old.number.slice(-6)} as a new number
              </Button>
            </SudoGate>
            )}
            <Button size="sm" variant="ghost" onClick={() => (setMode(null), setError(""))}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {mode === "decline" && (
        <div className="mt-4 flex flex-col gap-2 rounded-xl border border-line bg-paper p-3">
          <label htmlFor={`ans-${req.id}`} className="text-[12px] font-medium text-ink">
            Why not <span className="font-normal text-ink-3">(they read this on their certificate card)</span>
          </label>
          <Textarea id={`ans-${req.id}`} rows={2} value={answer} onChange={(x) => (setAnswer(x.target.value), setError(""))} placeholder="e.g. The name matches the registration form you signed." />
          {error && <p className="text-[11px] text-bad">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="destructive"
              onClick={() => {
                if (answer.trim().length < 8) return setError("Say why, in a sentence.");
                if (real) {
                  real.decline(req, answer.trim()).then(
                    () => void toast("Declined", { description: `${req.recipient} has been told why.` }),
                    (e: unknown) => setError(e instanceof Error ? e.message : "It didn't save."),
                  );
                  return;
                }
                declineCorrection(req.id, answer.trim());
                toast("Declined", { description: `${req.recipient} has been told why.` });
              }}
            >
              Decline and tell them
            </Button>
            <Button size="sm" variant="ghost" onClick={() => (setMode(null), setError(""))}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </article>
  );
}
