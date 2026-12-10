/**
 * People and programme, redesigned (Dec 2026).
 *  - Speakers and Committee: a Hairline SortableList you drag (or move with
 *    the keyboard) beside a live "On your site" preview; the preview's cards
 *    glide to their new places as you reorder (motion layout), and a person
 *    switched off the site folds out of it.
 *  - Add or edit: a Hairline StepsForm in a dialog (PersonForm.tsx) with ORCID
 *    fill-in, photo, talk type, and production's three site states: Invited
 *    (shown as a proposed session), Confirmed, Hidden.
 *  - Programme: a Hairline KanbanBoard: accepted sessions on the left, one
 *    column per conference day, with the paper counts rolling as you drop.
 * Sample people; nobody is emailed and nothing is published.
 */
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Globe, Pencil, Trash2, UserPlus } from "lucide-react";
import { KanbanBoard, type KanbanColumn } from "@/components/hairline/kanban-board";
import { SortableList } from "@/components/hairline/sortable-list";
import { toast } from "@/components/hairline/toast-stack";
import { PillSelect } from "@/components/hairline/pill-select";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Seg } from "@/widgets/kit";
import { SourceTile } from "@/widgets/sources";
import { shortDate, useCurrentConference } from "../conferences";
import { AsyncButton, wait } from "../kit";
import { Avatar, PersonDialog, STATUS, type Kind, type Person, type Status } from "./PersonForm";

const SPEAKERS: Person[] = [
  { id: "sp1", kind: "speaker", name: "Dr. A. Menon", designation: "Professor, Computer Applications", institution: "Sample University", topic: "Machine learning for early disease prediction", talkType: "Keynote address (45 min)", status: "confirmed", orcid: "0000-0002-1825-0097" },
  { id: "sp2", kind: "speaker", name: "Dr. K. Rao", designation: "Professor, Cloud computing", institution: "Sample Institute of Technology", topic: "AI tools in educational practice", talkType: "Invited talk (30 min)", status: "confirmed", orcid: "0000-0001-5109-3700" },
  { id: "sp3", kind: "speaker", name: "Assoc. Prof. L. Tan", designation: "Faculty of Artificial Intelligence", institution: "Sample University, Malaysia", topic: "AI governance in digital transformation", talkType: "Plenary session (45 min)", status: "invited", orcid: "0000-0002-1694-233X" },
  { id: "sp4", kind: "speaker", name: "Dr. M. Osei", designation: "Computer and Mathematical Sciences", institution: "Sample University, Ghana", topic: "Post-quantum cryptography", talkType: "Invited talk (30 min)", status: "hidden" },
];
const COMMITTEE: Person[] = [
  { id: "cm1", kind: "committee", name: "Dr. R. Varma", designation: "General chair", institution: "Sample University", expertise: "Distributed systems", years: 22, country: "India", status: "confirmed", orcid: "0000-0002-1825-0097" },
  { id: "cm2", kind: "committee", name: "Dr. S. Pillai", designation: "Programme chair", institution: "Sample Institute of Technology", expertise: "Machine learning", years: 15, country: "India", status: "confirmed" },
  { id: "cm3", kind: "committee", name: "Dr. N. Shah", designation: "Track chair · Applied ML", institution: "Sample University", expertise: "Applied statistics", years: 11, country: "India", status: "confirmed" },
  { id: "cm4", kind: "committee", name: "Dr. P. George", designation: "Track chair · Security", institution: "Sample College of Engineering", expertise: "Network security", years: 9, country: "India", status: "invited" },
  { id: "cm5", kind: "committee", name: "Dr. H. Ali", designation: "Publicity chair", institution: "Sample University, UAE", expertise: "Science communication", years: 7, country: "UAE", status: "hidden" },
];

