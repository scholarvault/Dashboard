/**
 * The Connectors page for every workspace, after the Dodo Payments Apps
 * page the user shared: Explore, Connected and Created, with real marks.
 *
 * There is more than one way to connect, and each card says which:
 *  - One click (OAuth) and API key: both open the connect sheet in
 *    connect-sheet.tsx (smart paste, then a live check trace).
 *  - No sign-in: public sources, on by default, matched by ORCID iD.
 *  - Profile link, Calendar link, Export: for services with no API.
 *  - Created: your own connector (a custom API, a webhook, an MCP server),
 *    and Suggest for anything missing.
 */
import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowUpRight,
  BadgeCheck,
  Blocks,
  CalendarPlus,
  CheckCircle2,
  Download,
  Globe,
  KeyRound,
  Lightbulb,
  Link2,
  Loader2,
  MousePointerClick,
  Plus,
  RefreshCw,
  Search,
  ServerCog,
  ShieldCheck,
  Sparkles,
  TriangleAlert,
  Webhook,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogDescription, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { CONNECTORS, realStatus, STATUS, type Auth, type Connector } from "./connectors";
import { Seg, Tag } from "./kit";
import { SOURCES, SourceTile, type SourceId } from "./sources";
import { ConnectDialog } from "./connect-sheet";
import { useConnectorOverrides, useLiveConnections } from "./connector-state";
import type { Role } from "./catalog";

const METHOD: Record<Auth, { label: string; icon: typeof Zap; tone: string }> = {
  "Sign in": { label: "One click", icon: MousePointerClick, tone: "bg-info-wash text-info" },
  "API key": { label: "API key", icon: KeyRound, tone: "bg-sunken text-ink-2" },
  "Institution key": { label: "Institution key", icon: KeyRound, tone: "bg-sunken text-ink-2" },
  "Free, no sign-in": { label: "No sign-in", icon: Zap, tone: "bg-ok-wash text-ok" },
  "Profile link": { label: "Profile link", icon: Link2, tone: "bg-sunken text-ink-2" },
  "Export file": { label: "Export", icon: Download, tone: "bg-sunken text-ink-2" },
  "Calendar link": { label: "Calendar link", icon: CalendarPlus, tone: "bg-sunken text-ink-2" },
  "Built in": { label: "Built in", icon: Sparkles, tone: "bg-brand-wash text-brand-ink" },
};

const CAT_TONE = ["bg-info-wash text-info", "bg-ok-wash text-ok", "bg-brand-wash text-brand-ink", "bg-bad-wash text-bad", "bg-warn-wash text-warn", "bg-[#efe8f8] text-[#6b46a8]"];

const isOn = (c: Connector) => ["connected", "open", "worker", "syncing", "failed", "rekey", "unverified"].includes(c.status);

type Field = { label: string; ph?: string; hint?: string; area?: boolean; optional?: boolean };

export function ConnectorsDirectory({ role }: { role: Role }) {
  const overrides = useConnectorOverrides();
  const live = useLiveConnections();
  // The database decides. A row means connected; a passed probe means green.
  // No row is grey, so nothing can look connected because it was typed in.
  const list = useMemo(
    () =>
      CONNECTORS[role].map((c) => ({ ...c, status: realStatus(c, live[c.id], overrides[c.id]?.status) })),
    [role, overrides, live],
  );
  const [tab, setTab] = useState<string>("explore");
  const connected = list.filter(isOn);
  return (
    <div className="flex flex-col gap-4">
      <Tabs value={tab} onValueChange={(v) => setTab(String(v))}>
        <TabsList variant="underline">
          <TabsTab value="explore">Explore</TabsTab>
          <TabsTab value="connected">
            Connected <span className="num ml-1 rounded-full bg-sunken px-1.5 text-[10px]">{connected.length}</span>
          </TabsTab>
          <TabsTab value="created">Created</TabsTab>
        </TabsList>
        <TabsPanel value="explore" className="pt-5">
          <Explore role={role} list={list} />
        </TabsPanel>
        <TabsPanel value="connected" className="pt-5">
          <Connected role={role} list={connected} />
        </TabsPanel>
        <TabsPanel value="created" className="pt-5">
          <Created role={role} />
        </TabsPanel>
      </Tabs>
    </div>
  );
}

