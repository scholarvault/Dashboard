/**
 * Check a certificate (/v/:number). One page for anyone holding a printed
 * certificate, a QR, or a PDF someone sent them. Replaces production's two
 * pages (/credentials/:number and /verify/certificate/:id), which both still
 * land here.
 *
 *   /v/check        look up by number, or drop the PDF
 *   /v/:number      the record: issued, revoked (with the reason) or replaced
 *                   (with a link to the one that replaced it)
 *
 * New here: drop the PDF and its SHA-256 fingerprint is compared with the file
 * that was issued, on this device; nothing is uploaded. The recipient can ask
 * for a correction without an account.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { ArrowRight, BadgeCheck, CircleSlash, Download, FileCheck2, FileWarning, Fingerprint, BriefcaseBusiness, PencilLine, Replace, ScanSearch } from "lucide-react";
import { DropZoneMembrane } from "@/components/hairline/drop-zone-membrane";
import { Feedback } from "@/components/hairline/feedback";
import { NotFound } from "@/components/hairline/not-found";
import { Skeleton } from "@/components/hairline/skeleton";
import { Stamp } from "@/components/hairline/stamp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useDemo } from "@/app/demo";
import { useFlow } from "@/app/flow/store";
import { ErrorState, PublicFrame } from "./PublicFrame";
import { EventFacts, ProceedingsCard, ProofBanner, ShareProof } from "./RecordProof";
import { usePageState } from "./preview";
import { credentialUrl, findCredential, SAMPLE_CREDENTIALS, type Credential } from "./records";
import { useQuery } from "@tanstack/react-query";

/** A record from the server carries the issued file's checksums; a sample doesn't. */
type RealCredential = Credential & { checksums?: string[] };

type View = "auto" | "loading" | "error";
const STATES = {
  page: "credential",
  label: "Page state",
  options: [
    { value: "auto", label: "The record" },
    { value: "loading", label: "Loading" },
    { value: "error", label: "Server error" },
  ],
};
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const when = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });

function useCredential(number: string, demo: boolean) {
  return useQuery({
    queryKey: ["public-credential", number],
    enabled: !demo && Boolean(number) && number !== "check",
    queryFn: async () => {
      const r = await fetch(`/api/public/credential/${encodeURIComponent(number)}`);
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(String(r.status));
      return (await r.json()) as RealCredential;
    },
  });
}

export function CredentialCheck() {
  const { number } = useParams({ strict: false }) as { number: string };
  const [demo] = useDemo();
  useFlow(); // a correction approved in another tab changes this record
  const [view] = usePageState<View>("credential", "auto");
  const [booting, setBooting] = useState(true);
  useEffect(() => {
    setBooting(true);
    const t = setTimeout(() => setBooting(false), 500);
    return () => clearTimeout(t);
  }, [number]);

  // Demo data: the samples. Otherwise the real record (GET /api/public/credential/:number), the same one production
  // shows at /credentials/:number, so every QR code already printed keeps working.
  const real = useCredential(number, demo);
  const cred: RealCredential | null = demo ? findCredential(number ?? "", demo) : (real.data ?? null);
  let body: ReactNode;
  if (!number || number === "check") body = <Lookup key={String(demo)} demo={demo} />;
  else if (view === "loading" || booting || (!demo && real.isLoading)) body = <CredentialSkeleton />;
  else if (view === "error" || (!demo && real.error)) body = <ErrorState reference="ERR-CERT01" onRetry={() => location.reload()} title="We couldn't check this certificate" line="This is a problem on our side, not with the certificate. Try again in a moment." />;
  else if (!cred) body = <Missing number={number} demo={demo} />;
  else body = <Record key={`${demo}-${cred.number}`} cred={cred} demo={demo} />;

  return (
    <PublicFrame width={cred && number !== "check" ? "lg" : "md"} states={number && number !== "check" ? STATES : undefined}>
      {body}
    </PublicFrame>
  );
}