type Session = { id: string; column: string; title: string; papers: number; chair?: string; tone: 1 | 2 | 3 | 4 | 5 };
const SESSIONS: Session[] = [
  { id: "s1", column: "unplaced", title: "Applied ML", papers: 6, chair: "Dr. N. Shah", tone: 1 },
  { id: "s2", column: "unplaced", title: "Networks and edge", papers: 5, tone: 2 },
  { id: "s3", column: "day1", title: "Opening and keynote", papers: 1, chair: "Dr. R. Varma", tone: 3 },
  { id: "s4", column: "day1", title: "Health informatics", papers: 7, chair: "Dr. S. Pillai", tone: 4 },
  { id: "s5", column: "day2", title: "Security and trustworthy AI", papers: 6, chair: "Dr. P. George", tone: 5 },
  { id: "s6", column: "day2", title: "Closing and awards", papers: 0, chair: "Dr. R. Varma", tone: 3 },
];

export function PeopleBoard({ tab }: { tab?: string }) {
  const c = useCurrentConference();
  const [view, setView] = useState<"speakers" | "committee" | "programme">(tab === "programme" ? "programme" : "speakers");
  const [speakers, setSpeakers] = useState(SPEAKERS);
  const [committee, setCommittee] = useState(COMMITTEE);
  const [form, setForm] = useState<{ open: boolean; editing: Person | null }>({ open: false, editing: null });
  const [filter, setFilter] = useState<"all" | Status>("all");
  const kind: Kind = view === "committee" ? "committee" : "speaker";
  const list = view === "committee" ? committee : speakers;
  const setList = view === "committee" ? setCommittee : setSpeakers;
  const shownList = filter === "all" ? list : list.filter((p) => p.status === filter);
  const count = (st: Status) => list.filter((p) => p.status === st).length;
  const site = c ? `${c.id}.example.org` : "your site";

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Seg
          value={view}
          onChange={setView}
          options={[
            { value: "speakers", label: `Speakers ${speakers.length}` },
            { value: "committee", label: `Committee ${committee.length}` },
            { value: "programme", label: "Programme" },
          ]}
        />
        {view !== "programme" && (
          <Button size="sm" className="ml-auto" onClick={() => setForm({ open: true, editing: null })}>
            <UserPlus /> Add {view === "speakers" ? "a speaker" : "a member"}
          </Button>
        )}
      </div>

      {view === "programme" ? (
        <Programme />
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          <section className="flex min-w-0 flex-col gap-2">
            <div className="-mx-3 overflow-x-auto px-3 sm:mx-0 sm:px-0 [scrollbar-width:none]">
              <Seg
                value={filter}
                onChange={setFilter}
                options={[
                  { value: "all", label: `All ${list.length}` },
                  { value: "invited", label: `Invited ${count("invited")}` },
                  { value: "confirmed", label: `Confirmed ${count("confirmed")}` },
                  { value: "hidden", label: `Hidden ${count("hidden")}` },
                ]}
              />
            </div>
            <p className="text-xs text-ink-3">Drag to set the order on your site. Invited people show as a proposed session, Confirmed as confirmed; Hidden stay off the site.</p>
            {filter === "all" ? (
              <SortableList
                items={list}
                label={view === "speakers" ? "Speaker order" : "Committee order"}
                getLabel={(p) => p.name}
                onReorder={setList}
                renderItem={(p, { lifted }) => <PersonRow p={p} lifted={lifted} onStatus={(st) => setList((l) => l.map((x) => (x.id === p.id ? { ...x, status: st } : x)))} onEdit={() => setForm({ open: true, editing: p })} onRemove={() => (setList((l) => l.filter((x) => x.id !== p.id)), toast.success(`${p.name} removed`, { description: "Sample: the site is unchanged." }))} />}
              />
            ) : (
              <ul className="flex flex-col gap-2">
                {shownList.map((p) => (
                  <li key={p.id} className="rounded-xl border border-line bg-surface px-3 py-2">
                    <PersonRow p={p} lifted={false} onStatus={(st) => setList((l) => l.map((x) => (x.id === p.id ? { ...x, status: st } : x)))} onEdit={() => setForm({ open: true, editing: p })} onRemove={() => setList((l) => l.filter((x) => x.id !== p.id))} />
                  </li>
                ))}
                {!shownList.length && <li className="rounded-xl border border-dashed border-line-strong p-4 text-center text-xs text-ink-3">Nobody here.</li>}
              </ul>
            )}
          </section>
          <SitePreview people={list.filter((p) => p.status !== "hidden")} site={site} title={view === "speakers" ? "Keynote speakers" : "Organising committee"} />
        </div>
      )}

      <PersonDialog
        open={form.open}
        onOpenChange={(open) => setForm((f) => ({ ...f, open }))}
        kind={kind}
        editing={form.editing}
        onSave={(p) => {
          setList((l) => (l.some((x) => x.id === p.id) ? l.map((x) => (x.id === p.id ? p : x)) : [...l, p]));
          toast.success(form.editing ? `${p.name} updated` : `${p.name} added as ${STATUS[p.status].label}`, { description: "Sample: nothing was published or emailed." });
        }}
      />
    </div>
  );
}