/* ---------------------------------- Explore ---------------------------------- */

function Explore({ role, list }: { role: Role; list: Connector[] }) {
  const cats = useMemo(() => Array.from(new Set(list.map((c) => c.category))), [list]);
  const [cat, setCat] = useState("All");
  const [way, setWay] = useState<"all" | "oauth" | "key" | "free">("all");
  const [q, setQ] = useState("");
  const visible = list.filter(
    (c) =>
      (cat === "All" || c.category === cat) &&
      (way === "all" || (way === "oauth" ? [c.auth, ...(c.also ?? [])].includes("Sign in") : way === "key" ? /key/i.test(c.auth) || c.also?.includes("API key") : c.auth === "Free, no sign-in")) &&
      (SOURCES[c.id].name + c.gives).toLowerCase().includes(q.toLowerCase()),
  );
  const needs = list.filter((c) => c.status === "failed" || c.status === "rekey");
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 z-10 size-4 -translate-y-1/2 text-ink-3" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search connectors" className="pl-8" />
        </div>
        <span className="ml-auto text-xs text-ink-3">
          <span className="num">{visible.length}</span> connectors
        </span>
        <Seg
          value={way}
          onChange={setWay}
          options={[
            { value: "all", label: "Any way" },
            { value: "oauth", label: "One click" },
            { value: "key", label: "API key" },
            { value: "free", label: "No sign-in" },
          ]}
        />
      </div>
      {/* 17 Dec 2026: one row that scrolls sideways on phones (13 chips wrapped onto four lines); wraps on a computer. */}
      <div className="-mx-1 flex min-w-0 max-w-full gap-1.5 overflow-x-auto overscroll-x-contain px-1 pb-1 [scrollbar-width:none] pointer-coarse:gap-2 sm:flex-wrap sm:overflow-visible">
        {["All", ...cats].map((c) => (
          <button key={c} type="button" onClick={() => setCat(c)} aria-pressed={cat === c} className={cn("tap relative h-8 shrink-0 whitespace-nowrap rounded-lg border px-3 text-[13px] font-medium pointer-coarse:h-9", cat === c ? "border-ink bg-ink text-primary-foreground" : "border-line bg-surface text-ink-2 hover:bg-sunken")}>
            {c}
          </button>
        ))}
      </div>
      {needs.length > 0 && (
        <div className="flex items-center gap-2 rounded-xl border border-warn/30 bg-warn-wash/60 px-3 py-2 text-[13px] text-warn">
          <TriangleAlert className="size-4 shrink-0" />
          <span className="flex-1">{needs.map((c) => SOURCES[c.id].name).join(" and ")} need attention. The widgets they feed show Error until fixed.</span>
        </div>
      )}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {visible.map((c, i) => (
          <motion.div key={c.id + c.category} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 12) * 0.025 }}>
            <ConnectDialog c={c} role={role} trigger={<ExploreCard c={c} catTone={CAT_TONE[cats.indexOf(c.category) % CAT_TONE.length]} />} />
          </motion.div>
        ))}
      </div>
    </div>
  );
}