/* ── /v/check ───────────────────────────────────────────── */

function Lookup({ demo }: { demo: boolean }) {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [hasFile, setHasFile] = useState(false);
  const [target, setTarget] = useState("");
  const lookup = useCredential(target, demo);
  const go = (n: string) => navigate({ to: "/v/$number", params: { number: n.trim().toUpperCase() } });
  return (
    <div className="mx-auto flex max-w-md flex-col gap-6">
      <div className="text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-sunken text-ink-2">
          <ScanSearch className="size-5" />
        </span>
        <h1 className="mt-4 text-2xl font-semibold tracking-tight">Check a certificate</h1>
        <p className="mt-1 text-[13px] text-ink-2">Enter the certificate number printed under the QR code.</p>
        <form
          className="mt-5 flex gap-2"
          onSubmit={(x) => {
            x.preventDefault();
            if (!q.trim()) return;
            if (!hasFile || demo) return void go(q);
            const number = q.trim().toUpperCase();
            if (number === target) void lookup.refetch();
            else setTarget(number);
          }}
        >
          <Input required value={q} onChange={(x) => { setQ(x.target.value); setTarget(""); }} placeholder="SV-…" className="num uppercase" aria-label="Certificate number" />
          <Button type="submit">Check</Button>
        </form>
        {demo ? (
          <div className="mt-4 flex flex-wrap justify-center gap-1.5">
            {SAMPLE_CREDENTIALS.map((c) => (
              <button key={c.number} type="button" onClick={() => go(c.number)} className="num rounded-full border border-line px-2.5 py-1 text-[11px] text-ink-2 hover:bg-sunken">
                {c.number} <span className="text-ink-3">· {c.status}</span>
              </button>
            ))}
          </div>
        ) : hasFile && (
          <p className="mt-3 text-xs text-ink-2" role="status">
            {!target ? "Enter the number above and press Check to compare the PDF."
              : lookup.isFetching ? "Looking up the certificate…"
              : lookup.isError ? "We couldn't reach the record. Press Check to retry."
              : !lookup.data ? "No record found. Check the number and try again."
              : <button type="button" className="font-medium text-brand-ink underline" onClick={() => go(target)}>Open record {target}</button>}
          </p>
        )}
      </div>
      {!hasFile && <div className="flex items-center gap-3 text-[11px] text-ink-3">
        <span className="h-px flex-1 bg-line" /> or <span className="h-px flex-1 bg-line" />
      </div>}
      <FileCheck demo={demo} expected={target && !lookup.isError && !lookup.isFetching ? lookup.data ?? undefined : undefined}
        onFileChange={(present) => { setHasFile(present); if (!present) setTarget(""); }} />
    </div>
  );
}

