/**
 * One edition, end to end: the live portal's five edition tabs (Abstracts,
 * People & programme, Requests, Registrations, Completion & certificates)
 * redrawn as a modern workspace. Same jobs, new layout: a queue and a
 * detail pane, labelled actions instead of an icon strip, one trust score,
 * and every action that emails a person held, not clicked.
 * Sample people and numbers; nobody from the live portal.
 */
import { useState, type JSX } from "react";
import {
  Award,
  Bot,
  Check,
  CircleDashed,
  Copy,
  Download,
  ExternalLink,
  FileDown,
  GripVertical,
  HandCoins,
  Link2,
  Mail,
  MailCheck,
  MoreHorizontal,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  ShieldX,
  Sparkles,
  Ticket,
  UserPlus,
  XCircle,
} from "lucide-react";
import { HoldToConfirm } from "@/components/hairline/hold-to-confirm";
import { Steps } from "@/components/hairline/steps";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { Meter, Ring, Seg, Tag } from "@/widgets/kit";
import { ProgrammeWidget } from "@/widgets/organizer";
import { SourceTile } from "@/widgets/sources";

const hold = () => new Promise<void>((r) => setTimeout(r, 600));

export type EditionSection = "abstracts" | "people" | "requests" | "registrations" | "certificates";
const SECTION: Record<EditionSection, () => JSX.Element> = { abstracts: AbstractsTab, people: PeopleTab, requests: RequestsTab, registrations: RegistrationsTab, certificates: CertificatesTab };

/** `only`: one section on its own page (the sidebar row opens it), no tab strip and no edition header; the page header names the conference. */
export function EditionWorkspace({ only }: { only?: EditionSection } = {}) {
  const [tab, setTab] = useState("abstracts");
  if (only) {
    const C = SECTION[only];
    return <C />;
  }
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-paper shadow-card">
      <EditionHeader />
      <Tabs value={tab} onValueChange={(v) => setTab(String(v))} className="gap-0">
        <div className="border-b border-line bg-surface px-4">
          <TabsList variant="underline" className="w-full justify-start">
            <TabsTab value="abstracts">
              Abstracts <Count n={38} />
            </TabsTab>
            <TabsTab value="people">People and programme</TabsTab>
            <TabsTab value="requests">
              Requests <Count n={2} tone="brand" />
            </TabsTab>
            <TabsTab value="registrations">
              Registrations and payments <Count n={1} tone="brand" />
            </TabsTab>
            <TabsTab value="certificates">Certificates</TabsTab>
          </TabsList>
        </div>
        <div className="p-4">
          <TabsPanel value="abstracts">
            <AbstractsTab />
          </TabsPanel>
          <TabsPanel value="people">
            <PeopleTab />
          </TabsPanel>
          <TabsPanel value="requests">
            <RequestsTab />
          </TabsPanel>
          <TabsPanel value="registrations">
            <RegistrationsTab />
          </TabsPanel>
          <TabsPanel value="certificates">
            <CertificatesTab />
          </TabsPanel>
        </div>
      </Tabs>
    </div>
  );
}

function Count({ n, tone }: { n: number; tone?: "brand" }) {
  return <span className={cn("num ml-1.5 rounded-full px-1.5 text-[11px]", tone === "brand" ? "bg-brand text-white" : "bg-sunken text-ink-2")}>{n}</span>;
}