function ExploreCard({ c, catTone }: { c: Connector; catTone: string }) {
  const s = SOURCES[c.id];
  const ways = [c.auth, ...(c.also ?? [])];
  return (
    <div className={cn("group flex h-full w-full flex-col gap-3 rounded-xl border bg-surface p-4 text-left shadow-card transition hover:-translate-y-0.5 hover:border-line-strong hover:shadow-float", c.status === "failed" || c.status === "rekey" ? "border-warn/40" : "border-line")}>
      <div className="flex items-start gap-3">
        <SourceTile id={c.id} size="xl" />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1 text-[14px] font-semibold text-ink">
            <span className="truncate">{s.name}</span>
            <BadgeCheck className="size-4 shrink-0 fill-brand text-surface" aria-label="Built by ScholarVault" />
          </p>
          <span className="mt-1 flex flex-wrap gap-1">
            <Tag className={catTone}>{c.category}</Tag>
            {c.isNew && <Tag className="bg-ink text-primary-foreground">New</Tag>}
          </span>
        </div>
        {isOn(c) || c.status === "soon" ? (
          <Tag className={STATUS[c.status].tone}>
            {c.status === "syncing" && <RefreshCw className="size-3 animate-spin" />}
            {STATUS[c.status].label}
          </Tag>
        ) : null}
      </div>
      <p className="line-clamp-2 flex-1 text-[13px] leading-relaxed text-ink-2">{c.gives}</p>
      <div className="flex items-center gap-1.5">
        {ways.map((w) => {
          const m = METHOD[w];
          return (
            <span key={w} className={cn("inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[11px] font-medium", m.tone)}>
              <m.icon className="size-3" /> {m.label}
            </span>
          );
        })}
        <ArrowUpRight className="ml-auto size-4 text-ink-3 opacity-0 transition group-hover:opacity-100" />
      </div>
    </div>
  );
}

/* --------------------------------- Connected --------------------------------- */

/** The real last check: when it ran, in India time, and what the probe said. */
function lastCheck(c: { last_checked_at: string | null; last_check_note: string | null } | undefined): string {
  if (!c?.last_checked_at) return "Not checked yet";
  const at = new Date(c.last_checked_at);
  if (Number.isNaN(at.getTime())) return "Not checked yet";
  const now = new Date();
  const day = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const time = at.toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit" });
  const when =
    day(at) === day(now)
      ? `Today, ${time}`
      : at.toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" }) + `, ${time}`;
  return c.last_check_note ? `${when} · ${c.last_check_note}` : when;
}

