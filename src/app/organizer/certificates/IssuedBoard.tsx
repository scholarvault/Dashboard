/**
 * Certificates → Issued, rebuilt on production's credential publisher (Dec 2026).
 *
 * How issuing works, as in production: two steps.
 *   1. Evidence: payment and attendance are confirmed (Registrations → On the
 *      day). People who never registered (keynotes, chairs, moderators,
 *      panelists, volunteers, committee, reviewers) qualify once their role is
 *      Completed and marked Eligible.
 *   2. Publish: for each person, pick the certificate type, upload its PDF
 *      (10 MB at most), check it in the preview, confirm, publish.
 * Each issued certificate then has Verify, PDF, Resend, Revoke (with a
 * reason) and Reissue (a corrected PDF; the original is marked superseded).
 * People who aren't registered can be added, and given a one-time claim link
 * (seven days) to tie the certificate to their account.
 *
 * Layout: the gauge and counts on top; a Hairline DataTable roster; each row
 * opens into the person's evidence, role controls and certificates (with a
 * Hairline Stamp on each issued one); publishing happens in a side sheet with
 * a Hairline DropZone and a live PDF preview.
 * Sample people and files with Demo data on. With it off, the open
 * conference's roster from production's credentials route (registrations and
 * invited roles, with their certificates); every button calls production's
 * own route: publish (credentials POST), revoke, reissue, resend, role and
 * eligibility (recipients PATCH), add a recipient (recipients POST), claim
 * links (recipient-claims POST), and the PDF through a five-minute link.
 */
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Award, Check, Download, ExternalLink, FileUp, Link2, Mail, Minus, RotateCcw, ShieldCheck, ShieldX, UserPlus, X } from "lucide-react";
import { Checkbox } from "@/components/hairline/checkbox";
import { CopyButton } from "@/components/hairline/copy-button";
import { DataTable } from "@/components/hairline/data-table";
import { DonutChart } from "@/components/hairline/donut-chart";
import { DropZone } from "@/components/hairline/drop-zone";
import { Input } from "@/components/hairline/input";
import { NumberRoll } from "@/components/hairline/number-roll";
import { PillSelect } from "@/components/hairline/pill-select";
import { Stamp } from "@/components/hairline/stamp";
import { Textarea } from "@/components/hairline/textarea";
import { toast } from "@/components/hairline/toast-stack";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogDescription, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetDescription, SheetHeader, SheetPanel, SheetPopup, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { useCurrentConference } from "../conferences";
import { AsyncButton, wait } from "../kit";
import { longDay, useOrgApi, useOrgQuery, useRealMode, useRefreshOrg, useRealSlug } from "@/app/real/organizer";
import { useTokenGetter } from "@/app/api";

type CredType = "presentation" | "participation" | "attendance" | "speaker" | "reviewer" | "committee" | "chair" | "moderator";
const TYPES: Record<CredType, { label: string; title: string }> = {
  presentation: { label: "Presenter", title: "Certificate of Presentation" },
  participation: { label: "Participant", title: "Certificate of Participation" },
  attendance: { label: "Attendee", title: "Certificate of Attendance" },
  speaker: { label: "Speaker / keynote", title: "Certificate of Appreciation" },
  reviewer: { label: "Reviewer", title: "Certificate of Review Service" },
  committee: { label: "Committee member", title: "Certificate of Committee Service" },
  chair: { label: "Session chair", title: "Certificate of Session Chair Service" },
  moderator: { label: "Moderator", title: "Certificate of Moderation" },
};
const ROLE_STATUSES = ["nominated", "invited", "accepted", "completed", "declined", "cancelled"] as const;
const ELIGIBILITY = ["pending", "eligible", "ineligible", "overridden"] as const;
const ROLES = [
  { value: "keynote_speaker", label: "Keynote speaker", type: "speaker" },
  { value: "session_chair", label: "Session chair", type: "chair" },
  { value: "moderator", label: "Moderator", type: "moderator" },
  { value: "panelist", label: "Panelist", type: "speaker" },
  { value: "volunteer", label: "Volunteer", type: "participation" },
  { value: "committee", label: "Committee member", type: "committee" },
  { value: "reviewer", label: "Reviewer", type: "reviewer" },
] as const;