function PersonRow({ p, lifted, onStatus, onEdit, onRemove }: { p: Person; lifted: boolean; onStatus: (s: Status) => void; onEdit: () => void; onRemove: () => void }) {
  return (
    <div className={cn("flex min-w-0 flex-1 items-center gap-3 py-1 transition-opacity max-sm:flex-wrap max-sm:gap-y-1.5", p.status === "hidden" && !lifted && "opacity-60")}>
      <Avatar p={p} />
      <button type="button" onClick={onEdit} onPointerDown={(e) => e.stopPropagation()} className="min-w-0 flex-1 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <p className="flex items-center gap-1.5 text-[13px] font-semibold text-ink">
          <span className="truncate">{p.name}</span>
          {p.orcid && <SourceTile id="orcid" size="sm" className="size-4 text-[7px]" />}
        </p>
        <p className="truncate text-xs text-ink-3">{p.designation}{p.institution ? `, ${p.institution}` : ""}</p>
        <p className="truncate text-xs text-ink-2">{p.kind === "speaker" ? p.topic : p.expertise}</p>
      </button>
      <span onPointerDown={(e) => e.stopPropagation()} className="shrink-0 max-sm:order-last max-sm:basis-full max-sm:pl-[52px]">
        <PillSelect
          size="sm"
          label={`Site status for ${p.name}`}
          value={p.status}
          onValueChange={(v) => onStatus(v as Status)}
          align="end"
          width={250}
          options={(["invited", "confirmed", "hidden"] as Status[]).map((s) => ({ value: s, label: STATUS[s].label, description: STATUS[s].description }))}
        />
      </span>
      <span onPointerDown={(e) => e.stopPropagation()} className="flex shrink-0">
        <Button size="icon-xs" variant="ghost" aria-label={`Edit ${p.name}`} onClick={onEdit} className="max-sm:hidden">
          <Pencil />
        </Button>
        <Button size="icon-xs" variant="ghost" aria-label={`Remove ${p.name}`} onClick={onRemove}>
          <Trash2 />
        </Button>
      </span>
    </div>
  );
}