/** Only compare against a known issued fingerprint or the local demo files. */
function FileCheck({ demo, expected, onFileChange }: { demo: boolean; expected?: RealCredential; onFileChange?: (present: boolean) => void }) {
  const [fileHash, setFileHash] = useState<string | null>(null);
  const [sampleMatch, setSampleMatch] = useState<Credential | null>(null);
  const navigate = useNavigate();
  const sums = expected?.checksums?.filter((sum) => /^[a-f0-9]{64}$/i.test(sum)) ?? [];
  const unavailable = !demo && expected && !sums.length;
  const result = fileHash && (demo || sums.length) ? {
    hash: fileHash,
    match: demo ? sampleMatch : sums.some((sum) => sum.toLowerCase() === fileHash) ? expected : null,
  } : null;
  return (
    <section className="flex flex-col gap-3">
      <div>
        <p className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
          <Fingerprint className="size-4 text-ink-3" /> {expected && !onFileChange ? "Is the PDF you were sent this one?" : "Check the PDF itself"}
        </p>
        <p className="mt-0.5 text-xs text-ink-2">
          {onFileChange && !demo && !fileHash && "Drop a PDF, then enter its certificate number above. "}Your file stays in this browser.
        </p>
      </div>
      {unavailable && <p role="status" className="text-xs text-ink-2">PDF comparison is unavailable for this record. Check the name, event and date against your certificate.</p>}
      {(!unavailable || onFileChange) && <DropZoneMembrane
        localOnly
        onFilesChange={(files) => {
          onFileChange?.(files.length > 0);
          if (!files.length) setFileHash(null);
        }}
        accept=".pdf,application/pdf"
        maxSize={10 * 1024 * 1024}
        multiple={false}
        title="Drop the certificate PDF"
        hint="PDF, up to 10 MB"
        onUpload={async (file, { progress, signal }) => {
          setFileHash(null);
          progress(0.3);
          const hash = await sha256(new Uint8Array(await file.arrayBuffer()));
          progress(0.7);
          if (demo) {
            const pool = expected ? [expected] : SAMPLE_CREDENTIALS.map((c) => findCredential(c.number, demo)!).filter(Boolean);
            let match: Credential | null = null;
            for (const c of pool) if ((await sha256(samplePdf(c))) === hash) match = c;
            if (!signal.aborted) setSampleMatch(match);
          }
          if (signal.aborted) return;
          progress(1);
          setFileHash(hash);
        }}
      />}
      {result && <div role="status" className="order-first">
        {result.match ? (
          <div className="flex items-start gap-3 rounded-xl border border-ok/30 bg-ok-wash/50 p-3">
            <FileCheck2 className="mt-0.5 size-4 shrink-0 text-ok" />
            <div className="min-w-0 flex-1 text-xs">
              <p className="text-[13px] font-semibold text-ink">{demo ? "This file matches a sample" : "This file matches the issued PDF"}</p>
              <p className="mt-0.5 text-ink-2">
                {result.match.kind} for {result.match.recipient}, {result.match.number}.{result.match.status !== "issued" && " But the certificate itself is no longer valid; see its record."}
              </p>
              {!expected && (
                <button type="button" className="mt-1.5 font-medium text-brand-ink hover:underline" onClick={() => navigate({ to: "/v/$number", params: { number: result.match!.number } })}>
                  Open its record
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-3 rounded-xl border border-bad/30 bg-bad-wash/50 p-3">
            <FileWarning className="mt-0.5 size-4 shrink-0 text-bad" />
            <div className="min-w-0 flex-1 text-xs">
              <p className="text-[13px] font-semibold text-ink">This file doesn't match {expected ? "this certificate" : "any sample certificate"}</p>
              <p className="mt-0.5 text-ink-2">It may have been edited, re-saved or printed to a new PDF. Check the details against the record by number instead.</p>
              <p className="num mt-1 truncate text-[10px] text-ink-3">SHA-256 {result.hash.slice(0, 32)}…</p>
            </div>
          </div>
        )}</div>}
    </section>
  );
}

/* ── not found ──────────────────────────────────────────── */

function Missing({ number, demo }: { number: string; demo: boolean }) {
  return (
    <NotFound
      path={`Certificate ${number}`}
      name="Fetch"
      homeHref="/v/check"
      search={async (query, signal) => {
        await wait(300);
        if (signal.aborted || !demo) return [];
        return SAMPLE_CREDENTIALS.filter((c) => c.number.toLowerCase().includes(query.toLowerCase()) || c.recipient.toLowerCase().includes(query.toLowerCase())).map((c) => ({ title: c.number, href: credentialUrl(c.number), hint: `${c.recipient} · ${c.status}` }));
      }}
      links={demo ? SAMPLE_CREDENTIALS.slice(0, 3).map((c) => ({ title: c.number, href: credentialUrl(c.number), hint: "Sample certificate" })) : []}
    />
  );
}

function CredentialSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Checking the certificate">
      <Skeleton className="h-4 w-40" />
      <Skeleton className="h-64 w-full rounded-2xl" />
      <Skeleton className="h-20 w-full rounded-xl" />
    </div>
  );
}