function Connected({ role, list }: { role: Role; list: Connector[] }) {
  const live = useLiveConnections();
  if (!list.length)
    return (
      <div className="rounded-xl border border-dashed border-line-strong bg-paper p-8 text-center text-[13px] text-ink-2">Nothing connected yet. Start in Explore.</div>
    );
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-card">
      <table className="w-full text-[13px]">
        <thead>
          <tr className="border-b border-line bg-paper text-left text-[11px] font-medium text-ink-3">
            <th className="px-4 py-2.5">Connector</th>
            <th className="px-4 py-2.5">Status</th>
            <th className="hidden px-4 py-2.5 lg:table-cell">Last check</th>
            <th className="hidden px-4 py-2.5 md:table-cell">Feeds</th>
            <th className="px-4 py-2.5" />
          </tr>
        </thead>
        <tbody>
          {list.map((c) => (
            <tr key={c.id + c.category} className="border-b border-line last:border-0">
              <td className="px-4 py-3">
                <span className="flex items-center gap-3">
                  <SourceTile id={c.id} size="lg" />
                  <span>
                    <span className="block font-medium text-ink">{SOURCES[c.id].name}</span>
                    <span className="text-xs text-ink-3">{METHOD[c.auth].label}</span>
                  </span>
                </span>
              </td>
              <td className="px-4 py-3">
                <Tag className={STATUS[c.status].tone}>
                  {c.status === "syncing" && <RefreshCw className="size-3 animate-spin" />}
                  {STATUS[c.status].label}
                </Tag>
              </td>
              <td className="hidden px-4 py-3 text-xs text-ink-3 lg:table-cell">{lastCheck(live[c.id])}</td>
              <td className="hidden px-4 py-3 md:table-cell">
                <span className="flex flex-wrap gap-1">
                  {(c.feeds ?? ["Ask AI"]).slice(0, 2).map((f) => (
                    <Tag key={f} className="bg-brand-wash text-brand-ink">
                      {f}
                    </Tag>
                  ))}
                </span>
              </td>
              <td className="px-4 py-3 text-right">
                <ConnectDialog c={c} role={role} trigger={<span className="inline-flex h-7 items-center rounded-md border border-line-strong px-2.5 text-xs font-medium hover:bg-paper">{c.status === "rekey" ? "Re-enter key" : "Manage"}</span>} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ---------------------------------- Created ---------------------------------- */

function Created({ role }: { role: Role }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,420px)_1fr]">
        <div className="flex flex-col items-start gap-2 rounded-2xl border border-line bg-surface p-5 shadow-card">
          <span className="grid size-9 place-items-center rounded-lg border border-line bg-brand-wash text-brand-ink">
            <Blocks className="size-4" />
          </span>
          <p className="mt-1 text-sm font-semibold text-ink">No connectors of your own yet</p>
          <p className="text-[13px] leading-relaxed text-ink-2">
            {role === "organizer"
              ? "Connect a service we don't list: your university's system, a CRM, a sheet. It stays private to your organization."
              : "Connect a source we don't list, or your own tools for Ask AI. It stays private to you."}
          </p>
          <CreateDialog role={role} />
        </div>
        <SuggestCard />
      </div>
      <div className="rounded-2xl border border-line bg-paper p-4">
        <p className="text-sm font-semibold text-ink">How it works</p>
        <p className="text-xs text-ink-3">Three steps; nothing reaches other people.</p>
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          {[
            [ServerCog, "Add the details", "An address and a key, a webhook URL, or an MCP server."],
            [ShieldCheck, "Test it", "We call it once and show what came back. Keys are encrypted on the server."],
            [Sparkles, "Use it", role === "organizer" ? "Feed a widget, trigger on events, or let Ask AI read it." : "Ask AI can read it, and widgets can show it."],
          ].map(([Icon, t, b], i) => {
            const I = Icon as typeof ServerCog;
            return (
              <div key={t as string} className="rounded-xl border border-line bg-surface p-4">
                <div className="flex items-start justify-between">
                  <span className="grid size-8 place-items-center rounded-lg border border-line bg-paper text-ink-2">
                    <I className="size-4" />
                  </span>
                  <span className="font-mono text-[11px] text-ink-3">0{i + 1}</span>
                </div>
                <p className="mt-3 text-[13px] font-semibold text-ink">{t as string}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-ink-2">{b as string}</p>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function CreateDialog({ role }: { role: Role }) {
  const [kind, setKind] = useState<"api" | "webhook" | "mcp">(role === "organizer" ? "webhook" : "mcp");
  const KINDS = [
    { id: "api" as const, icon: Globe, label: "Custom API", sub: "Read from a URL with a key" },
    { id: "webhook" as const, icon: Webhook, label: "Webhook", sub: "We send events to your URL" },
    { id: "mcp" as const, icon: ServerCog, label: "MCP server", sub: "Tools for Ask AI" },
  ];
  return (
    <Dialog>
      <DialogTrigger render={<Button size="sm" className="mt-2" />}>
        <Plus /> Create connector
      </DialogTrigger>
      <DialogPopup className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Create a connector</DialogTitle>
          <DialogDescription>Private to {role === "organizer" ? "your organization" : "you"}. You can delete it any time.</DialogDescription>
        </DialogHeader>
        <DialogPanel className="flex flex-col gap-4">
          <div className="grid grid-cols-3 gap-2">
            {KINDS.map((k) => (
              <button key={k.id} type="button" onClick={() => setKind(k.id)} className={cn("flex flex-col items-start gap-1.5 rounded-xl border p-3 text-left transition", kind === k.id ? "border-ink bg-paper ring-1 ring-ink" : "border-line hover:bg-paper")}>
                <k.icon className="size-4 text-ink-2" />
                <span className="text-[13px] font-semibold text-ink">{k.label}</span>
                <span className="text-[11px] leading-snug text-ink-3">{k.sub}</span>
              </button>
            ))}
          </div>
          <AnimatePresence mode="wait">
            <motion.div key={kind} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex flex-col gap-3">
              <FieldInput f={{ label: "Name", ph: kind === "mcp" ? "Lab knowledge base" : kind === "webhook" ? "University ERP" : "Department publications" }} />
              {kind === "api" && (
                <>
                  <FieldInput f={{ label: "Base URL", ph: "https://api.example.edu/v1" }} />
                  <FieldInput f={{ label: "Header and key", ph: "Authorization: Bearer …" }} />
                </>
              )}
              {kind === "webhook" && (
                <>
                  <FieldInput f={{ label: "Endpoint URL", ph: "https://erp.example.edu/hooks/scholarvault" }} />
                  <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-medium text-ink-2">Send these events</span>
                    {["Submission received", "Decision sent", "Payment received", "Certificate issued"].map((e, i) => (
                      <label key={e} className="flex items-center justify-between rounded-lg border border-line px-3 py-2 text-[13px]">
                        {e} <Switch defaultChecked={i !== 1} />
                      </label>
                    ))}
                  </div>
                  <p className="text-[11px] text-ink-3">Each request is signed; the signing secret appears once after you save.</p>
                </>
              )}
              {kind === "mcp" && (
                <>
                  <FieldInput f={{ label: "Server URL", ph: "https://mcp.example.org/sse" }} />
                  <FieldInput f={{ label: "Token", optional: true }} />
                  <p className="text-[11px] leading-relaxed text-ink-3">Ask AI lists the server's tools and asks before using any that changes something.</p>
                </>
              )}
            </motion.div>
          </AnimatePresence>
        </DialogPanel>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Cancel</DialogClose>
          <TestButton label="Create and test" />
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function SuggestCard() {
  const [sent, setSent] = useState(false);
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-dashed border-line-strong bg-paper p-5">
      <div className="flex items-center gap-2">
        <Lightbulb className="size-4 text-brand" />
        <p className="text-sm font-semibold text-ink">Suggest a connector</p>
      </div>
      {sent ? (
        <p className="flex items-center gap-2 text-[13px] text-ok">
          <CheckCircle2 className="size-4" /> Thanks. We add the most asked-for first, and tell you when yours ships.
        </p>
      ) : (
        <>
          <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
            <Input size="sm" placeholder="Service, e.g. Shodhganga" />
            <Input size="sm" placeholder="What should it bring in?" />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-ink-3">Others asked for</span>
            {["Zenodo", "GitHub", "Figshare"].map((n) => (
              <span key={n} className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2 py-0.5 text-xs text-ink-2">
                <SourceTile id={n.toLowerCase() as SourceId} size="sm" className="border-0" /> {n}
              </span>
            ))}
            <Button size="xs" className="ml-auto" onClick={() => setSent(true)}>
              Suggest
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

function TestButton({ label }: { label: string }) {
  const [st, setSt] = useState<"idle" | "busy" | "ok">("idle");
  return (
    <Button
      onClick={() => {
        setSt("busy");
        setTimeout(() => setSt("ok"), 1100);
      }}
      className="min-w-[132px]"
    >
      {st === "busy" ? <Loader2 className="animate-spin" /> : st === "ok" ? <CheckCircle2 /> : null}
      {st === "busy" ? "Testing" : st === "ok" ? "Working" : label}
    </Button>
  );
}

function FieldInput({ f }: { f: Field }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs font-medium text-ink-2">
        {f.label} {f.optional && <span className="font-normal text-ink-3">optional</span>}
      </span>
      {f.area ? <Textarea rows={3} placeholder={f.ph} className="font-mono text-xs" /> : <Input placeholder={f.ph} />}
      {f.hint && <span className="text-[11px] text-ink-3">{f.hint}</span>}
    </label>
  );
}
