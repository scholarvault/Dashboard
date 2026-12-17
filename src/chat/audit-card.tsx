/**
 * The conference audit, as an answer you can act on (16 Dec 2026; design approved on the "Conference audit in Ask AI"
 * canvas). Generative UI, after openui.com, CopilotKit and the AI SDK: the run_audit tool draws this card, with a
 * working state while it runs, and the card's buttons do the next thing without typing.
 *
 *   AuditWorking   live steps while the audit runs (finding the site, reading it, five areas, who runs it)
 *   AuditCard      verdict in plain words, the score bar (its zones named the same way), five areas with a level
 *                  each and one line (the 21 checks stay private), who runs it, then:
 *                    Ask a reviewer (Gold)   → POST /api/real/researcher/expert-reviews
 *                    Download report (Gold)  → a one-page PDF made here (jsPDF)
 *                    Report a scam (all)     → POST /api/audit/scam
 *                    Watch it (Gold)         → POST /api/audit/watch
 *                  On Free, the Gold buttons open a short Gold note instead.
 *                  "About this check" opens the disclaimer; the PDF prints it in full.
 *
 * Parts: coss Button; Motion; own layout in the app's tokens.
 */
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, Download, Eye, Flag, Info, Loader2, Lock, UserRoundCheck, X } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { toast } from "@/components/hairline/toast-stack";
import { cn } from "@/lib/utils";
import { useTokenGetter } from "@/app/api";

export type AuditArea = { id: string; title: string; level: 0 | 1 | 2 | 3 | 4; label: string; line: string };
export type Audit = {
  reportId: string | null;
  url: string;
  domain: string;
  name: string;
  found: "link" | "name";
  verdict: "genuine" | "careful" | "avoid" | "unknown" | "not-conference";
  verdictLabel: string;
  why: string;
  score: number;
  checked: number;
  total: number;
  areas: AuditArea[];
  organiser: { name: string | null; line: string | null; reports: number };
  actions: string[];
  indexingWarning: string | null;
  checkedAt: string;
  reused: boolean;
  plan: "free" | "gold";
  left: number | null;
};

const EASE = [0.16, 1, 0.3, 1] as const;
const TONE = {
  genuine: { wash: "bg-ok-wash", solid: "bg-ok", text: "text-ok", mark: <Check className="size-4" strokeWidth={3} /> },
  careful: { wash: "bg-warn-wash", solid: "bg-warn", text: "text-[#7f520f] dark:text-warn", mark: <span className="text-[15px] font-bold">!</span> },
  avoid: { wash: "bg-bad-wash", solid: "bg-bad", text: "text-bad", mark: <X className="size-4" strokeWidth={3} /> },
  unknown: { wash: "bg-sunken", solid: "bg-ink-3", text: "text-ink", mark: <span className="text-[15px] font-bold">?</span> },
  "not-conference": { wash: "bg-sunken", solid: "bg-ink-3", text: "text-ink", mark: <span className="text-[15px] font-bold">–</span> },
} as const;
const SEG = (level: number, n: number) => (level >= n ? (level >= 3 ? "bg-ok" : level === 2 ? "bg-warn" : "bg-bad") : "bg-line");
const LEVEL_TEXT = (level: number) => (level >= 3 ? "text-ok" : level === 2 ? "text-[#7f520f] dark:text-warn" : level === 1 ? "text-bad" : "text-ink-3");
const NEXT: Record<Audit["verdict"], string[]> = {
  genuine: ["When is the deadline?", "Similar conferences near me", "What should I check before paying?"],
  careful: ["What should I ask the organiser?", "Find genuine alternatives", "Is this fee normal?"],
  avoid: ["I already paid. What now?", "Find genuine alternatives", "How do I warn my colleagues?"],
  unknown: ["What should I ask the organiser?", "Find genuine alternatives"],
  "not-conference": ["Find the conference's own website"],
};
const STEPS = ["Finding the official website", "Reading the website", "Checking five areas", "Looking up who runs it"];
const REASONS = ["Asked for money before review", "Fake indexing claim", "Copied website", "No reply after I paid", "Something else"];

