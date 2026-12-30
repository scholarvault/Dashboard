/** Platform-admin editorial desk. Discovery queues candidates; approval and publishing are separate. */
import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, ArrowUpRight, BookOpen, CalendarClock, Check, CircleAlert, FilePenLine, Globe2, ListChecks, Newspaper, Plus, RefreshCw, Rss, Search, ShieldCheck } from "lucide-react";
import { useMe, useTokenGetter } from "@/app/api";
import { Button } from "@/components/ui/button";
import { Sheet, SheetHeader, SheetPopup, SheetTitle } from "@/components/ui/sheet";
import { Input } from "@/components/hairline/input";
import { Textarea } from "@/components/hairline/textarea";
import {shortlist,reviewBatch,type Decision} from "./daily-review";
import { cn } from "@/lib/utils";

type StoryStatus = "draft" | "pending" | "approved" | "scheduled" | "published" | "archived";
type SourceStatus = "ok" | "error" | "skipped" | "never";
type Action = "approve" | "schedule" | "publish" | "archive" | "reopen";
type StoryFields = {
  title: string; category: string; region: string; topics: string[]; source: string; url: string;
  cover: string; intro: string; points: string[]; action: string;
  page?: string | null; date?: string | null; editorNotes?: string | null; originalTitle?: string | null;
};
export type EditorialStory = StoryFields & {
  id: string; status: StoryStatus; sourceKey?: string | null; canonicalUrl?: string | null;
  sourcePublishedAt?: string | null; publishedAt?: string | null; scheduledFor?: string | null;
  approvedBy?: string | null; approvedAt?: string | null; updatedAt: string; createdAt: string;
};
type SourceHealth = { enabled?: boolean; key: string; name: string; url: string; status: SourceStatus; checkedAt?: string | null; lastSuccessAt?: string | null; error?: string | null; candidateCount?: number | null };
type Readout = { items: EditorialStory[]; sources: SourceHealth[]; nextOffset?: number | null };
type DiscoverResult = { inserted: number; total: number; sources: SourceHealth[] };
type Api = <T>(path?: string, method?: string, body?: unknown, signal?: AbortSignal) => Promise<T>;
const CATEGORIES = ["Research", "AI", "Publishing", "Funding", "Integrity", "Startups", "Conferences"];
const REGIONS = ["Global", "India", "United States", "Asia", "Indonesia"];
const COVERS = ["campus", "code", "compute", "lab", "library", "models", "research", "venture"];
const PAGES = ["cite", "venue", "ask", "studio", "cv", "polish", "map", "integrity", "numbers"];
const STATUS: Record<StoryStatus, { label: string; tone: string }> = {
  draft: { label: "Draft", tone: "bg-ink-3" }, pending: { label: "Needs review", tone: "bg-warn" },
  approved: { label: "Approved", tone: "bg-info" }, scheduled: { label: "Scheduled", tone: "bg-brand" },
  published: { label: "Published", tone: "bg-ok" }, archived: { label: "Archived", tone: "bg-ink-3" },
};
const FILTERS: { id: "all" | StoryStatus; label: string }[] = [
  { id: "all", label: "All stories" }, { id: "pending", label: "Needs review" }, { id: "draft", label: "Drafts" },
  { id: "approved", label: "Approved" }, { id: "scheduled", label: "Scheduled" }, { id: "published", label: "Published" }, { id: "archived", label: "Archived" },
];
const dateTime = (value?: string | null) => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "Not yet";
const dateLabel = (value?: string | null) => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleDateString("en-IN", { dateStyle: "medium" }) : "";
const messageOf = (error: unknown) => error instanceof Error ? error.message : "The request failed. Please try again.";
const safeLink = (raw?: string | null) => { try { const url = new URL(raw ?? ""); return url.protocol === "https:" && !url.username && !url.password && !url.port && url.hostname.includes(".") && !/^\d{1,3}(\.\d{1,3}){3}$/.test(url.hostname) && !/\.(local|internal|localhost)$/.test(url.hostname) ? url.href : null; } catch { return null; } };
const coverPath = (key: string) => "/stories/" + (COVERS.includes(key) ? key : "research") + ".webp";
function StatusPill({ status }: { status: StoryStatus }) {
  const state = STATUS[status] ?? { label: status, tone: "bg-ink-3" };
  return <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-sunken px-2 py-1 text-[11px] font-medium text-ink-2"><span aria-hidden="true" className={cn("size-1.5 rounded-full", state.tone)} />{state.label}</span>;
}
export function StoriesDesk() {
  const me = useMe();
  if (me.isLoading) return <p role="status" className="p-4 text-sm text-ink-3">Checking editorial access.</p>;
  if (!me.live || !me.data?.userId) return <section className="rounded-2xl border border-line bg-surface p-5 text-sm text-ink-2"><ShieldCheck className="mb-2 size-5 text-brand"/>Editorial access is unavailable. Sign in to an administrator account and try again.</section>;
  if (me.data.admin !== true) return <section className="rounded-2xl border border-line bg-surface p-5"><ShieldCheck className="mb-2 size-5 text-brand"/><h2 className="text-sm font-semibold text-ink">Administrator access required</h2><p className="mt-1 text-xs text-ink-3">This editorial workspace is reserved for platform administrators.</p></section>;
  return <AdminDesk key={me.data.userId} userId={me.data.userId} />;
}
function AdminDesk({ userId }: { userId: string }) {
  const getToken = useTokenGetter();
  const cache = useQueryClient();
  const key = ["platform-admin-stories", userId] as const;
  const api: Api = async (path = "", method = "GET", body, signal) => {
    const token = await getToken();
    const response = await fetch("/api/admin/stories" + path, {
      method, signal, cache: "no-store",
      headers: { ...(token ? { Authorization: "Bearer " + token } : {}), ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw Error(typeof data.error === "string" ? data.error : "Editorial request failed (" + response.status + ").");
    return data;
  };
  const q = useQuery({ queryKey: key, queryFn: ({ signal }) => api<Readout>("", "GET", undefined, signal), retry: 1 });
  const [search, setSearch] = useState("");
  const [olderBusy,setOlderBusy]=useState(false);
  const [olderError,setOlderError]=useState("");
  const [allSources, setAllSources] = useState(false);
  const [sourceBusy,setSourceBusy]=useState<string|null>(null);
  const [sourceError,setSourceError]=useState("");
  async function toggleSource(s:SourceHealth){
    if(sourceBusy)return;setSourceBusy(s.key);setSourceError("");
    try{await api("/source-controls/"+encodeURIComponent(s.key),"PATCH",{enabled:s.enabled===false});await q.refetch()}catch(e){setSourceError(messageOf(e))}finally{setSourceBusy(null)}
  }
  const [filter, setFilter] = useState<"all" | StoryStatus>("all");
  const [editing, setEditing] = useState<EditorialStory | "new" | null>(null);
  const [discovery, setDiscovery] = useState<"idle" | "busy" | "success" | "error">("idle");
  const [discoveryMessage, setDiscoveryMessage] = useState("");
  const busyDiscover = useRef(false);
  const items = q.data?.items ?? [];
  const sources = q.data?.sources ?? [];
  const rankedSources = [...sources].sort((a,b) => Number(b.status === "error") - Number(a.status === "error"));
  const visibleSources = allSources ? rankedSources : rankedSources.slice(0,4);
  const unhealthy = sources.filter(s => s.status === "error").length;
  const healthy = sources.filter(s => s.status === "ok").length;
  const counts = useMemo(() => items.reduce<Partial<Record<StoryStatus, number>>>((a, item) => { a[item.status] = (a[item.status] ?? 0) + 1; return a; }, {}), [items]);
  const matching = items.filter(item => (filter === "all" || item.status === filter) && (!search.trim() || [item.title, item.source, item.region, item.category, item.originalTitle, ...item.topics].some(v => v?.toLowerCase().includes(search.trim().toLowerCase()))));
  const queue = filter === "all" ? [...matching].sort((a, b) => Number(b.status === "pending") - Number(a.status === "pending")) : matching;
  const checked = sources.map(s => s.checkedAt).filter((v): v is string => Boolean(v) && Number.isFinite(Date.parse(v!))).sort((a, b) => Date.parse(b) - Date.parse(a))[0];
  const refreshItem = (item: EditorialStory) => {
    cache.setQueryData<Readout>(key, old => old ? { ...old, items: old.items.some(x => x.id === item.id) ? old.items.map(x => x.id === item.id ? item : x) : [item, ...old.items] } : { items: [item], sources: [] });
    void cache.invalidateQueries({ queryKey: key });
  };
  async function loadOlder(){
    const offset=q.data?.nextOffset;
    if(offset==null||olderBusy||q.isFetching)return;
    setOlderBusy(true);setOlderError("");
    try{
      const more=await api<Readout>("?offset="+offset);
      cache.setQueryData<Readout>(key,old=>{
        if(!old||old.nextOffset!==offset)return old;
        const ids=new Set(old.items.map(item=>item.id));
        return {...old,items:[...old.items,...more.items.filter(item=>!ids.has(item.id))],sources:more.sources,nextOffset:more.nextOffset};
      });
    }catch(e){setOlderError(messageOf(e));}
    finally{setOlderBusy(false);}
  }
  async function discover() {
    if (busyDiscover.current) return;
    busyDiscover.current = true; setDiscovery("busy"); setDiscoveryMessage("");
    try {
      const result = await api<DiscoverResult>("/discover", "POST", {});
      cache.setQueryData<Readout>(key, old => old ? { ...old, sources: result.sources } : { items: [], sources: result.sources });
      await q.refetch();
      setDiscovery("success"); setDiscoveryMessage(result.inserted ? String(result.inserted) + " new candidate" + (result.inserted === 1 ? " queued" : "s queued") + ". Nothing was published." : "Discovery complete. No new candidates were added.");
    } catch (e) { setDiscovery("error"); setDiscoveryMessage(messageOf(e)); }
    finally { busyDiscover.current = false; }
  }
  return <div className="flex min-w-0 flex-col gap-4" data-stories-desk>
      <section className="@container min-w-0 rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5">
        <div className="flex min-w-0 flex-col gap-3 @2xl:flex-row @2xl:items-start @2xl:justify-between" data-stories-header>
          <div className="min-w-0 flex-1" data-stories-heading>
            <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-ink-3"><ShieldCheck className="size-3.5 text-brand" /> Platform administration</p>
            <h2 className="mt-1 text-xl font-semibold tracking-tight text-ink sm:text-2xl">Research Stories</h2>
            <p className="mt-1 max-w-2xl text-[12px] leading-relaxed text-ink-3">Discover source-linked research news, review original sources and prepare a useful reading edition. Nothing discovered is published automatically.</p>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2 @2xl:shrink-0" data-stories-actions>
            <Button variant="outline" size="sm" disabled={q.isFetching || discovery === "busy" || olderBusy} onClick={() => void q.refetch()}><RefreshCw className={cn("size-3.5", q.isFetching && "motion-safe:animate-spin")} /> Refresh</Button>
            <Button variant="outline" size="sm" disabled={q.isError || q.isLoading} onClick={() => setEditing("new")}><Plus className="size-4" /> New draft</Button>
            <Button size="sm" loading={discovery === "busy"} disabled={q.isError || q.isLoading || olderBusy} onClick={() => void discover()}><Rss className="size-4" /> {discovery === "busy" ? "Discovering" : "Discover"}</Button>
          </div>
        </div>
        {q.isError && <div role="alert" className="mt-3 rounded-xl border border-line bg-paper p-3"><p className="flex items-center gap-2 text-sm font-medium text-ink"><CircleAlert className="size-4 text-bad"/>Editorial data unavailable</p><p className="mt-1 text-xs text-ink-3">{messageOf(q.error)} {import.meta.env.DEV ? "Local database setup may still be pending. " : ""}Use Refresh to try again.</p></div>}
        {discoveryMessage && <p role={discovery === "error" ? "alert" : "status"} className={cn("mt-3 flex items-start gap-2 rounded-xl p-3 text-xs", discovery === "error" ? "bg-bad-wash text-bad" : "bg-ok-wash text-ok")}>{discovery === "error" ? <CircleAlert className="mt-0.5 size-4 shrink-0" /> : <Check className="mt-0.5 size-4 shrink-0"/>}{discoveryMessage}</p>}
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
          {FILTERS.slice(1).map(({ id, label }) => <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(filter === id ? "all" : id)} className={cn("min-w-0 rounded-xl border p-3 text-left transition-colors", filter === id ? "border-brand bg-brand-wash" : "border-line bg-paper hover:bg-sunken")}><p className="text-[11px] text-ink-3">{label}</p><div className="mt-1 flex items-center gap-2 text-ink"><span aria-hidden="true" className={cn("size-2 rounded-full", STATUS[id as StoryStatus].tone)} /><span className="num text-xl font-semibold">{q.isLoading || q.isError ? "–" : counts[id as StoryStatus] ?? 0}</span></div></button>)}
        </div>
        {q.data?.nextOffset!=null&&<p className="mt-2 text-[11px] text-ink-3">Counts are for loaded records. Load older stories in the queue to review earlier editions.</p>}
      </section>
      {q.data&&!q.isError&&<DailyReview items={items} api={api} refresh={()=>q.refetch()} edit={setEditing}/>}
      <section className="min-w-0 overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line p-4"><div className="min-w-0"><div className="flex items-center gap-2 text-ink"><Globe2 className="size-4 text-brand" /><h3 className="text-sm font-semibold">Source health</h3></div><p className="mt-1 text-[11px] text-ink-3">Last checked: {q.isError ? "Unavailable" : dateTime(checked)} · {q.isSuccess ? sources.length + " configured · " + healthy + " healthy · " + unhealthy + " need attention" : q.isError ? "Service unavailable" : "Checking sources"}</p></div><span className="text-[11px] text-ink-3">Discovery does not publish</span></div>
        {q.isLoading ? <p role="status" className="p-4 text-xs text-ink-3">Reading source records.</p> : q.isError ? <p className="p-4 text-xs text-ink-3">Source information unavailable.</p> : !sources.length ? <p className="p-4 text-xs text-ink-3">No source health records yet.</p> :
          <ul className="grid divide-y divide-line sm:grid-cols-2 sm:divide-y-0">{visibleSources.map(s => {
            const health = s.enabled===false ? {label:"Paused",tone:"bg-ink-3"} : s.status === "ok" ? { label: "Healthy", tone: "bg-ok" } : s.status === "error" ? { label: "Needs attention", tone: "bg-bad" } : s.status === "skipped" ? { label: "Skipped", tone: "bg-warn" } : { label: "Not checked", tone: "bg-ink-3" };
            const link = safeLink(s.url);
            return <li key={s.key} className="min-w-0 border-line p-3 sm:border-b sm:odd:border-r"><div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0 flex-1"><p className="truncate text-[13px] font-medium text-ink">{link ? <a className="inline-flex max-w-full items-center gap-1 hover:underline" href={link} target="_blank" rel="noreferrer"><span className="truncate">{s.name}</span><ArrowUpRight className="size-3 shrink-0" /></a> : s.name}</p><p className="mt-1 text-[11px] text-ink-3">Checked {dateTime(s.checkedAt)}</p></div><span className="inline-flex items-center gap-1.5 rounded-full bg-sunken px-2 py-1 text-[11px] text-ink-2"><span aria-hidden="true" className={cn("size-1.5 rounded-full", health.tone)} />{health.label}</span></div>
              <p className="mt-1 text-[11px] text-ink-3">Last successful check: {dateTime(s.lastSuccessAt)}{s.candidateCount != null ? " · " + s.candidateCount + " candidate" + (s.candidateCount === 1 ? "" : "s") : ""}</p>{s.error && <p className="mt-1 break-words text-[11px] text-bad">{s.error}</p>}{typeof s.enabled==="boolean"&&<Button size="sm" variant="outline" disabled={sourceBusy!==null} loading={sourceBusy===s.key} className="mt-2" onClick={()=>void toggleSource(s)}>{s.enabled?"Pause source":"Enable source"}</Button>}</li>;
          })}</ul>}
        {sourceError&&<p role="alert" className="p-3 text-xs text-bad">{sourceError}</p>}
          {sources.length > 4 && <div className="border-t border-line p-3"><Button variant="outline" size="sm" aria-expanded={allSources} onClick={() => setAllSources(v => !v)}>{allSources ? "Show fewer sources" : "Show all " + sources.length + " sources"}</Button></div>}
      </section>
      <SourceSuggestions api={api} userId={userId}/>
        <section className="min-w-0 overflow-hidden rounded-2xl border border-line bg-surface shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4"><div><div className="flex items-center gap-2 text-ink"><ListChecks className="size-4 text-brand"/><h3 className="text-sm font-semibold">Editorial queue</h3></div><p className="mt-1 text-[11px] text-ink-3">{q.isSuccess ? queue.length + " shown · " + (counts.pending ?? 0) + " need review" : "Reading the queue"}</p></div><div className="w-full sm:w-64"><Input aria-label="Search stories" leading={<Search className="size-4"/>} placeholder="Search stories or sources" value={search} onChange={e => setSearch(e.target.value)} /></div></div>
        {(q.data?.nextOffset!=null||olderError)&&<div className="flex flex-wrap items-center gap-2 border-b border-line p-3"><Button size="sm" variant="outline" loading={olderBusy} disabled={q.isFetching||olderBusy} onClick={()=>void loadOlder()}>Load older stories</Button><span className="text-[11px] text-ink-3">Search covers the {items.length} loaded records.</span>{olderError&&<p role="alert" className="text-xs text-bad">{olderError}</p>}</div>}
        <div className="flex flex-wrap gap-1.5 border-b border-line p-3" aria-label="Filter stories">{FILTERS.map(f => <button type="button" key={f.id} aria-pressed={filter === f.id} onClick={() => setFilter(f.id)} className={cn("rounded-full border px-2.5 py-1.5 text-[11px] transition-colors", filter === f.id ? "border-ink bg-ink text-paper" : "border-line text-ink-2 hover:bg-sunken")}>{f.label}</button>)}</div>
        {q.isLoading ? <p role="status" className="p-8 text-center text-xs text-ink-3">Reading stories.</p> : q.isError ? <p className="p-5 text-xs text-ink-3">Editorial queue unavailable.</p> : !queue.length ? <div className="p-9 text-center text-xs text-ink-3"><Newspaper className="mx-auto mb-2 size-6"/>{items.length ? "No stories match this filter." : "The editorial queue is empty. Discover candidates or create a draft."}</div> :
          <ul className="divide-y divide-line">{queue.map(item => {
            const link = safeLink(item.url);
            return <li key={item.id} className="grid min-w-0 grid-cols-[56px_minmax(0,1fr)] items-start gap-3 p-3 sm:grid-cols-[80px_minmax(0,1fr)_auto] sm:items-center sm:p-4"><img src={coverPath(item.cover)} alt="" loading="lazy" className="aspect-[4/3] w-full rounded-lg object-cover"/>
              <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><span className="text-[11px] text-ink-3">{item.category} · {item.region}</span><StatusPill status={item.status}/></div><p className="mt-1 break-words text-[13px] font-semibold leading-snug text-ink">{item.title || item.originalTitle || "Untitled draft"}</p><p className="mt-1 break-words text-[11px] text-ink-3">{item.source || "Source not entered"}{item.sourcePublishedAt ? " · " + dateLabel(item.sourcePublishedAt) : ""}{item.scheduledFor && item.status === "scheduled" ? " · Scheduled " + dateTime(item.scheduledFor) : ""}{item.publishedAt && item.status === "published" ? " · Published " + dateTime(item.publishedAt) : ""}</p></div>
              <div className="col-start-2 flex flex-wrap items-center gap-2 sm:col-start-auto sm:justify-end">{link && <a className="inline-flex items-center gap-1 text-[11px] text-ink-2 hover:underline" href={link} target="_blank" rel="noreferrer">Original <ArrowUpRight className="size-3"/></a>}<Button size="sm" variant="outline" onClick={() => setEditing(item)}><FilePenLine className="size-3.5"/>{item.status === "pending" ? "Review" : ["published","archived"].includes(item.status) ? "View" : "Edit"}</Button></div>
            </li>;
          })}</ul>}
      </section>
      {editing && <StoryEditor key={editing === "new" ? "new" : editing.id} item={editing === "new" ? null : editing} api={api} onUpdated={refreshItem} onClose={() => setEditing(null)}/>}
    </div>;
}

type Form = Omit<StoryFields, "topics" | "points" | "page" | "date" | "editorNotes" | "originalTitle"> & {
  topics: string; points: string; page: string; date: string; editorNotes: string; originalTitle: string;
};
function formFrom(item: EditorialStory | null): Form {
  return { title: item?.title ?? "", source: item?.source ?? "", url: item?.url ?? "", category: item?.category || "Research", region: item?.region || "Global", cover: item?.cover || "research", topics: item?.topics?.join(", ") ?? "", intro: item?.intro ?? "", points: item?.points?.join("\n") ?? "", action: item?.action ?? "Read original source", page: item?.page ?? "", date: item?.date ?? "", editorNotes: item?.editorNotes ?? "", originalTitle: item?.originalTitle ?? "" };
}
const separate = (raw: string, divider: string) => raw.split(divider).map(s => s.trim()).filter(Boolean);
function fields(form: Form): StoryFields {
  return { title: form.title.trim(), source: form.source.trim(), url: form.url.trim(), category: form.category, region: form.region, cover: form.cover, topics: separate(form.topics, ","), intro: form.intro.trim(), points: separate(form.points, "\n"), action: form.action.trim(), page: form.page || null, date: form.date.trim() || null, editorNotes: form.editorNotes.trim(), originalTitle: form.originalTitle.trim() || form.title.trim() };
}
const selectClass = "h-10 w-full min-w-0 rounded-xl border border-line bg-surface px-3 text-[16px] text-ink outline-none focus-visible:ring-2 focus-visible:ring-ring/40 sm:text-sm disabled:opacity-60";
function Choice({ label, value, values, onValue, disabled, empty }: { label: string; value: string; values: string[]; onValue: (v: string) => void; disabled?: boolean; empty?: string }) {
  return <label className="flex min-w-0 flex-col gap-1.5 text-xs font-medium text-ink"><span>{label}</span><select className={selectClass} value={value} onChange={e => onValue(e.target.value)} disabled={disabled}>{empty && <option value="">{empty}</option>}{[...new Set([...values, ...(value && !values.includes(value) ? [value] : [])])].map(v => <option key={v} value={v}>{v.charAt(0).toUpperCase() + v.slice(1)}</option>)}</select></label>;
}

function StoryEditor({ item, api, onUpdated, onClose }: { item: EditorialStory | null; api: Api; onUpdated: (item: EditorialStory) => void; onClose: () => void }) {
  const [current, setCurrent] = useState(item);
  const [form, setForm] = useState(() => formFrom(item));
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirm, setConfirm] = useState<Action | "discard" | null>(null);
  const [approvedCheck, setApprovedCheck] = useState(false);
  const [scheduled, setScheduled] = useState("");
  const status = current?.status ?? "draft";
  const readonly = status === "published" || status === "archived";
  const dirty = JSON.stringify(form) !== JSON.stringify(formFrom(current));
  const change = <K extends keyof Form>(field: K, value: Form[K]) => { setForm(f => ({ ...f, [field]: value })); setConfirm(null); setError(""); setNotice(""); };
  const sourceUrl = safeLink(form.url);
  const payload = fields(form);
  const basicError = !payload.title ? "Enter a story title." : !payload.source ? "Enter the original source name." : !sourceUrl ? "Enter a valid HTTPS link for the original source." : "";
  const publicationError = basicError || (!payload.intro ? "Add a short original summary." : !payload.points.length ? "Add at least one useful key point." : !payload.action ? "Add a reading action." : "");
  const possible: Action[] = status === "draft" || status === "pending" ? ["approve", "archive"] : status === "approved" ? ["schedule", "publish", "archive"] : status === "scheduled" ? ["archive"] : status === "published" ? ["reopen", "archive"] : ["reopen"];
  const available = current ? possible : [];
  const actionLabels: Record<Action, string> = { approve: "Approve for publication", schedule: "Schedule publication", publish: "Publish now", archive: "Archive", reopen: "Reopen as draft" };
  const confirmation: Record<Action, string> = {
    approve: "Confirm that you checked the original source and wrote an accurate, original summary. Approval alone does not publish this story.",
    schedule: "The approved story will become eligible for publication at the chosen time, without another approval prompt.",
    publish: "This will make the approved story available in the research stories edition.",
    archive: status === "published" ? "This will remove the story from the published edition. Its editorial record will be kept." : "This removes the story from the active editorial queue. Its record will be kept.",
    reopen: status === "published" ? "Unpublish this story and reopen it as a private draft. It will need approval again before publication." : "Reopen this record as a private draft for review. It will need approval again before publication.",
  };
  function requestClose() { if (busy) return; if (dirty) setConfirm("discard"); else onClose(); }
  function chooseAction(action: Action) { setConfirm(action); setApprovedCheck(false); setError(""); setNotice(""); }
  async function runSave() {
    if (lock.current || readonly) return;
    if (basicError) { setError(basicError); return; }
    lock.current = true; setBusy(true); setError(""); setNotice(""); setConfirm(null);
    try {
      const body = current ? { expectedUpdatedAt: current.updatedAt, story: payload } : { story: payload };
      const result = await api<{ item: EditorialStory }>(current ? "/" + encodeURIComponent(current.id) : "", current ? "PATCH" : "POST", body);
      onUpdated(result.item); setCurrent(result.item); setForm(formFrom(result.item)); setNotice("Story saved. " + (result.item.status === "pending" ? "Review is required before publication." : "No publication was made by this save."));
    } catch (e) { setError(messageOf(e)); }
    finally { lock.current = false; setBusy(false); }
  }
  async function runAction(action: Action) {
    if (lock.current || !current || dirty || !approvedCheck) return;
    if (action === "approve" && publicationError) { setError(publicationError); return; }
    const date = action === "schedule" ? new Date(scheduled) : null;
    if (date && (!Number.isFinite(date.getTime()) || date.getTime() <= Date.now())) { setError("Choose a future publication date and time."); return; }
    lock.current = true; setBusy(true); setError(""); setNotice("");
    try {
      const result = await api<{ item: EditorialStory }>("/" + encodeURIComponent(current.id) + "/action", "POST", { expectedUpdatedAt: current.updatedAt, action, ...(date ? { scheduledFor: date.toISOString() } : {}) });
      onUpdated(result.item); setCurrent(result.item); setForm(formFrom(result.item));
      setConfirm(null); setApprovedCheck(false); setNotice(action === "publish" ? "Story published." : action === "schedule" ? "Publication scheduled for " + dateTime(result.item.scheduledFor) + "." : action === "approve" ? "Editorial approval recorded. This story is not yet published." : action === "archive" ? "Story archived." : "Story reopened for review.");
    } catch (e) { setError(messageOf(e)); }
    finally { lock.current = false; setBusy(false); }
  }
  const disabled = busy || readonly;
  return <Sheet open onOpenChange={open => { if (!open) requestClose(); }}>
    <SheetPopup className="w-full max-w-full sm:w-[600px] sm:max-w-[600px]" closeProps={{ disabled: busy }} initialFocus={false}>
      <SheetHeader className="shrink-0 border-b border-line px-4 py-4 pr-12 sm:px-5"><div className="flex flex-wrap items-center gap-2"><SheetTitle className="text-base font-semibold">{current ? "Editorial review" : "New story draft"}</SheetTitle><StatusPill status={status}/></div><p className="text-xs leading-relaxed text-ink-3">{current ? "Updated " + dateTime(current.updatedAt) : "Drafts remain private until approved and published."}</p></SheetHeader>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5">
        <div className="space-y-4">
          {current?.originalTitle && <div className="rounded-xl border border-line bg-paper p-3"><p className="text-[11px] font-medium uppercase tracking-wide text-ink-3">Original source record</p><p className="mt-1 break-words text-[13px] font-medium text-ink">{current.originalTitle}</p><p className="mt-1 text-[11px] text-ink-3">{current.sourceKey || current.source}{current.sourcePublishedAt ? " · " + dateTime(current.sourcePublishedAt) : ""}</p>{safeLink(current.canonicalUrl) && <a className="mt-2 inline-flex items-center gap-1 text-xs text-brand hover:underline" href={safeLink(current.canonicalUrl)!} target="_blank" rel="noreferrer">Check canonical source <ArrowUpRight className="size-3"/></a>}</div>}
          {readonly && <p className="rounded-xl bg-paper p-3 text-xs text-ink-3">This record is read-only. Archive or reopen it through the editorial workflow rather than silently changing a released story.</p>}
          {(status === "approved" || status === "scheduled") && <p className="rounded-xl bg-warn-wash p-3 text-xs text-warn">Saving changes resets editorial approval{status === "scheduled" ? " and its publication schedule" : ""}.</p>}
          <Input label="Editorial title" value={form.title} onChange={e => change("title", e.target.value)} disabled={disabled}/>
          <Input label="Original source title (optional)" value={form.originalTitle} onChange={e => change("originalTitle", e.target.value)} disabled={disabled}/>
          <Input label="Source name" value={form.source} onChange={e => change("source", e.target.value)} disabled={disabled}/>
          <Input label="Original source URL" type="url" inputMode="url" value={form.url} onChange={e => change("url", e.target.value)} disabled={disabled} />
          {sourceUrl && <a href={sourceUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-brand hover:underline">Read the original source <ArrowUpRight className="size-3"/></a>}
          <div className="grid grid-cols-2 gap-3"><Choice label="Region" value={form.region} values={REGIONS} onValue={v => change("region", v)} disabled={disabled}/><Choice label="Category" value={form.category} values={CATEGORIES} onValue={v => change("category", v)} disabled={disabled}/></div>
          <Input label="Topics" hint="Comma-separated, for personalised recommendations" value={form.topics} onChange={e => change("topics", e.target.value)} disabled={disabled}/>
          <div className="flex items-center gap-3"><img src={coverPath(form.cover)} className="aspect-[4/3] w-20 shrink-0 rounded-xl object-cover" alt="Selected cover illustration"/><div className="min-w-0 flex-1"><Choice label="Cover illustration" value={form.cover} values={COVERS} onValue={v => change("cover", v)} disabled={disabled}/><p className="mt-1 text-[11px] text-ink-3">ScholarVault's existing cover library</p></div></div>
          <Textarea label="Original summary" hint="Write your own short summary; do not copy publisher text." value={form.intro} onChange={e => change("intro", e.target.value)} minRows={3} maxRows={7} disabled={disabled}/>
          <Textarea label="Key points" hint="One useful observation or next step per line." value={form.points} onChange={e => change("points", e.target.value)} minRows={4} maxRows={9} disabled={disabled}/>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2"><Input label="Reading action" value={form.action} onChange={e => change("action", e.target.value)} disabled={disabled}/><Choice label="Related tool (optional)" empty="Original source only" value={form.page} values={PAGES} onValue={v => change("page", v)} disabled={disabled}/></div>
          <Input label="Display date (optional)" placeholder="23 December 2026" value={form.date} onChange={e => change("date", e.target.value)} disabled={disabled}/>
          <Textarea label="Private editorial notes" value={form.editorNotes} onChange={e => change("editorNotes", e.target.value)} minRows={2} maxRows={5} disabled={disabled}/>
          {current?.approvedAt && <p className="text-xs text-ink-3">Approval recorded {dateTime(current.approvedAt)}{current.scheduledFor ? " · Scheduled " + dateTime(current.scheduledFor) : ""}{current.publishedAt ? " · Published " + dateTime(current.publishedAt) : ""}</p>}
        </div>
      </div>
      <div className="shrink-0 space-y-3 border-t border-line bg-surface p-3 sm:p-4">
        {error && <p role="alert" className="flex items-start gap-1.5 rounded-lg bg-bad-wash p-2 text-xs text-bad"><CircleAlert className="size-4 shrink-0"/>{error}</p>}
        {notice && <p role="status" className="rounded-lg bg-ok-wash p-2 text-xs text-ok">{notice}</p>}
        {dirty && current && !readonly && <p className="text-[11px] text-ink-3">Save your changes before using an editorial action.</p>}
        {status !== "approved" && status !== "scheduled" && !readonly && <p className="text-[11px] text-ink-3">Approval is required separately before publication or scheduling.</p>}
        {confirm === "discard" ? <div className="rounded-xl border border-line p-3"><p className="text-xs text-ink">Discard unsaved edits?</p><div className="mt-2 flex gap-2"><Button size="sm" variant="outline" onClick={() => setConfirm(null)}>Keep editing</Button><Button size="sm" variant="destructive" onClick={onClose}>Discard edits</Button></div></div>
          : confirm ? <div className="space-y-3 rounded-xl border border-brand bg-paper p-3"><p className="text-sm font-semibold text-ink">{actionLabels[confirm]}</p><p className="text-xs leading-relaxed text-ink-2">{confirmation[confirm]}</p>
            {confirm === "schedule" && <label className="flex flex-col gap-1 text-xs text-ink">Publication date and time (your local timezone)<input type="datetime-local" className={selectClass} value={scheduled} onChange={e => setScheduled(e.target.value)} disabled={busy}/></label>}
            <label className="flex items-start gap-2 text-xs leading-relaxed text-ink-2"><input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-brand" checked={approvedCheck} onChange={e => setApprovedCheck(e.target.checked)} disabled={busy}/>{confirm === "approve" ? "I checked the original source and approve this editorial content." : "I confirm this editorial action."}</label>
            <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={busy} onClick={() => setConfirm(null)}>Cancel</Button><Button size="sm" loading={busy} disabled={!approvedCheck || (confirm === "schedule" && !scheduled)} onClick={() => void runAction(confirm)}>Confirm {confirm === "approve" ? "approval" : confirm === "publish" ? "publication" : confirm === "schedule" ? "schedule" : confirm}</Button></div>
          </div>
          : <div className="flex flex-wrap items-center gap-2">
            {!readonly && <Button size="sm" variant="outline" loading={busy} disabled={current ? !dirty : false} onClick={() => void runSave()}><FilePenLine className="size-3.5"/>{current ? "Save changes" : "Save draft"}</Button>}
            {available.map(action => <Button key={action} size="sm" variant={action === "archive" || action === "schedule" ? "outline" : "default"} disabled={busy || dirty || (action === "approve" && !!publicationError)} onClick={() => chooseAction(action)}>{action === "approve" ? <ShieldCheck className="size-3.5"/> : action === "schedule" ? <CalendarClock className="size-3.5"/> : action === "publish" ? <BookOpen className="size-3.5"/> : action === "archive" ? <Archive className="size-3.5"/> : <RefreshCw className="size-3.5"/>}{actionLabels[action]}</Button>)}
            <Button size="sm" variant="ghost" disabled={busy} onClick={requestClose}>Close</Button>
          </div>}
        {status === "pending" && publicationError && !dirty && <p className="text-[11px] text-ink-3">{publicationError}</p>}
      </div>
    </SheetPopup>
  </Sheet>;
}


type Suggestion={id:string;url:string;reason:string;status:"pending"|"approved"|"declined";created_at:string};
function SourceSuggestions({api,userId}:{api:Api;userId:string}){
 const q=useQuery({queryKey:["story-source-suggestions",userId],queryFn:({signal})=>api<{items:Suggestion[]}>("/source-suggestions","GET",undefined,signal),retry:1});
 const [open,setOpen]=useState(false),[busy,setBusy]=useState<string|null>(null),[error,setError]=useState("");
 const items=(q.data?.items??[]).filter(s=>typeof s.reason==="string"&&typeof s.url==="string");
 async function review(id:string,status:"approved"|"declined"){if(busy)return;setBusy(id);setError("");try{await api("/source-suggestions/"+id,"PATCH",{status});await q.refetch()}catch(e){setError(messageOf(e))}finally{setBusy(null)}}
 return <section className="min-w-0 rounded-2xl border border-line bg-surface p-4 shadow-card"><button type="button" aria-expanded={open} className="flex w-full items-center justify-between gap-3 text-left" onClick={()=>setOpen(v=>!v)}><div><h3 className="text-sm font-semibold">Suggested sources</h3><p className="mt-1 text-xs text-ink-3">{q.isLoading?"Checking suggestions":q.isError?"Suggestions unavailable":items.filter(s=>s.status==="pending").length+" awaiting review"}</p></div><span className="text-xs font-medium">{open?"Hide":"Review"}</span></button>
 {open&&<div className="mt-3 space-y-3 border-t border-line pt-3"><p className="text-xs text-ink-2">Review links for credibility. Approval saves a source for manual editorial use; a new automated feed requires a verified adapter. No suggestion is fetched or published automatically.</p>{error&&<p role="alert" className="text-xs text-bad">{error}</p>}{!items.length&&!q.isError&&<p className="text-xs text-ink-3">No suggestions yet.</p>}{items.map(s=><div key={s.id} className="space-y-2 rounded-xl border border-line p-3"><p className="break-all text-xs font-medium">{safeLink(s.url)?<a href={safeLink(s.url)!} target="_blank" rel="noreferrer" className="underline underline-offset-2">{s.url}</a>:s.url}</p><p className="break-words text-xs text-ink-2">{s.reason}</p>{s.status==="pending"?<div className="flex flex-wrap gap-2"><Button size="sm" disabled={busy!==null} onClick={()=>void review(s.id,"approved")}>Approve source</Button><Button size="sm" variant="outline" disabled={busy!==null} onClick={()=>void review(s.id,"declined")}>Decline</Button></div>:<p className="text-xs text-ink-3">{s.status==="approved"?"Approved for manual use":"Declined"}</p>}</div>)}</div>}</section>
}

function DailyReview({items,api,refresh,edit}:{items:EditorialStory[];api:Api;refresh:()=>Promise<unknown>;edit:(item:EditorialStory)=>void}){
  const [selected,setSelected]=useState<Record<string,string>>({});
  const [mode,setMode]=useState<Decision>("approve");
  const [start,setStart]=useState("");
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  const list=useMemo(()=>shortlist(items,Date.now()),[items]);
  const picked=list.filter(x=>selected[x.id]===x.updatedAt);
  async function run(){
    if(lock.current||!picked.length)return;
    lock.current=true;setBusy(true);setNotice("");
    try{
      const result=await reviewBatch(picked,mode,start,async(item,action,scheduledFor)=>{
        const response=await api<{item:EditorialStory}>("/"+encodeURIComponent(item.id)+"/action","POST",{action,expectedUpdatedAt:item.updatedAt,...(scheduledFor?{scheduledFor}:{})});
        return response.item;
      });
      setSelected({});
      setNotice(result.done+" "+({approve:"approved",publish:"published",schedule:"scheduled"}[mode])+"."+(result.failed.length?" Check these stories before retrying. Some may already be approved. "+result.failed.join(" · "):""));
      await refresh();
    }catch(e){setNotice(messageOf(e));}
    finally{lock.current=false;setBusy(false);}
  }
  return <section className="min-w-0 rounded-2xl border border-line bg-surface p-4 shadow-card">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold">Daily selection</h3>
      <span className="text-xs text-ink-3">{picked.length} of {list.length} selected</span>
    </div>
    <p className="my-2 text-xs leading-relaxed text-ink-2">Up to six recent stories from the loaded queue. Review the sources and summaries before selecting. Integrity notices stay in individual review.</p>
    {list.length>0&&<fieldset disabled={busy} className="min-w-0">
      <div className="grid gap-2 lg:grid-cols-2">{list.map(item=><article key={item.id} className="min-w-0 rounded-xl border border-line bg-paper p-3 text-xs">
        <div className="flex items-center justify-between gap-2 text-ink-3"><span>{item.category} · {item.region}</span><StatusPill status={item.status}/></div>
        <h4 className="my-2 text-sm font-medium [overflow-wrap:anywhere]">{item.title}</h4>
        <p className="leading-relaxed text-ink-2">{item.intro}</p>
        <ul className="my-2 list-disc space-y-1 pl-4 text-ink-2">{item.points.map((point,i)=><li key={i}>{point}</li>)}</ul>
        <a className="text-brand underline" href={item.url} target="_blank" rel="noreferrer">{item.source} ↗</a> · {dateTime(item.sourcePublishedAt||item.createdAt)}
        <div className="mt-2 flex items-center justify-between border-t border-line">
          <label className="flex min-h-11 cursor-pointer items-center gap-2"><input type="checkbox" className="size-4 accent-brand" checked={selected[item.id]===item.updatedAt} onChange={e=>setSelected({...selected,[item.id]:e.target.checked?item.updatedAt:""})}/>Reviewed</label>
          <button type="button" onClick={()=>edit(item)}>Open editor ↗</button>
        </div>
      </article>)}</div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" className="min-h-10 text-xs underline" onClick={()=>setSelected(picked.length===list.length?{}:Object.fromEntries(list.map(x=>[x.id,x.updatedAt])))}>{picked.length===list.length?"Clear selection":"Select all shown"}</button>
        <select className={selectClass} aria-label="Publication action" value={mode} onChange={e=>setMode(e.target.value as Decision)}>
          <option value="approve">Approve only</option><option value="schedule">Approve and schedule</option><option value="publish">Approve and publish now</option>
        </select>
        {mode==="schedule"&&<label className="text-xs">First release · local time<input type="datetime-local" className={selectClass} value={start} onChange={e=>setStart(e.target.value)}/></label>}
        <Button size="sm" loading={busy} disabled={!picked.length||busy} onClick={()=>void run()}>{mode==="publish"?"Publish now":mode==="schedule"?"Schedule":"Approve"} · {picked.length}</Button>
      </div>
      {mode==="schedule"&&<p className="mt-2 text-xs text-ink-2">Three per day in reading order, starting at the selected time. Scheduled releases run every 15 minutes.</p>}
    </fieldset>}
    {!list.length&&<p className="text-xs">No eligible stories from the past seven days.</p>}
    {notice&&<p role="status" className="mt-2 text-xs">{notice}</p>}
  </section>;
}