type Cred = { id: string; number: string; type: CredType; title: string; status: "issued" | "revoked" | "superseded"; file: string; url?: string; at: string; reason?: string; real?: boolean };
type Row = {
  id: string;
  kind: "registration" | "person";
  name: string;
  email: string;
  roles: string;
  reg?: string;
  paid?: boolean;
  attended?: boolean;
  presented?: boolean | null;
  roleCode?: string;
  roleStatus?: (typeof ROLE_STATUSES)[number];
  elig?: (typeof ELIGIBILITY)[number];
  owed: CredType[];
  creds: Cred[];
  claim?: { url: string; expires: string };
  /** Real records: the registration or the person, for production's routes. */
  regId?: string;
  personId?: string;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ProdRecipient = Record<string, any>;
const asType = (t: string | null | undefined): CredType => {
  const v = String(t ?? "").toLowerCase();
  if (v in TYPES) return v as CredType;
  if (/keynote|speaker|panel/.test(v)) return "speaker";
  if (/chair/.test(v)) return "chair";
  if (/committee/.test(v)) return "committee";
  if (/present|author/.test(v)) return "presentation";
  return "participation";
};
/** A recipient from production's credentials route, as a roster row. */
function toRow(r: ProdRecipient): Row {
  const p = Array.isArray(r.participant) ? r.participant[0] : r.participant;
  const creds: Cred[] = (p?.credentials ?? []).map((c: ProdRecipient) => ({
    id: c.id, number: c.credential_number, type: asType(c.credential_type), title: c.title ?? TYPES[asType(c.credential_type)].title,
    status: c.status === "revoked" ? "revoked" : c.status === "superseded" ? "superseded" : "issued", file: String(c.storage_path ?? "").split("/").pop() || `${c.credential_number}.pdf`,
    at: longDay(c.issued_at), reason: c.revocation_reason ?? undefined, real: true,
  }));
  const snap = r.attendee_snapshot ?? {};
  if (r.recipient_kind === "person") {
    const type = asType(r.credential_type);
    return {
      id: r.id, kind: "person", personId: r.person_id, name: snap.name ?? "Recipient", email: snap.email ?? "", roles: r.role_display_name ?? String(r.role_code).replace(/_/g, " "),
      roleCode: r.role_code, roleStatus: r.role_status, elig: r.eligibility_status, owed: [type], creds,
    };
  }
  const status = String(p?.participation_status ?? "registered");
  const presenter = /present|author/i.test(String(r.participant_type ?? ""));
  return {
    id: r.id, kind: "registration", regId: r.id, name: snap.name ?? "Delegate", email: snap.email ?? "", roles: String(r.participant_type ?? "Delegate").replace(/_/g, " ").replace(/^./, (x: string) => x.toUpperCase()),
    reg: r.registration_number, paid: ["paid", "waived"].includes(r.payment_status), attended: ["attended", "presented"].includes(status), presented: presenter ? status === "presented" : null,
    owed: presenter ? ["participation", "presentation"] : ["participation"], creds,
  };
}

/** Production's credential actions for the open conference; undefined with sample data. */
type RealOps = {
  slug: string;
  json: <T>(path: string, body: unknown, method?: string) => Promise<T>;
  form: <T>(path: string, form: FormData) => Promise<T>;
  pdf: (id: string) => Promise<void>;
  done: () => void;
};
const RealCtx = createContext<RealOps | undefined>(undefined);

const today = () => new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const cred = (n: number, type: CredType): Cred => ({ id: `cr${n}`, number: `SV-CRED-${String(4100 + n)}`, type, title: TYPES[type].title, status: "issued", file: `${type}-${n}.pdf`, at: "22 Feb 2027" });

const ROWS: Row[] = [
  { id: "c1", kind: "registration", name: "P. Iyer", email: "piyer@example.edu", roles: "Delegate · Presenter", reg: "REG-0412", paid: true, attended: true, presented: true, owed: ["participation", "presentation"], creds: [cred(1, "participation"), cred(2, "presentation")] },
  { id: "c2", kind: "registration", name: "D. Ramesh", email: "dramesh@example.org", roles: "Presenter · Best paper", reg: "REG-0384", paid: true, attended: true, presented: true, owed: ["participation", "presentation"], creds: [] },
  { id: "c3", kind: "registration", name: "J. Okafor", email: "jokafor@example.org", roles: "Delegate", reg: "REG-0377", paid: true, attended: true, presented: null, owed: ["attendance"], creds: [] },
  { id: "c5", kind: "registration", name: "Y. Reddy", email: "yreddy@example.net", roles: "Listener", reg: "REG-0361", paid: false, attended: false, presented: null, owed: ["attendance"], creds: [] },
  { id: "c6", kind: "registration", name: "K. Bose", email: "kbose@example.edu", roles: "Presenter", reg: "REG-0352", paid: true, attended: true, presented: false, owed: ["participation"], creds: [] },
  { id: "c7", kind: "registration", name: "L. Thomas", email: "lthomas@example.org", roles: "Delegate", reg: "REG-0349", paid: true, attended: false, presented: null, owed: ["attendance"], creds: [] },
  { id: "p1", kind: "person", name: "Dr. A. Menon", email: "amenon@example.edu", roles: "Keynote speaker", roleCode: "keynote_speaker", roleStatus: "completed", elig: "eligible", owed: ["speaker"], creds: [] },
  { id: "p2", kind: "person", name: "Dr. S. Pillai", email: "spillai@example.edu", roles: "Session chair · Reviewer", roleCode: "session_chair", roleStatus: "completed", elig: "eligible", owed: ["chair", "reviewer"], creds: [cred(3, "chair")] },
  { id: "p3", kind: "person", name: "M. Varghese", email: "mvarghese@example.org", roles: "Volunteer", roleCode: "volunteer", roleStatus: "accepted", elig: "pending", owed: ["participation"], creds: [], claim: { url: "https://scholarvault.in/claim/sample-not-a-real-token", expires: "in 5 days" } },
];

const eligible = (r: Row) => (r.kind === "person" ? r.roleStatus === "completed" && (r.elig === "eligible" || r.elig === "overridden") : !!r.paid && !!r.attended);
const issuedOf = (r: Row) => r.creds.filter((c) => c.status === "issued");
const label = (v: string) => v.replaceAll("_", " ").replace(/^\w/, (l) => l.toUpperCase());

export function IssuedBoard() {
  const c = useCurrentConference();
  const real = useRealMode();
  const slug = useRealSlug();
  const q = useOrgQuery<{ recipients: ProdRecipient[]; setupRequired?: boolean; setupMessage?: string | null }>("org-credentials", (s) => `/conferences/organizer/${s}/credentials`);
  const api = useOrgApi();
  // Certificate names: who set a different name for certificates on their own profile (17 Dec 2026).
  const names = useOrgQuery<{ checked: number; differ: NameDiff[] }>("org-name-check", (s) => `/real/organizer/${s}/name-check`);
  const token = useTokenGetter();
  const refresh = useRefreshOrg();
  const [rows, setRows] = useState(real ? [] : ROWS);
  useEffect(() => {
    if (real) setRows((q.data?.recipients ?? []).map(toRow));
  }, [real, q.data]);
  const ops: RealOps | undefined = real && slug
    ? {
        slug,
        json: (path, body, method = "POST") => api(path, { method, body: JSON.stringify(body) }),
        form: async (path, form) => {
          const t = await token();
          const res = await fetch(`/api${path}`, { method: "POST", body: form, headers: t ? { Authorization: `Bearer ${t}` } : {} });
          const out = (await res.json().catch(() => ({}))) as { error?: string };
          if (!res.ok) throw new Error(out.error ?? `The server answered ${res.status}`);
          return out as never;
        },
        pdf: async (id) => {
          const w = window.open("", "_blank");
          try {
            const r = await api<{ url: string }>(`/real/organizer/${slug}/credentials/${id}/pdf`);
            if (w) w.location.href = r.url;
            else window.open(r.url, "_blank", "noopener");
          } catch (e) {
            w?.close();
            toast.error("No PDF", { description: e instanceof Error ? e.message : undefined });
          }
        },
        done: () => refresh("org-credentials"),
      }
    : undefined;
  const [publishFor, setPublishFor] = useState<Row | null>(null);
  const [adding, setAdding] = useState(false);
  const locked = c && c.phase !== "completed" && c.phase !== "live";
  const ready = rows.filter(eligible);
  const issuedPeople = rows.filter((r) => issuedOf(r).length > 0);
  const issuedCount = rows.reduce((a, r) => a + issuedOf(r).length, 0);
  const update = (id: string, f: (r: Row) => Row) => setRows((all) => all.map((r) => (r.id === id ? f(r) : r)));

  if (real && q.isLoading) return <div className="h-64 animate-pulse rounded-2xl border border-line bg-surface" aria-busy="true" />;
  if (real && q.error) return <p className="rounded-xl bg-bad-wash p-4 text-[13px] text-bad">{(q.error as Error).message}</p>;

  return (
    <RealCtx.Provider value={ops}>
    <div className="flex flex-col gap-4">
      {real && q.data?.setupRequired && <p className="rounded-xl bg-warn-wash px-3 py-2 text-xs text-warn">{q.data.setupMessage}</p>}
      {real && (names.data?.differ.length ?? 0) > 0 && <NameCheck diffs={names.data!.differ} checked={names.data!.checked} />}
      {locked && (
        <div className="flex items-start gap-3 rounded-xl border border-line bg-paper p-3 text-xs text-ink-2">
          <Award className="mt-0.5 size-4 shrink-0 text-ink-3" />
          <p>
            Certificates open when {c?.short} ends. Until then this shows who will be owed what, from registrations and roles so far.{!real && <span className="text-ink-3"> Sample.</span>}
          </p>
        </div>
      )}

      {/* How it works: production's two steps */}
      <ol className="grid gap-2 sm:grid-cols-2">
        {[
          { n: 1, t: "Confirm the evidence", d: "Payment and attendance in Registrations → On the day. Invited roles: mark Completed and Eligible here." },
          { n: 2, t: "Upload and publish", d: "Open a person, pick the certificate type, drop its PDF (10 MB at most), check the preview, publish." },
        ].map((s) => (
          <li key={s.n} className="flex gap-3 rounded-xl border border-line bg-surface p-3">
            <span className="num grid size-6 shrink-0 place-items-center rounded-full bg-ink text-[11px] font-semibold text-paper">{s.n}</span>
            <span>
              <span className="block text-[13px] font-semibold text-ink">{s.t}</span>
              <span className="block text-xs text-ink-3">{s.d}</span>
            </span>
          </li>
        ))}
      </ol>

      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <DonutChart
          variant="gauge"
          title="Issued"
          description="People with a certificate, of everyone eligible"
          centerLabel="people"
          max={Math.max(1, ready.length)}
          data={[{ id: "issued", label: "Issued", value: issuedPeople.filter(eligible).length, color: "var(--chart-1)" }]}
          legend={false}
          className="rounded-2xl border border-line bg-surface"
        />
        <div className="grid grid-cols-2 gap-2">
          {[
            { l: "Recipients", v: rows.length, tone: "text-ink" },
            { l: "Evidence confirmed", v: ready.length, tone: "text-ok" },
            { l: "Certificates issued", v: issuedCount, tone: "text-ink" },
            { l: "Evidence needed", v: rows.length - ready.length, tone: "text-warn" },
          ].map((m) => (
            <div key={m.l} className="rounded-xl border border-line bg-surface p-3">
              <p className="text-xs text-ink-3">{m.l}</p>
              <p className={cn("num mt-1 text-2xl font-semibold", m.tone)}>
                <NumberRoll value={m.v} />
              </p>
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-xs text-ink-3">Keynotes, chairs, moderators, panelists and volunteers can get certificates without registering.</p>
        <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
          <UserPlus /> Add a recipient
        </Button>
      </div>

      <DataTable<Row>
        label="Certificate roster"
        noun={["person", "people"]}
        rows={rows}
        searchable
        searchPlaceholder="Search name, email or registration"
        selectable
        columns={[
          { key: "name", header: "Person", value: (r) => `${r.name} ${r.email} ${r.reg ?? ""} ${r.roles}`, cell: (r) => <span className="min-w-0"><span className="block truncate text-[13px] font-medium text-ink">{r.name}</span><span className="block truncate text-[11px] text-ink-3">{r.roles}{r.reg ? ` · ${r.reg}` : ""}</span></span>, searchable: true, card: "title" },
          { key: "evidence", header: "Evidence", value: (r) => Number(eligible(r)), cell: (r) => <Evidence r={r} />, width: "190px", card: "subtitle" },
          { key: "certs", header: "Certificates", value: (r) => issuedOf(r).length, cell: (r) => <span className="num text-xs text-ink-2">{issuedOf(r).length} of {r.owed.length}</span>, width: "110px", card: "hidden" },
          { key: "state", header: "Status", value: (r) => (issuedOf(r).length >= r.owed.length ? 2 : eligible(r) ? 0 : 1), cell: (r) => <State r={r} />, sortable: true, width: "132px", card: "trailing" },
        ]}
        actions={[
          {
            id: "resend",
            label: "Resend certificate emails",
            progress: ["Queueing", "Queued"],
            run: async (sel) => {
              const n = sel.filter((r) => issuedOf(r).length).length;
              if (!n) throw new Error("none issued");
              if (ops) {
                const all = sel.flatMap((r) => issuedOf(r));
                const res = await Promise.allSettled(all.map((cr) => ops.json(`/conferences/organizer/${ops.slug}/credentials/${cr.id}/resend`, {})));
                const bad = res.filter((x) => x.status === "rejected").length;
                toast.success(`${all.length - bad} ${all.length - bad === 1 ? "email" : "emails"} queued`, { description: bad ? `${bad} didn't go.` : undefined });
                return;
              }
              await wait(800);
              toast.success(`${n} ${n === 1 ? "email" : "emails"} queued`, { description: "Sample: nothing was sent." });
            },
          },
        ]}
        renderDetail={(r) => <Detail r={r} onPublish={() => setPublishFor(r)} onChange={(f) => update(r.id, f)} />}
      />
      <p className="text-[11px] text-ink-3">{real ? "Publishing stores the PDF privately, adds its verify page and emails the person. Corrections that authors ask for are in the Corrections tab." : "Sample people and files. A PDF you pick stays in this tab; nothing is stored or emailed. Corrections that authors ask for are in the Corrections tab."}</p>

      <Publisher row={publishFor} onClose={() => setPublishFor(null)} onPublished={(id, cr) => update(id, (r) => ({ ...r, creds: [...r.creds, cr] }))} />
      <AddRecipient open={adding} onOpenChange={setAdding} onAdd={(r) => setRows((all) => [...all, r])} />
    </div>
    </RealCtx.Provider>
  );
}

function Tick({ on, label: l }: { on: boolean | null | undefined; label: string }) {
  return (
    <span title={`${l}: ${on == null ? "not needed" : on ? "yes" : "no"}`} className={cn("inline-flex h-5 items-center gap-1 rounded-md px-1.5 text-[11px]", on == null ? "bg-sunken text-ink-3" : on ? "bg-ok-wash text-ok" : "bg-bad-wash text-bad")}>
      {on == null ? <Minus className="size-3" /> : on ? <Check className="size-3" /> : <ShieldX className="size-3" />} {l}
    </span>
  );
}

function Evidence({ r }: { r: Row }) {
  if (r.kind === "person")
    return (
      <span className="flex flex-wrap gap-1">
        <Tick on={r.roleStatus === "completed" ? true : r.roleStatus === "declined" || r.roleStatus === "cancelled" ? false : null} label={label(r.roleStatus ?? "pending")} />
        <Tick on={r.elig === "eligible" || r.elig === "overridden" ? true : r.elig === "ineligible" ? false : null} label={label(r.elig ?? "pending")} />
      </span>
    );
  return (
    <span className="flex flex-wrap gap-1">
      <Tick on={r.paid} label="Paid" />
      <Tick on={r.attended} label="Here" />
      <Tick on={r.presented} label="Talk" />
    </span>
  );
}

function State({ r }: { r: Row }) {
  const done = issuedOf(r).length >= r.owed.length;
  const s = done ? ["Issued", "bg-ok-wash text-ok"] : eligible(r) ? ["Ready", "bg-brand-wash text-brand-ink"] : ["Needs evidence", "bg-warn-wash text-warn"];
  return <span className={cn("inline-flex h-5 items-center whitespace-nowrap rounded-md px-1.5 text-[11px] font-medium", s[1])}>{s[0]}</span>;
}

function Detail({ r, onPublish, onChange }: { r: Row; onPublish: () => void; onChange: (f: (r: Row) => Row) => void }) {
  const ok = eligible(r);
  const ops = useContext(RealCtx);
  /** Real: production's recipients PATCH; the pill moves back if it fails. */
  const setRole = (patch: Partial<Row>, body: Record<string, unknown>) => {
    const before = { roleStatus: r.roleStatus, elig: r.elig };
    onChange((x) => ({ ...x, ...patch }));
    if (!ops) return;
    ops.json(`/conferences/organizer/${ops.slug}/recipients`, { person_id: r.personId, role_code: r.roleCode, ...body }, "PATCH").then(
      () => ops.done(),
      (e: unknown) => (onChange((x) => ({ ...x, ...before })), toast.error("That didn't save", { description: e instanceof Error ? e.message : undefined })),
    );
  };
  const makeClaim = () => {
    if (!ops) return void (onChange((x) => ({ ...x, claim: { url: `https://scholarvault.in/claim/sample-${x.id}-${Date.now().toString(36)}`, expires: "in 7 days" } })), toast.success("One-time claim link made", { description: "Valid 7 days. Copy it now: it isn't shown again after a refresh. Sample." }));
    ops.json<{ claim: { claim_url: string; expires_at: string } }>(`/conferences/organizer/${ops.slug}/recipient-claims`, { person_id: r.personId, expires_in_days: 7 }).then(
      (out) => (onChange((x) => ({ ...x, claim: { url: out.claim.claim_url, expires: longDay(out.claim.expires_at) } })), toast.success("One-time claim link made", { description: "Valid 7 days, and emailed to them. Copy it now: it isn't shown again after a refresh." })),
      (e: unknown) => void toast.error("No claim link", { description: e instanceof Error ? e.message : undefined }),
    );
  };
  return (
    <div className="flex flex-col gap-3 py-1">
      {r.kind === "person" && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-paper p-2.5">
          <span className="text-xs text-ink-3">Role</span>
          <PillSelect size="sm" label="Role status" value={r.roleStatus} onValueChange={(v) => setRole({ roleStatus: v as Row["roleStatus"] }, { role_status: v })} options={ROLE_STATUSES.map((v) => ({ value: v, label: label(v) }))} />
          <span className="text-xs text-ink-3">Eligibility</span>
          <PillSelect size="sm" label="Eligibility" value={r.elig} onValueChange={(v) => setRole({ elig: v as Row["elig"] }, { eligibility_status: v, ...(v === "overridden" ? { organizer_notes: "Eligible by the chair's decision" } : {}) })} options={ELIGIBILITY.map((v) => ({ value: v, label: label(v), description: v === "overridden" ? "Eligible by the chair's decision" : undefined }))} />
          <span className="ml-auto">
            {r.claim ? (
              <span className="flex items-center gap-1.5">
                <span className="hidden max-w-48 truncate font-mono text-[10px] text-ink-3 sm:inline">{r.claim.url}</span>
                <CopyButton text={r.claim.url} size="xs" label="Copy claim link" />
                {!ops && (
                  <Button size="xs" variant="ghost" onClick={() => (onChange((x) => ({ ...x, claim: undefined })), toast.success("Claim link revoked"))}>
                    Revoke
                  </Button>
                )}
              </span>
            ) : (
              <Button size="xs" variant="outline" onClick={makeClaim}>
                <Link2 /> Claim link
              </Button>
            )}
          </span>
        </div>
      )}

      <div className="flex flex-wrap gap-3">
        {r.creds.map((cr) => (
          <CredCard key={cr.id} r={r} cr={cr} onChange={onChange} />
        ))}
        {r.owed
          .filter((t) => !issuedOf(r).some((cr) => cr.type === t))
          .map((t) => (
            <button
              key={t}
              type="button"
              disabled={!ok}
              onClick={onPublish}
              className="flex h-28 w-44 flex-col items-start justify-between rounded-lg border border-dashed border-line-strong p-2.5 text-left transition-colors enabled:hover:bg-sunken/60 disabled:opacity-60"
            >
              <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-3">Not issued</span>
              <span>
                <span className="block text-[12px] font-semibold text-ink">{TYPES[t].label}</span>
                <span className="flex items-center gap-1 text-[11px] text-ink-2">{ok ? <><FileUp className="size-3" /> Upload and publish</> : "Needs evidence first"}</span>
              </span>
            </button>
          ))}
      </div>
    </div>
  );
}

function CredCard({ r, cr, onChange }: { r: Row; cr: Cred; onChange: (f: (r: Row) => Row) => void }) {
  const [action, setAction] = useState<"revoke" | "reissue" | null>(null);
  const ops = useContext(RealCtx);
  const live = cr.status === "issued";
  return (
    <div className="flex w-56 flex-col gap-2">
      <Stamp on={live} mark="Issued" detail={r.name} tone="success" shape="seal" position="top-right" size={0.45} seed={cr.id}>
        <div className={cn("flex h-28 flex-col justify-between rounded-lg border border-line bg-paper p-2.5", !live && "opacity-60")}>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-3">{cr.status === "issued" ? "Certificate" : cr.status === "revoked" ? "Revoked" : "Superseded"}</p>
          <div>
            <p className="truncate text-[12px] font-semibold text-ink">{cr.title}</p>
            <p className="truncate font-mono text-[10px] text-ink-3">{cr.number}</p>
            <p className="truncate text-[10px] text-ink-3">{cr.reason ? `Reason: ${cr.reason}` : `Issued ${cr.at}`}</p>
          </div>
        </div>
      </Stamp>
      <div className="flex flex-wrap gap-1">
        <Button size="xs" variant="ghost" onClick={() => (ops ? window.open(`/v/${encodeURIComponent(cr.number)}`, "_blank", "noopener") : toast.success(`Verify page for ${cr.number}`, { description: "Opens the public verification page in the live app. Sample." }))}>
          <ExternalLink /> Verify
        </Button>
        <Button size="xs" variant="ghost" onClick={() => (cr.url ? window.open(cr.url, "_blank", "noopener") : ops && cr.real ? void ops.pdf(cr.id) : toast.success(`${cr.file}`, { description: "Sample certificate: no file stored." }))}>
          <Download /> PDF
        </Button>
        {live && (
          <>
            <Button
              size="xs"
              variant="ghost"
              onClick={() =>
                ops
                  ? ops.json(`/conferences/organizer/${ops.slug}/credentials/${cr.id}/resend`, {}).then(
                      () => void toast.success(`Email to ${r.name} queued`, { description: r.email || undefined }),
                      (e: unknown) => void toast.error("Not resent", { description: e instanceof Error ? e.message : undefined }),
                    )
                  : toast.success(`Email to ${r.name} queued`, { description: "Sample: nothing was sent." })
              }
            >
              <Mail /> Resend
            </Button>
            <Button size="xs" variant="ghost" className="text-bad" onClick={() => setAction("revoke")}>
              <ShieldX /> Revoke
            </Button>
          </>
        )}
        {cr.status !== "superseded" && (
          <Button size="xs" variant="ghost" onClick={() => setAction("reissue")}>
            <RotateCcw /> Reissue
          </Button>
        )}
      </div>
      <LifecycleDialog
        action={action}
        cr={cr}
        onClose={() => setAction(null)}
        onDone={async (reason, title, file) => {
          if (ops) {
            if (action === "revoke") await ops.json(`/conferences/organizer/${ops.slug}/credentials/${cr.id}/revoke`, { reason });
            else {
              const f = new FormData();
              f.set("reason", reason);
              f.set("title", title);
              if (file) f.set("certificate", file);
              await ops.form(`/conferences/organizer/${ops.slug}/credentials/${cr.id}/reissue`, f);
            }
            ops.done();
          }
          if (action === "revoke") onChange((x) => ({ ...x, creds: x.creds.map((y) => (y.id === cr.id ? { ...y, status: "revoked", reason } : y)) }));
          else
            onChange((x) => ({
              ...x,
              creds: [...x.creds.map((y) => (y.id === cr.id ? { ...y, status: "superseded" as const, reason } : y)), { ...cr, id: `${cr.id}-r${Date.now()}`, number: `${cr.number}-R`, title, status: "issued", file: file?.name ?? cr.file, url: file ? URL.createObjectURL(file) : cr.url, at: today(), reason: undefined }],
            }));
          toast.success(action === "revoke" ? "Certificate revoked" : "Corrected certificate issued", { description: action === "revoke" ? `Its verify page now says Revoked.${ops ? "" : " Sample."}` : `The original is marked superseded.${ops ? "" : " Sample."}` });
          setAction(null);
        }}
      />
    </div>
  );
}

function LifecycleDialog({ action, cr, onClose, onDone }: { action: "revoke" | "reissue" | null; cr: Cred; onClose: () => void; onDone: (reason: string, title: string, file?: File) => void | Promise<void> }) {
  const ops = useContext(RealCtx);
  const [reason, setReason] = useState("");
  const [title, setTitle] = useState(cr.title);
  const [file, setFile] = useState<File | undefined>();
  return (
    <Dialog open={!!action} onOpenChange={(o) => !o && onClose()}>
      <DialogPopup className="max-w-md" bottomStickOnMobile>
        <DialogHeader>
          <DialogTitle>{action === "revoke" ? `Revoke ${cr.number}` : `Reissue ${cr.number}`}</DialogTitle>
          <DialogDescription>{action === "revoke" ? "The verify page will say it was revoked, with the date. The reason is kept in the audit log." : "Upload the corrected PDF. The original is marked superseded and points to the new one."}</DialogDescription>
        </DialogHeader>
        <DialogPanel className="flex flex-col gap-3">
          <Textarea label="Reason" minRows={2} value={reason} onValueChange={setReason} placeholder={action === "revoke" ? "Issued to the wrong person" : "Name spelled wrongly"} />
          {action === "reissue" && (
            <>
              <Input label="Title" value={title} onValueChange={setTitle} />
              <DropZone accept="application/pdf" maxSize={10 * 1024 * 1024} maxFiles={1} multiple={false} title="Drop the corrected PDF" hint="PDF, 10 MB at most" onFilesChange={(f) => setFile(f[0])} />
            </>
          )}
        </DialogPanel>
        <DialogFooter>
          <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
          <AsyncButton
            size="default"
            disabled={!reason.trim() || (action === "reissue" && !file)}
            className={action === "revoke" ? "bg-bad text-white hover:bg-bad/90" : undefined}
            labels={{ idle: action === "revoke" ? "Revoke" : "Reissue", pending: "Working", success: "Done" }}
            run={async () => {
              if (!ops) await wait(700);
              try {
                await onDone(reason.trim(), title.trim(), file);
              } catch (e) {
                toast.error("That didn't go through", { description: e instanceof Error ? e.message : undefined });
                throw e;
              }
              setReason("");
              setFile(undefined);
            }}
          />
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function useNarrow() {
  const [narrow, setNarrow] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches);
  useEffect(() => {
    const m = window.matchMedia("(max-width: 767px)");
    const on = () => setNarrow(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return narrow;
}

/** Production's publisher: type, role, title, the PDF with a preview, a check, publish. */
function Publisher({ row, onClose, onPublished }: { row: Row | null; onClose: () => void; onPublished: (id: string, cr: Cred) => void }) {
  const narrow = useNarrow();
  return (
    <Sheet open={!!row} onOpenChange={(o) => !o && onClose()}>
      <SheetPopup side={narrow ? "bottom" : "right"} className={cn(narrow ? "max-h-[92dvh] rounded-t-2xl" : "w-full max-w-2xl")}>
        {row && <PublisherBody key={row.id} row={row} onDone={(cr) => (onPublished(row.id, cr), onClose())} />}
      </SheetPopup>
    </Sheet>
  );
}

function PublisherBody({ row, onDone }: { row: Row; onDone: (cr: Cred) => void }) {
  const ops = useContext(RealCtx);
  const first = row.owed.find((t) => !issuedOf(row).some((c) => c.type === t)) ?? row.owed[0];
  const [type, setType] = useState<CredType>(first);
  const [role, setRole] = useState(TYPES[first].label);
  const [title, setTitle] = useState(TYPES[first].title);
  const [file, setFile] = useState<File | undefined>();
  const [checked, setChecked] = useState(false);
  const url = useMemo(() => (file ? URL.createObjectURL(file) : undefined), [file]);

  return (
    <>
      <SheetHeader>
        <SheetTitle>Publish a certificate</SheetTitle>
        <SheetDescription>
          For {row.name} · {row.email}. A PDF you pick is only a preview until you publish.
        </SheetDescription>
      </SheetHeader>
      <SheetPanel className="flex flex-col gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-medium text-ink">Certificate type</span>
            <PillSelect
              label="Certificate type"
              block
              value={type}
              onValueChange={(v) => {
                const t = v as CredType;
                setType(t);
                setRole(TYPES[t].label);
                setTitle(TYPES[t].title);
              }}
              options={(Object.keys(TYPES) as CredType[]).map((t) => ({ value: t, label: TYPES[t].label, description: row.owed.includes(t) ? "Owed to this person" : undefined }))}
            />
          </div>
          <Input label="Role on the certificate" value={role} onValueChange={setRole} />
        </div>
        <Input label="Title" value={title} onValueChange={setTitle} />
        <DropZone accept="application/pdf" maxSize={10 * 1024 * 1024} maxFiles={1} multiple={false} title="Drop the certificate PDF" hint="PDF, 10 MB at most. Made in your own design tool." onFilesChange={(f) => (setFile(f[0]), setChecked(false))} />
        <AnimatePresence initial={false}>
          {url && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden rounded-xl border border-line">
              <div className="flex items-center gap-2 border-b border-line bg-paper px-3 py-1.5 text-[11px] text-ink-3">
                <ShieldCheck className="size-3.5" /> Preview · {file?.name}
                <button type="button" aria-label="Remove file" className="ml-auto" onClick={() => setFile(undefined)}>
                  <X className="size-3.5" />
                </button>
              </div>
              <iframe title="Certificate preview" src={url} className="h-[360px] w-full bg-white" />
            </motion.div>
          )}
        </AnimatePresence>
        <Checkbox checked={checked} onCheckedChange={setChecked} disabled={!file} label="I checked the name, title and details in the preview" description="Publishing adds a verify page and emails the person." />
        <AsyncButton
          className="self-end"
          size="default"
          disabled={!file || !checked || !title.trim()}
          icon={<Award />}
          labels={{ idle: "Publish certificate", pending: "Publishing", success: "Published" }}
          run={async () => {
            if (ops) {
              const f = new FormData();
              f.set("target_type", row.kind);
              if (row.regId) f.set("registration_id", row.regId);
              if (row.personId) f.set("person_id", row.personId);
              if (row.roleCode) f.set("role_code", row.roleCode);
              f.set("credential_type", type);
              f.set("title", title.trim());
              f.set("role_label", role.trim());
              f.set("certificate", file!);
              try {
                const out = await ops.form<{ credential: { id: string; credential_number: string; issued_at: string } }>(`/conferences/organizer/${ops.slug}/credentials`, f);
                onDone({ id: out.credential.id, number: out.credential.credential_number, type, title: title.trim(), status: "issued", file: file!.name, url, at: longDay(out.credential.issued_at), real: true });
                toast.success(`${title.trim()} published for ${row.name}`, { description: "Its verify page is live and the email is on its way." });
                ops.done();
              } catch (e) {
                toast.error("Not published", { description: e instanceof Error ? e.message : undefined });
                throw e;
              }
              return;
            }
            await wait(900);
            onDone({ id: `cr${Date.now()}`, number: `SV-CRED-${String(Date.now()).slice(-4)}`, type, title: title.trim(), status: "issued", file: file!.name, url, at: today() });
            toast.success(`${title.trim()} published for ${row.name}`, { description: "Sample: kept in this tab; nothing was stored or emailed." });
          }}
        />
        <div className="rounded-xl bg-paper p-3 text-[11px] leading-relaxed text-ink-3">
          <p className="font-medium text-ink-2">Before it goes live</p>
          <p>Private storage holds the PDF; the person and anyone with the verify link can open it. A failed check publishes nothing.</p>
        </div>
      </SheetPanel>
    </>
  );
}

function AddRecipient({ open, onOpenChange, onAdd }: { open: boolean; onOpenChange: (o: boolean) => void; onAdd: (r: Row) => void }) {
  const ops = useContext(RealCtx);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [inst, setInst] = useState("");
  const [role, setRole] = useState<string>("keynote_speaker");
  const ok = name.trim() && /.+@.+\..+/.test(email);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-md" bottomStickOnMobile>
        <DialogHeader>
          <DialogTitle>Add a recipient</DialogTitle>
          <DialogDescription>For someone who didn't register: a keynote, a chair, a volunteer. They qualify once their role is Completed and Eligible.</DialogDescription>
        </DialogHeader>
        <DialogPanel className="flex flex-col gap-3">
          <Input label="Name" value={name} onValueChange={setName} placeholder="Dr. A. Example" />
          <Input label="Email" value={email} onValueChange={setEmail} placeholder="name@university.edu" />
          <Input label="Institution" hint="Optional" value={inst} onValueChange={setInst} />
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-medium text-ink">Role</span>
            <PillSelect label="Role" block value={role} onValueChange={setRole} options={ROLES.map((r) => ({ value: r.value, label: r.label }))} />
          </div>
        </DialogPanel>
        <DialogFooter>
          <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
          <AsyncButton
            size="default"
            disabled={!ok}
            labels={{ idle: "Add", pending: "Adding", success: "Added" }}
            run={async () => {
              const r = ROLES.find((x) => x.value === role)!;
              if (ops) {
                const roleCode = r.value === "committee" ? "committee_member" : r.value;
                try {
                  await ops.json(`/conferences/organizer/${ops.slug}/recipients`, { display_name: name.trim(), email: email.trim(), institution: inst.trim() || undefined, role_code: roleCode, role_status: "invited", eligibility_status: "pending" });
                } catch (e) {
                  toast.error("Not added", { description: e instanceof Error ? e.message : undefined });
                  throw e;
                }
                ops.done();
                toast.success(`${name.trim()} added`, { description: "Mark their role Completed and Eligible to issue." });
              } else {
                await wait(600);
                onAdd({ id: `p${Date.now()}`, kind: "person", name: name.trim(), email: email.trim(), roles: r.label, roleCode: r.value, roleStatus: "invited", elig: "pending", owed: [r.type], creds: [] });
                toast.success(`${name.trim()} added`, { description: "Sample: no email went out." });
              }
              setName("");
              setEmail("");
              setInst("");
              onOpenChange(false);
            }}
          />
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

type NameDiff = { personId: string; roster: string; profile: string; kind: "order" | "different" };

/**
 * The name check (17 Dec 2026): people whose roster name differs from the name they set for certificates on their own
 * ScholarVault profile. Certificates print what is on the PDF you upload, so match it before publishing. Folded to a
 * line; open for the list. Read only: nothing here changes a roster or a profile.
 */
function NameCheck({ diffs, checked }: { diffs: NameDiff[]; checked: number }) {
  const [open, setOpen] = useState(false);
  const different = diffs.filter((d) => d.kind === "different").length;
  return (
    <section className="overflow-hidden rounded-2xl border border-warn/30 bg-warn-wash/40">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-start gap-3 px-4 py-3 text-left">
        <ShieldX className="mt-0.5 size-4 shrink-0 text-warn" />
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-semibold text-ink">
            {diffs.length} {diffs.length === 1 ? "name differs" : "names differ"} from the person's own certificate name
          </span>
          <span className="block text-[12px] leading-relaxed text-ink-2">
            Of {checked} people with a ScholarVault account{different < diffs.length ? `, ${diffs.length - different} only in word order` : ""}. Certificates print what's on the PDF you upload: match it before publishing.
          </span>
        </span>
        <span className="shrink-0 text-[12px] font-medium text-ink-2">{open ? "Hide" : "Show"}</span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.ul initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="divide-y divide-line overflow-hidden border-t border-line bg-surface">
            {diffs.map((d) => (
              <li key={d.personId} className="grid grid-cols-1 gap-1 px-4 py-2.5 text-[12.5px] sm:grid-cols-[1fr_auto_1fr] sm:items-center sm:gap-3">
                <span className="min-w-0">
                  <span className="block text-[10.5px] font-medium uppercase tracking-wide text-ink-3">On the roster</span>
                  <span className="block truncate text-ink">{d.roster}</span>
                </span>
                <span aria-hidden className="hidden text-ink-3 sm:block">→</span>
                <span className="min-w-0">
                  <span className="block text-[10.5px] font-medium uppercase tracking-wide text-ink-3">Their certificate name</span>
                  <span className="flex items-center gap-2 truncate font-medium text-ink">
                    {d.profile}
                    <span className={cn("shrink-0 rounded-full px-1.5 py-px text-[10px] font-semibold", d.kind === "order" ? "bg-sunken text-ink-3" : "bg-warn-wash text-warn")}>{d.kind === "order" ? "Word order" : "Different"}</span>
                  </span>
                </span>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </section>
  );
}
