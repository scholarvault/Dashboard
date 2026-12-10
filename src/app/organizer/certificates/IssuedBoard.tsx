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
 * Sample people and files; nothing is stored, emailed or published.
 */
import { useEffect, useMemo, useState } from "react";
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

type Cred = { id: string; number: string; type: CredType; title: string; status: "issued" | "revoked" | "superseded"; file: string; url?: string; at: string; reason?: string };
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
};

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
  const [rows, setRows] = useState(ROWS);
  const [publishFor, setPublishFor] = useState<Row | null>(null);
  const [adding, setAdding] = useState(false);
  const locked = c && c.phase !== "completed" && c.phase !== "live";
  const ready = rows.filter(eligible);
  const issuedPeople = rows.filter((r) => issuedOf(r).length > 0);
  const issuedCount = rows.reduce((a, r) => a + issuedOf(r).length, 0);
  const update = (id: string, f: (r: Row) => Row) => setRows((all) => all.map((r) => (r.id === id ? f(r) : r)));

  return (
    <div className="flex flex-col gap-4">
      {locked && (
        <div className="flex items-start gap-3 rounded-xl border border-line bg-paper p-3 text-xs text-ink-2">
          <Award className="mt-0.5 size-4 shrink-0 text-ink-3" />
          <p>
            Certificates open when {c?.short} ends. Until then this shows who will be owed what, from registrations and roles so far. <span className="text-ink-3">Sample.</span>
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
              await wait(800);
              toast.success(`${n} ${n === 1 ? "email" : "emails"} queued`, { description: "Sample: nothing was sent." });
            },
          },
        ]}
        renderDetail={(r) => <Detail r={r} onPublish={() => setPublishFor(r)} onChange={(f) => update(r.id, f)} />}
      />
      <p className="text-[11px] text-ink-3">Sample people and files. A PDF you pick stays in this tab; nothing is stored or emailed. Corrections that authors ask for are in the Corrections tab.</p>

      <Publisher row={publishFor} onClose={() => setPublishFor(null)} onPublished={(id, cr) => update(id, (r) => ({ ...r, creds: [...r.creds, cr] }))} />
      <AddRecipient open={adding} onOpenChange={setAdding} onAdd={(r) => setRows((all) => [...all, r])} />
    </div>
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
  return (
    <div className="flex flex-col gap-3 py-1">
      {r.kind === "person" && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-paper p-2.5">
          <span className="text-xs text-ink-3">Role</span>
          <PillSelect size="sm" label="Role status" value={r.roleStatus} onValueChange={(v) => onChange((x) => ({ ...x, roleStatus: v as Row["roleStatus"] }))} options={ROLE_STATUSES.map((v) => ({ value: v, label: label(v) }))} />
          <span className="text-xs text-ink-3">Eligibility</span>
          <PillSelect size="sm" label="Eligibility" value={r.elig} onValueChange={(v) => onChange((x) => ({ ...x, elig: v as Row["elig"] }))} options={ELIGIBILITY.map((v) => ({ value: v, label: label(v), description: v === "overridden" ? "Eligible by the chair's decision" : undefined }))} />
          <span className="ml-auto">
            {r.claim ? (
              <span className="flex items-center gap-1.5">
                <span className="hidden max-w-48 truncate font-mono text-[10px] text-ink-3 sm:inline">{r.claim.url}</span>
                <CopyButton text={r.claim.url} size="xs" label="Copy claim link" />
                <Button size="xs" variant="ghost" onClick={() => (onChange((x) => ({ ...x, claim: undefined })), toast.success("Claim link revoked"))}>
                  Revoke
                </Button>
              </span>
            ) : (
              <Button size="xs" variant="outline" onClick={() => (onChange((x) => ({ ...x, claim: { url: `https://scholarvault.in/claim/sample-${x.id}-${Date.now().toString(36)}`, expires: "in 7 days" } })), toast.success("One-time claim link made", { description: "Valid 7 days. Copy it now: it isn't shown again after a refresh. Sample." }))}>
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
        <Button size="xs" variant="ghost" onClick={() => toast.success(`Verify page for ${cr.number}`, { description: "Opens the public verification page in the live app. Sample." })}>
          <ExternalLink /> Verify
        </Button>
        <Button size="xs" variant="ghost" onClick={() => (cr.url ? window.open(cr.url, "_blank", "noopener") : toast.success(`${cr.file}`, { description: "Sample certificate: no file stored." }))}>
          <Download /> PDF
        </Button>
        {live && (
          <>
            <Button size="xs" variant="ghost" onClick={() => toast.success(`Email to ${r.name} queued`, { description: "Sample: nothing was sent." })}>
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
        onDone={(reason, title, file) => {
          if (action === "revoke") onChange((x) => ({ ...x, creds: x.creds.map((y) => (y.id === cr.id ? { ...y, status: "revoked", reason } : y)) }));
          else
            onChange((x) => ({
              ...x,
              creds: [...x.creds.map((y) => (y.id === cr.id ? { ...y, status: "superseded" as const, reason } : y)), { ...cr, id: `${cr.id}-r${Date.now()}`, number: `${cr.number}-R`, title, status: "issued", file: file?.name ?? cr.file, url: file ? URL.createObjectURL(file) : cr.url, at: today(), reason: undefined }],
            }));
          toast.success(action === "revoke" ? "Certificate revoked" : "Corrected certificate issued", { description: action === "revoke" ? "Its verify page now says Revoked. Sample." : "The original is marked superseded. Sample." });
          setAction(null);
        }}
      />
    </div>
  );
}

function LifecycleDialog({ action, cr, onClose, onDone }: { action: "revoke" | "reissue" | null; cr: Cred; onClose: () => void; onDone: (reason: string, title: string, file?: File) => void }) {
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
              await wait(700);
              onDone(reason.trim(), title.trim(), file);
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
              await wait(600);
              const r = ROLES.find((x) => x.value === role)!;
              onAdd({ id: `p${Date.now()}`, kind: "person", name: name.trim(), email: email.trim(), roles: r.label, roleCode: r.value, roleStatus: "invited", elig: "pending", owed: [r.type], creds: [] });
              toast.success(`${name.trim()} added`, { description: "Sample: no email went out." });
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