/** While run_audit works: the steps tick off on a steady beat; the last one waits for the answer. */
export function AuditWorking() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setStep((s) => Math.min(STEPS.length - 1, s + 1)), 2600);
    return () => window.clearInterval(t);
  }, []);
  return (
    <div className="flex flex-col gap-2.5 rounded-[20px] border border-line bg-surface p-4 shadow-card sm:p-5" aria-live="polite">
      <span className="text-[13px] font-semibold text-ink">Checking this conference</span>
      {STEPS.map((s, i) => (
        <div key={s} className={cn("flex items-center gap-2.5 text-[13.5px]", i <= step ? "text-ink" : "text-ink-3")}>
          {i < step ? (
            <span className="grid size-4 place-items-center rounded-full bg-ok-wash text-ok">
              <Check className="size-3" strokeWidth={3} />
            </span>
          ) : i === step ? (
            <Loader2 className="size-4 animate-spin text-brand" />
          ) : (
            <span className="mx-1 size-2 rounded-full bg-line" />
          )}
          {s}
        </div>
      ))}
      <div className="mt-1 flex animate-pulse flex-col gap-2">
        <span className="h-2.5 w-[70%] rounded-md bg-sunken" />
        <span className="h-2.5 w-[92%] rounded-md bg-sunken" />
      </div>
    </div>
  );
}

type Panel = null | "reviewer" | "pdf" | "watch" | "gold" | "report" | "thanks";