/* ── the record ─────────────────────────────────────────── */

const LOOK = {
  issued: { mark: "Verified", tone: "success", line: "Issued by ScholarVault for the organizers, and still valid.", icon: <BadgeCheck /> },
  revoked: { mark: "Revoked", tone: "danger", line: "This certificate was withdrawn and is no longer valid.", icon: <CircleSlash /> },
  superseded: { mark: "Replaced", tone: "warning", line: "A corrected certificate replaced this one.", icon: <Replace /> },
} as const;

function Record({ cred, demo }: { cred: RealCredential; demo: boolean }) {
  const look = LOOK[cred.status];
  const url = typeof window === "undefined" ? credentialUrl(cred.number) : `${location.origin}${credentialUrl(cred.number)}`;
  const [stamped, setStamped] = useState(false);
  // On a phone the seal would sit on the name; it shrinks into the corner.
  const narrow = typeof window !== "undefined" && window.matchMedia("(max-width: 639px)").matches;
  useEffect(() => {
    const t = setTimeout(() => setStamped(true), 900);
    return () => clearTimeout(t);
  }, [cred.number]);
  const issued = new Date(cred.issuedAt);
  const linkedIn = `https://www.linkedin.com/profile/add?${new URLSearchParams({ startTask: "CERTIFICATION_NAME", name: `${cred.kind}, ${cred.edition.name}`, organizationName: cred.edition.series, issueYear: String(issued.getFullYear()), issueMonth: String(issued.getMonth() + 1), certUrl: url, certId: cred.number })}`;

  const e = cred.edition;
  const tone = cred.status === "issued" ? "valid" : cred.status === "superseded" ? "warn" : "bad";
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
      <div className="flex min-w-0 flex-col gap-5">
        <ProofBanner
          tone={tone}
          title={cred.status === "issued" ? "This certificate is genuine and valid" : cred.status === "revoked" ? "This certificate was revoked" : "This certificate was replaced"}
          refLabel="Certificate"
          reference={cred.number}
          line={
            <>
              {cred.kind} awarded to <b className="font-semibold text-ink">{cred.recipient}</b>
              {e.organizer ? `, issued by ${e.organizer}` : ""} on {when(cred.issuedAt)}.
            </>
          }
        />

        <Stamp on={stamped} mark={look.mark} detail={cred.number} tone={look.tone} shape="seal" position="top-right" size={narrow ? 0.42 : 0.62} rotate={-10}>
          <article key={cred.number} className="sv-develop relative overflow-hidden rounded-3xl border border-line bg-surface p-6 shadow-card print:shadow-none">
            <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 size-56 rounded-full bg-brand/10 blur-3xl" />
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-ink">{cred.kind}</p>
            <p className="mt-5 text-[12px] text-ink-3">This certificate is awarded to</p>
            <p className={cn("mt-0.5 text-[26px] font-semibold leading-tight tracking-tight", cred.status !== "issued" && "text-ink-2 line-through decoration-1")}>{cred.recipient}</p>
            <p className="mt-2 max-w-[52ch] text-[13px] leading-relaxed text-ink-2">{cred.for}</p>
            <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-line pt-4 text-xs">
              <div>
                <dt className="text-ink-3">Issued</dt>
                <dd className="font-medium text-ink">{when(cred.issuedAt)}</dd>
                {e.organizer && <dd className="text-[11px] text-ink-3">by {e.organizer}</dd>}
              </div>
              <div>
                <dt className="text-ink-3">Status</dt>
                <dd className={cn("font-medium", cred.status === "issued" ? "text-ok" : cred.status === "revoked" ? "text-bad" : "text-warn")}>{look.mark}</dd>
                <dd className="text-[11px] text-ink-3">{cred.status === "issued" ? "Valid today" : "See below"}</dd>
              </div>
            </dl>
            {cred.paper && demo && (
              <Link to="/p/$reference" params={{ reference: cred.paper }} className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-brand-ink hover:underline print:hidden">
                The paper behind it <ArrowRight className="size-3" />
              </Link>
            )}
            {demo && <p className="mt-4 text-[10px] text-ink-3">Sample record. Names and numbers are made up.</p>}
          </article>
        </Stamp>

        {cred.status === "revoked" && (
          <Notice tone="bad" title={`Revoked on ${when(cred.revokedAt!)}`}>
            {cred.reason}
          </Notice>
        )}
        {cred.status === "superseded" && (
          <Notice tone="warn" title="Use the corrected certificate">
            {cred.reason}{" "}
            <Link to="/v/$number" params={{ number: cred.supersededBy! }} className="num font-medium text-brand-ink hover:underline">
              {cred.supersededBy}
            </Link>
          </Notice>
        )}

        <EventFacts name={e.fullName || e.series || e.name} short={e.name} record={e.record} dates={e.dates} place={e.place ?? e.mode} organizer={e.organizer} over={e.over} />
        {e.record?.proceedings && <ProceedingsCard proceedings={e.record.proceedings} />}
      </div>

      <aside className="flex min-w-0 flex-col gap-5 lg:sticky lg:top-20">
        {cred.status === "issued" && (
          <ShareProof stacked url={url} label={`Link to certificate ${cred.number}`}>
            <Button size="sm" variant="outline" render={<a href={linkedIn} target="_blank" rel="noreferrer" />}>
              <BriefcaseBusiness /> Add to LinkedIn
            </Button>
            {demo && (
              <Button size="sm" variant="outline" onClick={() => download(cred)}>
                <Download /> PDF (sample)
              </Button>
            )}
          </ShareProof>
        )}
      {cred.status === "issued" && (
        <div className="print:hidden">
          <FileCheck demo={demo} expected={cred} />
        </div>
      )}

      {demo && (
        <div className="print:hidden">
          <Correction cred={cred} />
        </div>
      )}

      <details className="group rounded-2xl border border-line bg-surface px-4 py-3 text-xs text-ink-2 print:hidden">
        <summary className="cursor-pointer list-none text-[13px] font-medium text-ink">How this check works</summary>
        <p className="mt-2 leading-relaxed">ScholarVault keeps the record of every certificate it issues for an edition: who it is for, what it is for, and a fingerprint of the PDF. This page reads that record, so a printed copy can't say more than the record does. A revoked or replaced certificate stays on record with the reason, so an old copy can't pass as current.</p>
      </details>

      <div className="print:hidden">
        <Feedback
          scale="stars"
          question="Did this answer what you needed to check?"
          ends={["Not at all", "Fully"]}
          prompts={{
            low: { question: "What was missing?", tags: ["Couldn't find it", "Details unclear", "Need a letter", "Other"] },
            mid: { question: "What would make it clearer?", tags: ["More detail", "Contact the organizer", "Other"] },
            high: { question: "What helped most?", tags: ["The QR", "The file check", "Clear status"] },
          }}
          onSubmit={async () => {
            await wait(500);
          }}
        />
      </div>
      </aside>
    </div>
  );
}