function EditionHeader() {
  return (
    <div className="border-b border-line bg-gradient-to-b from-brand-wash/40 to-surface p-5">
      <div className="flex flex-wrap items-start gap-4">
        <span className="grid size-12 shrink-0 place-items-center rounded-xl border border-brand/30 bg-brand-wash text-sm font-bold text-brand-ink">ICDS</span>
        <div className="min-w-[min(100%,18rem)] flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Tag className="bg-ok-wash text-ok">
              <span className="size-1.5 rounded-full bg-ok" /> Submissions open
            </Tag>
            <Tag className="bg-sunken text-ink-2">Virtual</Tag>
            <Tag className="bg-sunken text-ink-2">Online, India</Tag>
            <Tag className="bg-sunken text-ink-2">20 Feb 2027 · 77 days</Tag>
          </div>
          <h3 className="mt-1.5 text-xl font-semibold tracking-tight text-ink">International Conference on Data Systems 2027</h3>
          <p className="text-xs text-ink-3">Series ICDS · edition 3 · General chair and 2 co-organizers</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="ghost">
            <RefreshCw /> Sync
          </Button>
          <Button size="sm" variant="outline">
            <Send /> Message people
          </Button>
          <Button size="sm" variant="outline">
            <Settings2 /> Edition settings
          </Button>
          <Button size="sm">
            <Sparkles /> Ask AI
          </Button>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {[
          ["Abstracts", "412", "38 to screen"],
          ["Interested", "64", "brochure, enquiries"],
          ["Started checkout", "140", "53 did not finish"],
          ["Registered", "87", "80 paid · 7 waived"],
          ["Revenue", "₹4,34,913", "Omniware and wires"],
          ["Trust", "10/10", "one score, 8 checks"],
        ].map(([k, v, s]) => (
          <div key={k} className={cn("rounded-xl border bg-surface px-3 py-2.5", k === "Trust" ? "border-ok/40" : "border-line")}>
            <p className="text-[11px] text-ink-3">{k}</p>
            <p className={cn("num text-lg font-semibold tracking-tight", k === "Trust" ? "text-ok" : "text-ink")}>{v}</p>
            <p className="truncate text-[11px] text-ink-3">{s}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ── Abstracts: queue + paper ─────────────────────────────── */

type Stage = "screening" | "review" | "decision" | "done";
const PAPERS: { id: string; title: string; author: string; inst: string; track: string; stage: Stage; reviews: string; flag?: string }[] = [
  { id: "SV-ICDS-0412", title: "Adaptive, explainable mitigation of web attacks on e-commerce sites", author: "P. Iyer", inst: "Engineering college, Chennai", track: "Security and trustworthy AI", stage: "decision", reviews: "2/2" },
  { id: "SV-ICDS-0398", title: "Federated learning for crop yield prediction in semi-arid districts", author: "R. Nair", inst: "Agricultural university, Coimbatore", track: "Applied ML", stage: "review", reviews: "1/2" },
  { id: "SV-ICDS-0401", title: "Low-cost spectroscopy for milk adulteration screening", author: "S. Khan", inst: "Institute of technology, Pune", track: "Health informatics", stage: "screening", reviews: "0/2", flag: "Same title as 0399" },
  { id: "SV-ICDS-0377", title: "Graph neural networks for power-grid fault localisation", author: "A. Das", inst: "University, Kolkata", track: "Networks", stage: "done", reviews: "2/2" },
];
const STAGE_LABEL: Record<Stage, string> = { screening: "Screening", review: "Peer review", decision: "Decision", done: "Decided" };

function AbstractsTab() {
  const [filter, setFilter] = useState<"all" | Stage>("all");
  const [open, setOpen] = useState(0);
  const list = PAPERS.filter((p) => filter === "all" || p.stage === filter);
  const p = list[Math.min(open, list.length - 1)] ?? PAPERS[0];
  return (
    <div className="grid gap-4 xl:grid-cols-[340px_1fr]">
      <div className="flex flex-col gap-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 z-10 size-4 -translate-y-1/2 text-ink-3" />
          <Input placeholder="Search title, author, ID" className="pl-8" />
        </div>
        <Seg
          value={filter}
          onChange={(v) => {
            setFilter(v);
            setOpen(0);
          }}
          options={[
            { value: "all", label: "All" },
            { value: "screening", label: "Screen" },
            { value: "review", label: "Review" },
            { value: "decision", label: "Decide" },
          ]}
        />
        <ul className="flex flex-col gap-1.5">
          {list.map((x, i) => (
            <li key={x.id}>
              <button type="button" onClick={() => setOpen(i)} className={cn("w-full rounded-xl border p-3 text-left transition-colors", p.id === x.id ? "border-brand/50 bg-brand-wash/40" : "border-line bg-surface hover:bg-sunken/60")}>
                <p className="flex items-center justify-between font-mono text-[10px] text-ink-3">
                  {x.id} <span>Nov 29</span>
                </p>
                <p className="mt-0.5 line-clamp-2 text-[13px] font-medium leading-snug text-ink">{x.title}</p>
                <p className="mt-1 truncate text-[11px] text-ink-3">
                  {x.author} · {x.inst}
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  <Tag className={x.stage === "done" ? "bg-ok-wash text-ok" : "bg-sunken text-ink-2"}>{STAGE_LABEL[x.stage]}</Tag>
                  <Tag className="bg-sunken text-ink-3">{x.reviews} reviews</Tag>
                  {x.flag && <Tag className="bg-warn-wash text-warn">{x.flag}</Tag>}
                </div>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <PaperDetail p={p} />
    </div>
  );
}

function PaperDetail({ p }: { p: (typeof PAPERS)[number] }) {
  const stepIndex = p.stage === "screening" ? 0 : p.stage === "review" ? 1 : 2;
  const [view, setView] = useState<"step" | "log">("step");
  return (
    <div className="flex min-w-0 flex-col gap-4 rounded-xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center gap-1.5">
        <Tag className="bg-brand-wash font-mono text-brand-ink">{p.id}</Tag>
        <Tag className="bg-sunken text-ink-2">{p.track}</Tag>
        <Tag className="bg-sunken text-ink-2">Version 1</Tag>
      </div>
      <div>
        <h4 className="text-lg font-semibold leading-snug tracking-tight text-ink">{p.title}</h4>
        <p className="mt-1 text-xs text-ink-3">
          {p.author} · {p.inst} · submitted 29 Nov 2026, 11:54
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-y border-line py-2.5">
        <StatusChip ok={stepIndex > 0} label="Screening" value={stepIndex > 0 ? "Passed" : "Waiting"} />
        <StatusChip ok={p.reviews === "2/2"} label="Review" value={p.reviews} />
        <StatusChip ok={p.stage === "done"} label="Decision" value={p.stage === "done" ? "Accepted" : "Pending"} />
        <StatusChip ok={p.stage === "done"} label="Letter" value={p.stage === "done" ? "Downloaded" : "Not sent"} />
        <div className="ml-auto flex gap-1.5">
          <Button size="xs" variant="outline">
            <Link2 /> Copy tracker link
          </Button>
          <Button size="xs" variant="outline">
            <FileDown /> Abstract PDF
          </Button>
          <Menu>
            <MenuTrigger render={<Button size="xs" variant="outline" />}>
              <MoreHorizontal /> More
            </MenuTrigger>
            <MenuPopup align="end">
              <MenuItem>
                <Ticket /> Travel grant or waiver
              </MenuItem>
              <MenuItem onClick={() => setView("log")}>
                <Mail /> Email log
              </MenuItem>
              <MenuItem>
                <Award /> Certificate
              </MenuItem>
              <MenuSeparator />
              <MenuItem>
                <RotateCcw /> Reopen decision
              </MenuItem>
            </MenuPopup>
          </Menu>
        </div>
      </div>
      <p className="-mt-2 text-[11px] text-ink-3">The live page shows seven unlabelled icons here; they become two labelled buttons and a More menu.</p>

      <Seg
        value={view}
        onChange={setView}
        options={[
          { value: "step", label: "Workflow" },
          { value: "log", label: "Email log" },
        ]}
      />
      {view === "log" ? (
        <EmailLog />
      ) : (
        <>
          <Steps steps={[{ label: "Screening", description: stepIndex > 0 ? "Passed" : "Waiting" }, { label: "Peer review", description: `${p.reviews} reviews` }, { label: "Decision" }]} current={stepIndex} />
          {stepIndex === 0 && <ScreeningPanel flag={p.flag} />}
          {stepIndex === 1 && <ReviewPanel />}
          {stepIndex === 2 && <DecisionPanel done={p.stage === "done"} />}
        </>
      )}
    </div>
  );
}

function StatusChip({ ok, label, value }: { ok: boolean; label: string; value: string }) {
  return (
    <span className={cn("inline-flex h-6 items-center gap-1.5 rounded-full px-2 text-[11px]", ok ? "bg-ok-wash text-ok" : "bg-warn-wash text-warn")}>
      <span className={cn("size-1.5 rounded-full", ok ? "bg-ok" : "bg-warn")} />
      {label} <b className="font-semibold">{value}</b>
    </span>
  );
}

function ScreeningPanel({ flag }: { flag?: string }) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-line p-4">
      <p className="text-[13px] font-semibold text-ink">Administrative screening</p>
      <ul className="grid gap-1.5 text-xs sm:grid-cols-2">
        {[
          ["In scope for the track", true],
          ["Template and length", true],
          ["Similarity 9%, below 20%", true],
          ["Authors confirmed by ORCID", true],
          [flag ? `Possible duplicate: ${flag}` : "No duplicates", !flag],
          ["References resolve (44 of 44)", true],
        ].map(([t, ok]) => (
          <li key={String(t)} className={cn("flex items-center gap-2 rounded-lg px-2 py-1.5", ok ? "bg-sunken/60 text-ink-2" : "bg-warn-wash text-warn")}>
            {ok ? <Check className="size-3.5 text-ok" /> : <CircleDashed className="size-3.5" />}
            {t}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <HoldToConfirm onConfirm={hold} labels={{ idle: "Hold to pass screening", success: "Passed · author emailed" }} />
        <Button variant="outline">Ask for a revision</Button>
        <Button variant="destructive-outline">Fail screening</Button>
      </div>
      <p className="text-[11px] text-ink-3">Passing emails the author a screening clearance. Logged in the email log.</p>
    </div>
  );
}

function ReviewPanel() {
  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-xl border border-line p-4">
        <div className="flex items-center justify-between">
          <p className="text-[13px] font-semibold text-ink">Assigned reviewers</p>
          <span className="text-xs text-ink-3">Review deadline 15 Dec</span>
        </div>
        <ul className="mt-2 divide-y divide-line">
          <li className="flex items-center gap-3 py-2">
            <span className="grid size-8 place-items-center rounded-full bg-ok-wash text-xs font-semibold text-ok">R1</span>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-medium text-ink">Reviewer 1 · Applied ML</p>
              <p className="text-xs text-ink-3">Submitted 2 Dec · overall 3.8 · Minor revision</p>
            </div>
            <Button size="xs" variant="outline">
              View review
            </Button>
          </li>
          <li className="flex items-center gap-3 py-2">
            <span className="grid size-8 place-items-center rounded-full bg-warn-wash text-xs font-semibold text-warn">R2</span>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-medium text-ink">Reviewer 2 · Remote sensing</p>
              <p className="text-xs text-ink-3">Accepted 28 Nov · has not downloaded the manuscript</p>
            </div>
            <Button size="xs" variant="ghost">
              Nudge
            </Button>
          </li>
        </ul>
        <div className="mt-2 flex gap-2">
          <Input placeholder="Assign by name or email" />
          <Button variant="outline">
            <UserPlus /> Invite
          </Button>
        </div>
        <p className="mt-2 flex items-center gap-1.5 text-[11px] text-ink-3">
          <SourceTile id="openalex" size="sm" /> Suggestions match topics and skip anyone who co-authored with these authors.
        </p>
      </div>
      <div className="rounded-xl border border-brand/30 bg-brand-wash/30 p-4">
        <p className="flex items-center gap-2 text-[13px] font-semibold text-ink">
          <Bot className="size-4 text-brand-ink" /> AI committee lane
          <Tag className="bg-surface text-ink-3">advisory only</Tag>
        </p>
        <p className="mt-1 text-xs text-ink-2">Recommended verdict: Minor revision. The evaluation section lacks a baseline on public data; the threat model is clear.</p>
        <div className="mt-2 flex gap-2">
          <Button size="xs" variant="outline">
            View AI report
          </Button>
          <Button size="xs" variant="ghost">
            Use as decision draft
          </Button>
        </div>
      </div>
    </div>
  );
}

function DecisionPanel({ done }: { done: boolean }) {
  const [verdict, setVerdict] = useState<"accept" | "revise" | "decline">("accept");
  const [adopt, setAdopt] = useState(true);
  const V = [
    { id: "accept" as const, label: "Accept", sub: "Acceptance letter and camera-ready steps", icon: Check, tone: "ok" },
    { id: "revise" as const, label: "Request revision", sub: "Author revises and resubmits", icon: RotateCcw, tone: "warn" },
    { id: "decline" as const, label: "Decline", sub: "Editorial decline notice", icon: XCircle, tone: "bad" },
  ];
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-line p-4">
      <p className="text-[13px] font-semibold text-ink">Chair decision</p>
      <div role="radiogroup" className="grid gap-2 sm:grid-cols-3">
        {V.map((v) => (
          <button
            key={v.id}
            type="button"
            role="radio"
            aria-checked={verdict === v.id}
            onClick={() => setVerdict(v.id)}
            className={cn(
              "flex items-start gap-2.5 rounded-xl border p-3 text-left",
              verdict === v.id ? (v.tone === "ok" ? "border-ok bg-ok-wash/50" : v.tone === "warn" ? "border-warn bg-warn-wash/50" : "border-bad bg-bad-wash/50") : "border-line hover:bg-sunken/60",
            )}
          >
            <v.icon className={cn("mt-0.5 size-4 shrink-0", v.tone === "ok" ? "text-ok" : v.tone === "warn" ? "text-warn" : "text-bad")} />
            <span>
              <span className="block text-[13px] font-medium text-ink">{v.label}</span>
              <span className="block text-[11px] text-ink-3">{v.sub}</span>
            </span>
          </button>
        ))}
      </div>
      <label className="flex items-center justify-between gap-2 text-xs text-ink-2">
        Start from the reviewers' comments to the author
        <Switch checked={adopt} onCheckedChange={setAdopt} />
      </label>
      <Textarea rows={3} defaultValue={adopt ? "Thank you for a clear threat model. Before the camera-ready version, please add a baseline on a public dataset (Reviewer 1)." : ""} placeholder="Feedback to the author" />
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-paper p-3">
        <div className="text-xs">
          <p className="font-medium text-ink">{done ? "Acceptance sent 4 Dec, 14:40" : "Send " + (verdict === "accept" ? "acceptance" : verdict === "revise" ? "revision request" : "decline notice")}</p>
          <p className="text-ink-3">Records the decision and emails the author right away.</p>
        </div>
        {done ? (
          <Button variant="outline">
            <RefreshCw /> Resend
          </Button>
        ) : (
          <HoldToConfirm onConfirm={hold} icon={<Send className="size-4" />} labels={{ idle: "Hold to send", success: "Sent" }} />
        )}
      </div>
    </div>
  );
}

function EmailLog() {
  const items = [
    { t: "Submission confirmation", s: "Tracker link and credentials", at: "29 Nov, 11:54", state: "Delivered", ok: true },
    { t: "Screening clearance", s: "Editorial checks passed", at: "30 Nov, 10:02", state: "Delivered", ok: true },
    { t: "Chair decision: accepted", s: "With the author-facing feedback", at: "4 Dec, 14:40", state: "Opened", ok: true },
    { t: "Travel grant and waiver", s: "Code WAIVE100 · 100% waiver", at: "4 Dec, 14:41", state: "Code not used yet", ok: false },
    { t: "Acceptance letter", s: "Two-page dossier, PDF", at: "5 Dec, 09:15", state: "Downloaded by author", ok: true },
  ];
  return (
    <ol className="relative flex flex-col gap-3 border-l border-line pl-5">
      {items.map((i) => (
        <li key={i.t} className="relative">
          <span className={cn("absolute -left-[26px] top-1 grid size-3 place-items-center rounded-full ring-4 ring-surface", i.ok ? "bg-ok" : "bg-warn")} />
          <div className="flex flex-wrap items-start gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-medium text-ink">{i.t}</p>
              <p className="text-xs text-ink-3">
                {i.s} · {i.at}
              </p>
            </div>
            <Tag className={i.ok ? "bg-ok-wash text-ok" : "bg-warn-wash text-warn"}>{i.state}</Tag>
            <Button size="xs" variant="ghost">
              <MailCheck /> Resend
            </Button>
          </div>
        </li>
      ))}
      <p className="text-[11px] text-ink-3">The recipient's address is shown once, on hover, not printed in the log.</p>
    </ol>
  );
}

/* ── People and programme ─────────────────────────────────── */

function PeopleTab() {
  const [who, setWho] = useState<"speakers" | "committee">("speakers");
  const speakers = [
    { n: "Dr. A. Menon", r: "Professor and Head, Computer Applications", t: "Machine learning for early disease prediction", s: "Confirmed", orcid: true },
    { n: "Dr. K. Rao", r: "Professor, Cloud computing", t: "AI tools in educational practice", s: "Confirmed", orcid: true },
    { n: "Assoc. Prof. L. Tan", r: "Faculty of Artificial Intelligence", t: "AI governance in digital transformation", s: "Confirmed", orcid: true },
    { n: "Dr. M. Osei", r: "Computer and Mathematical Sciences", t: "Post-quantum cryptography", s: "Invited, awaiting reply", orcid: false },
  ];
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Seg
          value={who}
          onChange={setWho}
          options={[
            { value: "speakers", label: "Keynote speakers 5" },
            { value: "committee", label: "Committee 10" },
          ]}
        />
        <p className="text-xs text-ink-3">Drag to set the order on the conference site; changes publish live.</p>
        <Button size="sm" className="ml-auto">
          <Plus /> Add {who === "speakers" ? "speaker" : "member"}
        </Button>
      </div>
      <ul className="grid gap-2 lg:grid-cols-2">
        {speakers.map((p, i) => (
          <li key={p.n} className="flex gap-3 rounded-xl border border-line bg-surface p-3">
            <span className="flex flex-col items-center gap-1 text-ink-3">
              <GripVertical className="size-4 cursor-grab" />
              <span className="num text-[10px]">#{i + 1}</span>
            </span>
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-sunken text-xs font-semibold text-ink-2">{p.n.split(" ").slice(-1)[0][0]}</span>
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                <span className="truncate">{p.n}</span>
                {p.orcid && <SourceTile id="orcid" size="sm" className="size-4 text-[7px]" />}
              </p>
              <p className="truncate text-xs text-ink-3">{p.r}</p>
              <p className="mt-1 truncate text-xs text-ink-2">Topic: {p.t}</p>
            </div>
            <div className="flex flex-col items-end justify-between">
              <Tag className={p.s === "Confirmed" ? "bg-ok-wash text-ok" : "bg-warn-wash text-warn"}>{p.s}</Tag>
              <Menu>
                <MenuTrigger render={<Button size="icon-xs" variant="ghost" aria-label="Speaker options" />}>
                  <MoreHorizontal />
                </MenuTrigger>
                <MenuPopup align="end">
                  <MenuItem>Edit profile</MenuItem>
                  <MenuItem>Preview on site</MenuItem>
                  <MenuSeparator />
                  <MenuItem variant="destructive">Remove</MenuItem>
                </MenuPopup>
              </Menu>
            </div>
          </li>
        ))}
      </ul>
      <ProgrammeWidget />
    </div>
  );
}

/* ── Requests: applications, awards, enquiries ───────────── */

function RequestsTab() {
  const [kind, setKind] = useState<"apps" | "awards" | "enquiries">("apps");
  const [openRow, setOpenRow] = useState<number | null>(0);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Seg
          value={kind}
          onChange={setKind}
          options={[
            { value: "apps", label: "Role applications 2" },
            { value: "awards", label: "Award nominations 3" },
            { value: "enquiries", label: "Enquiries 64" },
          ]}
        />
        <p className="text-xs text-ink-3">Everything a person sent in that waits on an organizer decision.</p>
      </div>
      {kind === "apps" && (
        <ul className="overflow-hidden rounded-xl border border-line bg-surface">
          {[
            { n: "S. Gupta", role: "Committee member", from: "Industry research lab · United States", at: "12 May" },
            { n: "A. Hussain", role: "Speaker", from: "Digital agency · India", at: "4 Dec" },
          ].map((a, i) => (
            <li key={a.n} className="border-b border-line last:border-0">
              <div className="flex flex-wrap items-center gap-3 p-3">
                <button type="button" onClick={() => setOpenRow(openRow === i ? null : i)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                  <span className="grid size-8 place-items-center rounded-full bg-sunken text-xs font-semibold text-ink-2">{a.n[0]}</span>
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
                      {a.n} <Tag className="bg-sunken text-ink-2">{a.role}</Tag>
                      <Tag className="bg-info-wash text-info">Awaiting review</Tag>
                    </span>
                    <span className="block truncate text-xs text-ink-3">{a.from}</span>
                  </span>
                </button>
                <span className="text-xs text-ink-3">{a.at}</span>
                <HoldToConfirm onConfirm={hold} labels={{ idle: "Hold to approve", success: "Approved" }} />
                <Button size="sm" variant="destructive-outline">
                  Decline
                </Button>
              </div>
              {openRow === i && (
                <dl className="grid gap-3 border-t border-line bg-paper p-3 text-xs sm:grid-cols-3">
                  {[
                    ["Expertise", "Recommender systems, causal inference"],
                    ["Proposed contribution", "Review 6–8 papers; chair one session"],
                    ["Conflict declaration", "None declared"],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-ink-3">{k}</dt>
                      <dd className="text-ink">{v}</dd>
                    </div>
                  ))}
                  <p className="text-[11px] text-ink-3 sm:col-span-3">Approval confirms an invited role and emails the person. It does not publish a profile.</p>
                </dl>
              )}
            </li>
          ))}
        </ul>
      )}
      {kind === "awards" && (
        <ul className="grid gap-2 lg:grid-cols-3">
          {[
            ["Best paper", "SV-ICDS-0412", "Shortlisted"],
            ["Young researcher", "Not linked to a paper", "Awaiting"],
            ["Best poster", "SV-ICDS-0377", "Awaiting"],
          ].map(([c, ref, s]) => (
            <li key={c} className="rounded-xl border border-line bg-surface p-3">
              <p className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                <Award className="size-4 text-brand-ink" /> {c}
              </p>
              <p className="mt-1 font-mono text-[11px] text-ink-3">{ref}</p>
              <p className="mt-1 text-xs text-ink-2">Nominated by the track chair. Justification: strongest reviewer scores in the track.</p>
              <div className="mt-2 flex items-center gap-2">
                <Tag className={s === "Shortlisted" ? "bg-brand-wash text-brand-ink" : "bg-sunken text-ink-2"}>{s}</Tag>
                <Button size="xs" variant="outline" className="ml-auto">
                  Shortlist
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {kind === "enquiries" && (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["Brochure downloads", "31"],
            ["Registration intent", "18"],
            ["Express interest", "11"],
            ["Media kit", "4"],
          ].map(([k, v]) => (
            <div key={k} className="rounded-xl border border-line bg-surface p-3">
              <p className="text-xs text-ink-3">{k}</p>
              <p className="num text-2xl font-semibold text-ink">{v}</p>
              <Button size="xs" variant="ghost" className="-ml-2 mt-1">
                Message them
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ── Registrations and payments (operations) ─────────────── */

const REGS = [
  { n: "P. Iyer", id: "REG-ICDS-261204-7ACE", cat: "Faculty (INR)", via: "Omniware · UPI", amt: "₹4,999", state: "paid" as const },
  { n: "V. Krishnan", id: "REG-ICDS-261203-19BD", cat: "Student (INR)", via: "Bank wire · UTR 4021 7781", amt: "₹2,499", state: "wire" as const },
  { n: "J. Okafor", id: "REG-ICDS-261201-55F0", cat: "International (USD)", via: "Dodo · card", amt: "$120", state: "paid" as const },
  { n: "M. Joseph", id: "REG-ICDS-261130-0C11", cat: "Listener", via: "Checkout not finished", amt: "₹999", state: "pending" as const },
];

function RegistrationsTab() {
  const [f, setF] = useState<"all" | "wire" | "paid" | "pending">("all");
  const [att, setAtt] = useState<Record<string, Set<string>>>({ "REG-ICDS-261204-7ACE": new Set(["Checked in", "Attended", "Presented"]) });
  const rows = REGS.filter((r) => f === "all" || r.state === f);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Seg
          value={f}
          onChange={setF}
          options={[
            { value: "all", label: "All 87" },
            { value: "wire", label: "Wires to approve 1" },
            { value: "paid", label: "Paid 80" },
            { value: "pending", label: "Awaiting payment 7" },
          ]}
        />
        <div className="relative ml-auto w-72">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 z-10 size-4 -translate-y-1/2 text-ink-3" />
          <Input placeholder="Name, email, registration or UTR" className="pl-8" />
        </div>
      </div>
      <ul className="flex flex-col gap-2">
        {rows.map((r) => {
          const a = att[r.id] ?? new Set<string>();
          return (
            <li key={r.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface p-3">
              <span className={cn("grid size-9 place-items-center rounded-full", r.state === "paid" ? "bg-ok-wash text-ok" : r.state === "wire" ? "bg-warn-wash text-warn" : "bg-sunken text-ink-3")}>
                {r.state === "paid" ? <Check className="size-4" /> : r.state === "wire" ? <HandCoins className="size-4" /> : <CircleDashed className="size-4" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-1.5 text-[13px] font-semibold text-ink">
                  {r.n} <span className="font-mono text-[10px] font-normal text-ink-3">{r.id}</span>
                  <Tag className="bg-sunken text-ink-2">{r.cat}</Tag>
                </p>
                <p className="text-xs text-ink-3">
                  {r.via} · <span className="num">{r.amt}</span>
                </p>
              </div>
              <div className="flex rounded-lg border border-line p-0.5" role="group" aria-label="Attendance">
                {["Checked in", "Attended", "Presented"].map((k) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={a.has(k)}
                    disabled={r.state !== "paid"}
                    onClick={() =>
                      setAtt((o) => {
                        const n = new Set(o[r.id] ?? []);
                        if (n.has(k)) n.delete(k);
                        else n.add(k);
                        return { ...o, [r.id]: n };
                      })
                    }
                    className={cn("h-7 rounded-md px-2.5 text-xs disabled:opacity-40", a.has(k) ? "bg-ink text-primary-foreground" : "text-ink-2 hover:bg-sunken")}
                  >
                    {k}
                  </button>
                ))}
              </div>
              {r.state === "wire" ? (
                <HoldToConfirm onConfirm={hold} labels={{ idle: "Hold to approve wire", success: "Approved" }} />
              ) : r.state === "paid" ? (
                <Button size="sm" disabled={!a.has("Attended")}>
                  <Award /> Issue certificate
                </Button>
              ) : (
                <Button size="sm" variant="outline">
                  <Mail /> Remind
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      <p className="text-[11px] text-ink-3">A wire is approved only after its UTR matches the bank statement. Approval confirms the registration and emails the delegate.</p>
    </div>
  );
}

/* ── Certificates ─────────────────────────────────────────── */

const ROSTER = [
  { n: "P. Iyer", roles: "Delegate · Presenter", certs: 1, state: "Issued", reg: "Confirmed · Paid · Presented" },
  { n: "D. Ramesh", roles: "Presenter · Co-author · Award", certs: 3, state: "Issued", reg: "Confirmed · Waived · Presented" },
  { n: "Y. Reddy", roles: "Listener", certs: 0, state: "Blocked", reg: "Cancelled · Attendance not confirmed" },
  { n: "S. Pillai", roles: "Moderator", certs: 1, state: "Issued", reg: "Invited role · Completed · Eligible" },
];

function CertificatesTab() {
  const [f, setF] = useState<"all" | "issued" | "publish" | "evidence">("all");
  const [sel, setSel] = useState(0);
  const p = ROSTER[sel];
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 lg:grid-cols-[auto_1fr]">
        <div className="flex items-center gap-4 rounded-xl border border-line bg-surface p-4">
          <Ring value={85} tone="brand" size={64}>
            <span className="num text-xs font-semibold text-ink">11/13</span>
          </Ring>
          <div className="text-xs text-ink-3">
            <p className="text-[13px] font-semibold text-ink">11 of 13 people</p>
            have a certificate · 23 issued
            <p className="mt-1 flex items-center gap-1 text-ok">
              <ShieldCheck className="size-3.5" /> Storage ready
            </p>
          </div>
        </div>
        <div className="rounded-xl border border-line bg-surface p-4">
          <Steps
            steps={[
              { label: "Confirm payment and attendance", description: "In Registrations" },
              { label: "Mark role completed", description: "In the roster" },
              { label: "Preview and publish", description: "One person at a time" },
              { label: "After issuing", description: "Download, resend, reissue, revoke" },
            ]}
            current={1}
          />
          <p className="mt-2 rounded-lg bg-warn-wash/60 px-2.5 py-1.5 text-xs text-warn">Next: 2 people need evidence. Confirm their attendance, or mark the role completed and eligible.</p>
        </div>
      </div>
      <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
        <div className="flex flex-col gap-2">
          <Seg
            value={f}
            onChange={setF}
            options={[
              { value: "all", label: "All 13" },
              { value: "issued", label: "Issued 11" },
              { value: "publish", label: "To publish 0" },
              { value: "evidence", label: "Needs evidence 2" },
            ]}
          />
          <ul className="flex flex-col gap-1.5">
            {ROSTER.map((r, i) => (
              <li key={r.n}>
                <button type="button" onClick={() => setSel(i)} className={cn("flex w-full items-center gap-3 rounded-xl border p-3 text-left", sel === i ? "border-brand/50 bg-brand-wash/40" : "border-line bg-surface hover:bg-sunken/60")}>
                  <span className="grid size-9 place-items-center rounded-full bg-sunken text-xs font-semibold text-ink-2">{r.n.split(" ").slice(-1)[0][0]}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-semibold text-ink">{r.n}</span>
                    <span className="block truncate text-xs text-ink-3">
                      {r.roles} · {r.certs} certificate{r.certs === 1 ? "" : "s"}
                    </span>
                    <span className="block truncate text-[11px] text-ink-3">{r.reg}</span>
                  </span>
                  <Tag className={r.state === "Issued" ? "bg-ok-wash text-ok" : "bg-warn-wash text-warn"}>{r.state}</Tag>
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4">
          <div className="flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-full bg-brand-wash text-sm font-semibold text-brand-ink">{p.n.split(" ").slice(-1)[0][0]}</span>
            <div>
              <p className="text-[14px] font-semibold text-ink">{p.n}</p>
              <p className="text-xs text-ink-3">{p.roles}</p>
            </div>
          </div>
          <div className="rounded-lg bg-sunken/60 p-2.5 text-xs">
            <p className="font-mono text-[10px] text-ink-3">REG-ICDS-261204-7ACE</p>
            <p className="mt-1 text-ink-2">{p.reg}</p>
          </div>
          <p className="text-xs font-medium text-ink-3">Roles and certificates</p>
          {p.certs > 0 ? (
            <div className="flex items-center gap-2 rounded-lg border border-line p-2.5">
              <Award className="size-4 text-brand-ink" />
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-medium text-ink">Certificate of Presentation</p>
                <p className="font-mono text-[10px] text-ink-3">SV-ICDS-2027-PRES-7ACE</p>
              </div>
              <Tag className="bg-ok-wash text-ok">issued</Tag>
              <Menu>
                <MenuTrigger render={<Button size="icon-xs" variant="ghost" aria-label="Certificate actions" />}>
                  <MoreHorizontal />
                </MenuTrigger>
                <MenuPopup align="end">
                  <MenuItem>
                    <ExternalLink /> Open verify page
                  </MenuItem>
                  <MenuItem>
                    <Download /> Download PDF
                  </MenuItem>
                  <MenuItem>
                    <Copy /> Copy verify link
                  </MenuItem>
                  <MenuSeparator />
                  <MenuItem>
                    <Mail /> Resend email
                  </MenuItem>
                  <MenuItem>
                    <RotateCcw /> Reissue with corrected PDF
                  </MenuItem>
                  <MenuSeparator />
                  <MenuItem variant="destructive">
                    <ShieldX /> Revoke
                  </MenuItem>
                </MenuPopup>
              </Menu>
            </div>
          ) : (
            <p className="rounded-lg border border-dashed border-line-strong p-3 text-xs text-ink-3">Blocked: registration cancelled and attendance not confirmed. Nothing to issue.</p>
          )}
          <Button variant="outline" size="sm">
            <Plus /> Add certificate
          </Button>
          <Meter value={p.certs ? 100 : 0} tone={p.certs ? "ok" : "warn"} />
        </div>
      </div>
    </div>
  );
}