export function AuditCard({ a, onAsk }: { a: Audit; onAsk?: (text: string) => void }) {
  const token = useTokenGetter();
  const [panel, setPanel] = useState<Panel>(null);
  const [info, setInfo] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const gold = a.plan === "gold";
  const tone = TONE[a.verdict];
  const isAudit = a.verdict !== "not-conference";

  const post = async (path: string, body: unknown) => {
    const t = await token();
    const r = await fetch(`/api/${path}`, { method: "POST", headers: { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) }, body: JSON.stringify(body) });
    const j = (await r.json().catch(() => ({}))) as { error?: string };
    if (!r.ok) throw new Error(j.error ?? `The server answered ${r.status}`);
    return j;
  };
  const act = async (name: string, fn: () => Promise<void>) => {
    setBusy(name);
    try {
      await fn();
    } catch (e) {
      toast.error("That didn't go through", { description: e instanceof Error ? e.message : undefined });
    } finally {
      setBusy(null);
    }
  };
  const goldOr = (name: Panel, fn: () => Promise<void>) => () => (gold ? void act(String(name), fn) : setPanel("gold"));

  const reviewer = goldOr("reviewer", async () => {
    await post("real/researcher/expert-reviews", { url: a.url, name: a.name, message: `Please check ${a.domain} by hand. ScholarVault's audit ${a.reportId ?? ""} says: ${a.verdictLabel}. ${a.why}` });
    setPanel("reviewer");
  });
  const pdf = goldOr("pdf", async () => {
    await downloadAuditPdf(a);
    setPanel("pdf");
  });
  const watch = goldOr("watch", async () => {
    await post("audit/watch", { url: a.url, on: true });
    setPanel("watch");
  });
  const sendReport = () =>
    act("report", async () => {
      if (!reason) throw new Error("Pick what happened.");
      await post("audit/scam", { url: a.url, reason, note });
      setPanel("thanks");
    });

  const actions = [
    { id: "reviewer", label: "Ask a reviewer", icon: UserRoundCheck, gold: true, primary: true, go: reviewer },
    { id: "pdf", label: "Download report", icon: Download, gold: true, go: pdf },
    { id: "report", label: "Report a scam", icon: Flag, gold: false, go: () => setPanel(panel === "report" ? null : "report") },
    { id: "watch", label: "Watch it", icon: Eye, gold: true, go: watch },
  ];

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: EASE }} className="flex flex-col gap-3">
      <article className="overflow-hidden rounded-[20px] border border-line bg-surface shadow-card">
        <div className="flex flex-col gap-3.5 p-4 sm:p-5">
          <header className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sunken font-bold text-ink-2">{(a.name.match(/[a-z0-9]/i)?.[0] ?? "?").toUpperCase()}</span>
            <div className="min-w-0 flex-1">
              <p className="line-clamp-2 text-[15px] font-semibold leading-snug text-ink">{a.name}</p>
              <a href={a.url} target="_blank" rel="noreferrer" className="num block truncate text-[12.5px] text-ink-2 hover:text-ink hover:underline">
                {a.domain}
              </a>
            </div>
            <span className="hidden shrink-0 rounded-full bg-sunken px-2.5 py-1 text-[11.5px] text-ink-2 sm:inline">{a.found === "name" ? "Official site found from the name" : "From your link"}</span>
          </header>

          <div className={cn("flex items-start gap-3 rounded-2xl p-3.5", tone.wash)}>
            <span className={cn("grid size-[30px] shrink-0 place-items-center rounded-full text-white", tone.solid)}>{tone.mark}</span>
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className={cn("text-[18px] font-bold tracking-tight", tone.text)}>{a.verdictLabel}</span>
              <span className="text-[13.5px] leading-normal text-ink">{a.why}</span>
            </div>
          </div>

          {isAudit && (
            <div className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-[12.5px] text-ink-2">
                <span>
                  <b className="num text-[20px] font-bold text-ink">{a.score}</b> / 100 trust evidence
                </span>
                <span>
                  We could check {a.checked} of {a.total} things
                </span>
              </div>
              <div className="relative flex h-2.5 overflow-hidden rounded-full" role="img" aria-label={`Trust evidence ${a.score} out of 100`}>
                <span className="flex-[40] bg-bad-wash" />
                <span className="flex-[35] bg-warn-wash" />
                <span className="flex-[25] bg-ok-wash" />
                <motion.span initial={{ width: 0 }} animate={{ width: `${a.score}%` }} transition={{ duration: 0.8, ease: EASE }} className={cn("absolute inset-y-0 left-0 rounded-full", tone.solid)} />
              </div>
              <div className="flex text-[11px] text-ink-2">
                <span className="flex-[40]">Don't pay</span>
                <span className="flex-[35]">Be careful</span>
                <span className="flex-[25] text-right">Looks genuine</span>
              </div>
            </div>
          )}

          {a.areas.length > 0 && (
            <ul className="flex flex-col divide-y divide-line rounded-2xl border border-line">
              {a.areas.map((g) => (
                <li key={g.id} className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 px-3.5 py-2.5">
                  <div className="min-w-0 flex-[1_1_240px]">
                    <p className="text-[13.5px] font-semibold text-ink">{g.title}</p>
                    <p className="text-[12.5px] leading-snug text-ink-2">{g.line}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="flex gap-[3px]" aria-hidden>
                      {[1, 2, 3, 4].map((n) => (
                        <span key={n} className={cn("h-1.5 w-[18px] rounded-[3px]", SEG(g.level, n))} />
                      ))}
                    </span>
                    <span className={cn("w-[74px] text-[12px] font-semibold", LEVEL_TEXT(g.level))}>{g.label}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}

          {isAudit && (a.organiser.name || a.organiser.line || a.organiser.reports > 0) && (
            <div className="flex items-start gap-3 rounded-2xl bg-paper px-3.5 py-3 text-[13px] leading-normal">
              <UserRoundCheck className="mt-0.5 size-4 shrink-0 text-ink-2" />
              <div className="flex flex-col gap-0.5">
                <span className="font-semibold text-ink">Who runs this: {a.organiser.name ?? "not stated on the site"}</span>
                {a.organiser.line && <span className="text-ink-2">{a.organiser.line}</span>}
                <span className={cn("font-medium", a.organiser.reports ? "text-bad" : "text-ok")}>{a.organiser.reports ? `${a.organiser.reports} scam ${a.organiser.reports === 1 ? "report" : "reports"} from researchers` : "No scam reports"}</span>
              </div>
            </div>
          )}
          {a.indexingWarning && a.verdict !== "genuine" && <p className="rounded-xl bg-warn-wash/60 px-3.5 py-2.5 text-[12.5px] leading-relaxed text-ink">{a.indexingWarning}</p>}
        </div>

        {isAudit && (
          <div className="flex flex-wrap gap-2 border-t border-line bg-paper px-4 py-3 sm:px-5">
            {actions.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={b.go}
                disabled={busy !== null}
                className={cn("inline-flex h-9 items-center gap-1.5 rounded-[10px] border px-3 text-[13px] font-medium transition-colors disabled:opacity-60 pointer-coarse:h-11", b.primary ? "border-ink bg-ink text-primary-foreground hover:bg-ink/90" : "border-line-strong bg-surface text-ink hover:bg-sunken")}
              >
                {busy === b.id ? <Loader2 className="size-3.5 animate-spin" /> : <b.icon className="size-3.5" />}
                {b.label}
                {/* The badge is for people who don't have Gold yet (17 Dec 2026): a Gold member just uses the button. */}
                {b.gold && !gold && (
                  <span className={cn("inline-flex items-center gap-0.5 rounded-full px-1.5 py-px text-[10.5px] font-bold", b.primary ? "bg-[#f1d27a] text-ink" : "bg-brand-wash text-brand-ink")}>
                    <Lock className="size-2.5" />
                    Gold
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 px-4 pb-2.5 pt-1.5 text-[11.5px] text-[#77726a] dark:text-ink-3 sm:px-5">
          <button type="button" onClick={() => setInfo((v) => !v)} aria-expanded={info} className="-ml-1 inline-flex h-7 items-center gap-1.5 rounded-lg px-1 hover:text-ink">
            <Info className="size-3.5" /> About this check
          </button>
          {a.reportId && <span className="num">{a.reportId}</span>}
          <span>{a.reused ? `Checked ${new Date(a.checkedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` : "Checked just now"}</span>
          {a.left !== null && <span>{a.left === 0 ? "No free audits left this month" : `${a.left} free ${a.left === 1 ? "audit" : "audits"} left this month`}</span>}
        </div>
        <AnimatePresence>
          {info && (
            <motion.p initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="mx-4 mb-3.5 overflow-hidden rounded-xl bg-sunken px-3.5 py-3 text-[12.5px] leading-relaxed text-ink-2 sm:mx-5">
              <b className="text-ink">An automated check, not an endorsement.</b> It reads what the conference shows in public at this moment, and our own records. A site can change after we check it, and a good result is no guarantee. Confirm the fees and the publisher with the organiser before you pay, or ask a reviewer to look by hand.
            </motion.p>
          )}
        </AnimatePresence>
      </article>

      <AnimatePresence mode="wait">
        {panel === "reviewer" && (
          <Note key="r" tone="ok" onClose={() => setPanel(null)}>
            <b>Sent to a ScholarVault reviewer.</b> A person checks the site, the organiser and the payment details by hand, and replies in your Inbox within 2 working days.
          </Note>
        )}
        {panel === "pdf" && (
          <Note key="p" onClose={() => setPanel(null)}>
            <b>Evidence report {a.reportId ?? ""} downloaded.</b> One page: the verdict, the five areas and what we found. Fit to send to your guide or HOD.
          </Note>
        )}
        {panel === "watch" && (
          <Note key="w" tone="brand" onClose={() => setPanel(null)}>
            <b>Watching {a.domain}.</b> We re-check it every week and tell you in your Inbox if the dates, fees, committee or reputation change.
          </Note>
        )}
        {panel === "gold" && (
          <motion.div key="g" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex flex-wrap items-center gap-3.5 rounded-2xl bg-ink p-4 text-[13.5px] leading-relaxed text-[#f4efe4]">
            <span className="min-w-[220px] flex-1">
              <b className="text-[#f1d27a]">Part of Gold.</b> A human reviewer, the evidence PDF, weekly watch alerts and unlimited audits. ₹599 a month.
            </span>
            <Link to="/$space/$page" params={{ space: "research", page: "plan" }} className="inline-flex h-9 items-center rounded-[10px] bg-[#f1d27a] px-3.5 text-[13px] font-bold text-ink">
              See Gold
            </Link>
          </motion.div>
        )}
        {panel === "report" && (
          <motion.div key="f" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4">
            <span className="text-[14px] font-semibold text-ink">What happened with {a.domain}?</span>
            <div className="flex flex-wrap gap-2">
              {REASONS.map((r) => (
                <button key={r} type="button" onClick={() => setReason(r)} aria-pressed={reason === r} className={cn("h-9 rounded-full border px-3 text-[12.5px] text-ink pointer-coarse:h-11", reason === r ? "border-brand bg-brand-wash" : "border-line-strong bg-surface hover:bg-sunken")}>
                  {r}
                </button>
              ))}
            </div>
            <label className="flex flex-col gap-1.5 text-[12.5px] text-ink-2">
              Anything else (optional)
              <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={2000} placeholder="What they asked for, and when" className="resize-y rounded-[10px] border border-line-strong bg-surface px-3 py-2 text-[13.5px] text-ink outline-none focus-visible:ring-2 focus-visible:ring-ring/40 pointer-coarse:text-base" />
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" onClick={() => void sendReport()} disabled={!reason || busy !== null} className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-ink px-3.5 text-[13px] font-semibold text-primary-foreground disabled:opacity-50">
                {busy === "report" && <Loader2 className="size-3.5 animate-spin" />} Send report
              </button>
              <span className="text-[12px] text-ink-2">Your name is never shown. Reports count toward Reputation once the team confirms them.</span>
            </div>
          </motion.div>
        )}
        {panel === "thanks" && (
          <Note key="t" tone="ok" onClose={() => setPanel(null)}>
            <b>Thank you. Report received.</b> The team reviews it, and once confirmed it warns everyone who checks this site.
          </Note>
        )}
      </AnimatePresence>

      {onAsk && (
        <div className="flex flex-wrap gap-2">
          {NEXT[a.verdict].map((n) => (
            <button key={n} type="button" onClick={() => onAsk(n.includes("?") || n.startsWith("Find") ? `${n} (${a.name}, ${a.domain})` : n)} className="h-9 rounded-full border border-line bg-surface px-3 text-[12.5px] text-ink transition-colors hover:bg-sunken pointer-coarse:h-11">
              {n}
            </button>
          ))}
        </div>
      )}
    </motion.div>
  );
}

function Note({ children, tone, onClose }: { children: React.ReactNode; tone?: "ok" | "brand"; onClose: () => void }) {
  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className={cn("flex items-start gap-3 rounded-2xl px-4 py-3.5 text-[13.5px] leading-relaxed text-ink", tone === "ok" ? "bg-ok-wash" : tone === "brand" ? "bg-brand-wash" : "border border-line bg-surface")}>
      <span className="flex-1">{children}</span>
      <button type="button" onClick={onClose} aria-label="Close" className="grid size-7 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-black/5">
        <X className="size-4" />
      </button>
    </motion.div>
  );
}

/** The evidence report: one A4 page in the design of production's SCH reports, the disclaimer printed in full. */
export async function downloadAuditPdf(a: Audit) {
  const doc = await buildAuditPdf(a);
  doc.save(`scholarvault-audit-${a.reportId ?? a.domain}.pdf`);
}

/** The PDF itself, without saving it (the download above, or a preview). */
export async function buildAuditPdf(a: Audit) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = 210;
  const ink: [number, number, number] = [27, 26, 23];
  const grey: [number, number, number] = [94, 90, 81];
  doc.setFillColor(...ink);
  doc.rect(0, 0, W, 34, "F");
  doc.setTextColor(244, 239, 228);
  doc.setFont("helvetica", "bold").setFontSize(16).text("ScholarVault conference audit", 16, 16);
  doc.setFont("helvetica", "normal").setFontSize(9.5).text("Researcher evidence report", 16, 23);
  doc.setFontSize(9.5).text(a.reportId ?? "", W - 16, 16, { align: "right" });
  doc.text(new Date(a.checkedAt).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }), W - 16, 23, { align: "right" });
  doc.setTextColor(...ink).setFont("helvetica", "bold").setFontSize(15);
  const name = doc.splitTextToSize(a.name, W - 32) as string[];
  doc.text(name.slice(0, 2), 16, 48);
  let y = 48 + Math.min(2, name.length) * 6.5;
  doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(...grey).text(a.domain, 16, y);
  y += 9;
  const tone: Record<Audit["verdict"], [number, number, number]> = { genuine: [46, 125, 79], careful: [183, 121, 31], avoid: [179, 65, 46], unknown: [94, 90, 81], "not-conference": [94, 90, 81] };
  doc.setFillColor(246, 243, 237).roundedRect(16, y, W - 32, 26, 3, 3, "F");
  doc.setTextColor(...ink).setFont("helvetica", "bold").setFontSize(24).text(String(a.score), 24, y + 15);
  doc.setFontSize(8.5).setTextColor(...grey).text("TRUST EVIDENCE / 100", 42, y + 10);
  doc.setFontSize(12).setTextColor(...tone[a.verdict]).text(a.verdictLabel.replace("’", "'").toUpperCase(), 42, y + 17);
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(...grey).text(`Checked ${a.checked} of ${a.total} things`, W - 24, y + 15, { align: "right" });
  y += 33;
  doc.setFontSize(10).setTextColor(...ink);
  const why = doc.splitTextToSize(a.why.replace(/[‘’]/g, "'").replace(/[“”]/g, '"'), W - 32) as string[];
  doc.text(why, 16, y);
  y += why.length * 5 + 6;
  doc.setFillColor(251, 240, 220).roundedRect(16, y, W - 32, 15, 3, 3, "F");
  doc.setFont("helvetica", "bold").setFontSize(8.5).setTextColor(122, 74, 12).text("AN AUTOMATED CHECK, NOT AN ENDORSEMENT", 21, y + 6);
  doc.setFont("helvetica", "normal").setFontSize(8).text("Based on what the conference showed in public when checked, and ScholarVault's records. A good result is no guarantee.", 21, y + 11);
  y += 22;
  doc.setFont("helvetica", "bold").setFontSize(12).setTextColor(...ink).text("Evidence summary", 16, y);
  y += 6;
  for (const g of a.areas) {
    doc.setDrawColor(233, 229, 221).roundedRect(16, y, W - 32, 17, 2.5, 2.5, "S");
    doc.setFont("helvetica", "bold").setFontSize(10).setTextColor(...ink).text(g.title, 21, y + 6.5);
    doc.setFontSize(9).setTextColor(...(g.level >= 3 ? tone.genuine : g.level === 2 ? tone.careful : g.level === 1 ? tone.avoid : grey)).text(g.label.toUpperCase(), W - 21, y + 6.5, { align: "right" });
    doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(...grey).text((doc.splitTextToSize(g.line.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/—/g, "-"), W - 44) as string[])[0], 21, y + 12.5);
    y += 20;
  }
  if (a.organiser.name || a.organiser.line) {
    doc.setFont("helvetica", "bold").setFontSize(10).setTextColor(...ink).text(`Who runs this: ${a.organiser.name ?? "not stated on the site"}`, 16, y + 4);
    doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(...grey).text(`${a.organiser.line ?? ""} ${a.organiser.reports ? `${a.organiser.reports} scam reports from researchers.` : "No scam reports."}`.trim(), 16, y + 10);
    y += 16;
  }
  doc.setFontSize(7.5).setTextColor(...grey).text("Detailed detection rules are kept private so they can't be gamed. Verify this report: scholarvault.in. Ask a reviewer for a check by hand.", 16, 287);
  return doc;
}