/** What visitors see, redrawn as you reorder: cards glide to their new places. */
function SitePreview({ people, site, title }: { people: Person[]; site: string; title: string }) {
  return (
    <aside className="overflow-hidden rounded-2xl border border-line bg-surface lg:sticky lg:top-4">
      <div className="flex items-center gap-2 border-b border-line bg-paper px-3 py-2">
        <span className="flex gap-1">
          {[0, 1, 2].map((i) => (
            <span key={i} className="size-2 rounded-full bg-line-strong" />
          ))}
        </span>
        <span className="flex min-w-0 flex-1 items-center gap-1 truncate rounded-md bg-sunken px-2 py-0.5 font-mono text-[10px] text-ink-3">
          <Globe className="size-3 shrink-0" /> {site}
        </span>
        <span className="relative flex size-2">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-ok opacity-60" />
          <span className="relative inline-flex size-2 rounded-full bg-ok" />
        </span>
      </div>
      <div className="p-3">
        <p className="mb-2 text-center text-[11px] font-semibold uppercase tracking-wider text-ink-3">{title}</p>
        <motion.ul layout className="grid grid-cols-2 gap-2">
          <AnimatePresence initial={false}>
            {people.map((p) => (
              <motion.li key={p.id} layout initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} transition={{ type: "spring", stiffness: 380, damping: 32 }} className="flex flex-col items-center gap-1.5 rounded-xl border border-line bg-paper p-2.5 text-center">
                <Avatar p={p} size="sm" />
                <p className="line-clamp-1 text-[11px] font-semibold text-ink">{p.name}</p>
                <p className="line-clamp-2 text-[10px] leading-snug text-ink-3">{p.kind === "speaker" ? p.topic : p.designation}</p>
                {p.status === "invited" && <span className="rounded-full bg-warn-wash px-1.5 text-[9px] font-medium text-warn">Proposed</span>}
              </motion.li>
            ))}
          </AnimatePresence>
        </motion.ul>
        {!people.length && <p className="py-6 text-center text-xs text-ink-3">Nobody is shown yet.</p>}
      </div>
      <p className="border-t border-line px-3 py-2 text-[10px] text-ink-3">Preview. Sample; the site reads this list once it is connected.</p>
    </aside>
  );
}

function Programme() {
  const c = useCurrentConference();
  const [cards, setCards] = useState(SESSIONS);
  const columns: KanbanColumn[] = [
    { id: "unplaced", title: "Accepted, not placed", tone: 5 },
    { id: "day1", title: c ? `Day 1 · ${shortDate(c.starts)}` : "Day 1", tone: 1, limit: 5 },
    { id: "day2", title: c ? `Day 2 · ${shortDate(c.ends)}` : "Day 2", tone: 2, limit: 5, done: true },
  ];
  const placed = cards.filter((s) => s.column !== "unplaced");
  const papers = placed.reduce((a, s) => a + s.papers, 0);
  const left = cards.filter((s) => s.column === "unplaced").reduce((a, s) => a + s.papers, 0);
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-3">
        <span>
          <span className="num font-semibold text-ink">{placed.length}</span> sessions placed
        </span>
        <span>
          <span className="num font-semibold text-ink">{papers}</span> papers in the programme
        </span>
        <span className={cn(left ? "text-warn" : "text-ok")}>
          <span className="num font-semibold">{left}</span> still to place
        </span>
        <AsyncButton
          run={async () => {
            await wait(900);
            toast.success("Programme published", { description: "Sample: the site would show it now. Nothing was published." });
          }}
          labels={{ idle: "Publish programme", pending: "Publishing", success: "Published" }}
          className="ml-auto"
        />
      </div>
      <div className="min-w-0">
        <KanbanBoard<Session>
          columns={columns}
          cards={cards}
          onCardsChange={setCards}
          renderCard={(s) => (
            <div className="flex gap-2.5">
              <span className="mt-0.5 h-8 w-1 shrink-0 rounded-full" style={{ background: `var(--chart-${s.tone})` }} />
              <div className="min-w-0">
                <p className="truncate text-[13px] font-medium text-ink">{s.title}</p>
                <p className="truncate text-xs text-ink-3">
                  {s.papers ? `${s.papers} ${s.papers === 1 ? "paper" : "papers"}` : "No papers"}
                  {s.chair ? ` · chair ${s.chair}` : " · no chair yet"}
                </p>
              </div>
            </div>
          )}
          cardLabel={(s) => s.title}
          value={(s) => s.papers}
          onAdd={(col, title) => ({ id: `s${Date.now()}`, column: col.id, title, papers: 0, tone: 3 })}
          addLabel="session"
          label="Programme"
        />
      </div>
      <p className="text-[11px] text-ink-3">Drag a session into a day. A full day turns amber and says so. Sample sessions.</p>
    </section>
  );
}