function Notice({ tone, title, children }: { tone: "bad" | "warn"; title: string; children: ReactNode }) {
  return (
    <div className={cn("rounded-xl border p-3 text-xs", tone === "bad" ? "border-bad/30 bg-bad-wash/40" : "border-warn/30 bg-warn-wash/40")}>
      <p className="text-[13px] font-semibold text-ink">{title}</p>
      <p className="mt-0.5 leading-relaxed text-ink-2">{children}</p>
    </div>
  );
}

/** The recipient asks for a fix: a misspelt name, wrong title or wrong date. The organizer reissues; this page then shows "Replaced". */
function Correction({ cred }: { cred: Credential }) {
  const [open, setOpen] = useState(false);
  const [what, setWhat] = useState("name");
  const [fix, setFix] = useState("");
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  if (sent)
    return (
      <p className="flex items-center gap-2 rounded-xl bg-ok-wash/50 px-3 py-2.5 text-xs text-ok">
        <BadgeCheck className="size-4" /> Sent to the {cred.edition.name} organizers (sample). They reply to {email}; a corrected certificate gets a new number and this one is marked replaced.
      </p>
    );
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="flex w-full items-center gap-2 rounded-xl border border-dashed border-line-strong px-3 py-2.5 text-left text-xs text-ink-2 hover:bg-sunken/60">
        <PencilLine className="size-4 text-ink-3" />
        <span className="flex-1">
          <span className="font-medium text-ink">Is this yours, and something's wrong?</span> Ask for a correction.
        </span>
      </button>
    );
  return (
    <form
      className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4"
      onSubmit={async (x) => {
        x.preventDefault();
        if (fix.trim().length < 3) return setError("Say what it should read.");
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setError("Add the email the certificate was sent to, so the organizers can confirm it's you.");
        await wait(600);
        setSent(true);
      }}
    >
      <p className="text-[13px] font-semibold">Ask for a correction</p>
      <div role="radiogroup" aria-label="What's wrong" className="flex flex-wrap gap-1.5">
        {[
          ["name", "My name"],
          ["title", "Paper title"],
          ["role", "My role"],
          ["date", "Dates"],
        ].map(([v, l]) => (
          <button key={v} type="button" role="radio" aria-checked={what === v} onClick={() => setWhat(v)} className={cn("rounded-full border px-3 py-1 text-xs", what === v ? "border-brand bg-brand-wash/60 text-ink" : "border-line text-ink-2 hover:bg-sunken")}>
            {l}
          </button>
        ))}
      </div>
      <Textarea value={fix} onChange={(x) => (setFix(x.target.value), setError(""))} placeholder={what === "name" ? "How your name should read, exactly" : "What it should say"} rows={2} aria-label="The correction" />
      <Input type="email" value={email} onChange={(x) => (setEmail(x.target.value.trim()), setError(""))} placeholder="The email it was sent to" aria-label="Your email" />
      {error && <p className="text-[11px] text-bad">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" size="sm">
          Send to the organizers
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/* ── the sample PDF and its fingerprint ─────────────────── */

async function sha256(bytes: Uint8Array) {
  const d = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** A one-page PDF built by hand, the same bytes every time, so its fingerprint is stable. */
export function samplePdf(c: Credential): Uint8Array {
  const ascii = (s: string) => s.replace(/[“”]/g, '"').replace(/[–—·]/g, "-").replace(/[^\x20-\x7e]/g, "?").replace(/([()\\])/g, "\\$1");
  const lines = [c.kind.toUpperCase(), "", "Awarded to", c.recipient, c.for, "", `${c.edition.name} - ${c.edition.series}`, `${c.edition.dates}, ${c.edition.mode}`, "", `Certificate ${c.number}`, `Check it: ${credentialUrl(c.number)}`, "", "Sample file from the ScholarVault preview. Not a real certificate."];
  const text = `BT /F1 13 Tf 64 760 Td 20 TL ${lines.map((l) => `(${ascii(l)}) Tj T*`).join(" ")} ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((o, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}

function download(c: Credential) {
  const url = URL.createObjectURL(new Blob([samplePdf(c) as BlobPart], { type: "application/pdf" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: `${c.number}-sample.pdf` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ── old links ──────────────────────────────────────────── */

/** /credentials/:number and /verify/certificate/:id (production) → /v/:number. */
export function LegacyCredential() {
  const params = useParams({ strict: false }) as { number?: string; id?: string };
  const navigate = useNavigate();
  const number = params.number ?? params.id ?? "check";
  useMemo(() => queueMicrotask(() => navigate({ to: "/v/$number", params: { number }, replace: true })), [navigate, number]);
  return <p className="p-6 text-sm text-ink-3">Opening {credentialUrl(number)}…</p>;
}

