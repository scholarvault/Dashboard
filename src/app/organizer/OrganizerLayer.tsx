/**
 * The organizer's overlays, mounted once by the workspace:
 *
 *   switcher   "ICDS 2027 ▾": every conference, by Active, Drafts and
 *              Completed, plus New conference and Overview. Opened from the
 *              sidebar row, the page header crumb and Ctrl+K's Conferences.
 *   search     Ctrl+K. Finds a conference, page or paper, and answers the
 *              questions organizers ask ("how many papers are waiting?",
 *              "what was the last request?") from their own data. No AI
 *              chat: the answers are counted, not written.
 *   new        A one-minute New conference: name, short name, mode and
 *              dates. It's made as a draft; its Home lists the rest.
 *
 * Built from Hairline: CommandPalette (both palettes), Input, RadioGroup
 * (cards), DatePicker, StatusButton; coss Dialog (a bottom sheet on phones).
 */
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowRight, CalendarPlus, CircleHelp, FileText, LayoutDashboard, Plus, Repeat2 } from "lucide-react";
import { WorkspaceSearch } from "../WorkspaceSearch";
import { useOrgQuery } from "../real/organizer";
import { CommandPalette, type CommandItem } from "@/components/hairline/command-palette";
import { DatePicker } from "@/components/hairline/date-picker";
import { Input } from "@/components/hairline/input";
import { RadioGroup } from "@/components/hairline/radio-group";
import { StatusButton } from "@/components/hairline/status-button";
import { toast } from "@/components/hairline/toast-stack";
import { conferenceRevenueByCurrency, formatConferenceRevenue } from "@/lib/conference-registration-metrics";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogDescription, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "@/components/ui/dialog";
import { useDemo } from "@/app/demo";
import { useFlow } from "@/app/flow/store";
import { findPaper, SAMPLE_REFERENCES } from "@/app/public/records";
import { navFor } from "@/shell/nav";
import {
  countdown,
  createConference,
  daysUntil,
  MODE_LABEL,
  openConference,
  PHASE_LABEL,
  shortDate,
  useConferences,
  useCurrentConference,
  type Conference,
  type Mode,
} from "./conferences";
import { ConferenceTile, openNewConference, setUi as set, useUi, type Prefill } from "./ui";
import { useIsAdmin, usePost } from "@/app/api";
import { useQueryClient } from "@tanstack/react-query";

/* ── the layer ───────────────────────────────────────────── */

export function OrganizerLayer() {
  const state = useUi();
  const navigate = useNavigate();
  const all = useConferences();
  const current = useCurrentConference();
  const flow = useFlow();
  const [demo] = useDemo();
  const admin = useIsAdmin();
  const go = (page: string) => (page === "overview" ? navigate({ to: "/$space", params: { space: "organize" } }) : navigate({ to: "/$space/$page", params: { space: "organize", page } }));
  const enter = (c: Conference, page = "home") => (openConference(c.id), go(page));

  // The sidebar's search row and the dock's Search say "open"; Ctrl+K is the palette's own.
  const switcherItems = useMemo<CommandItem[]>(() => {
    const row = (c: Conference, group: string): CommandItem => ({
      id: `conf-${c.id}`,
      label: c.short,
      wrapDetails: true,
      group,
      icon: <ConferenceTile c={c} />,
      description: `${c.name && c.name !== c.short ? c.name + " · " : ""}${PHASE_LABEL[c.phase]} · ${countdown(c)}${c.id === current?.id ? " · open now" : ""}`,
      keywords: [c.name, c.seriesName, c.series],
      onSelect: () => enter(c),
    });
    return [
      ...all.filter((c) => c.phase !== "draft" && c.phase !== "completed").map((c) => row(c, "Active")),
      ...all.filter((c) => c.phase === "draft").map((c) => row(c, "Drafts")),
      ...all.filter((c) => c.phase === "completed").map((c) => row(c, "Completed")),
      { id: "new", label: "New conference", group: "More", icon: <Plus className="size-4" />, description: "About a minute; the rest can wait", onSelect: () => openNewConference() },
      { id: "overview", label: "Overview of every conference", group: "More", icon: <LayoutDashboard className="size-4" />, onSelect: () => go("overview") },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, current?.id]);

  // Read the same permitted, current-edition list as Abstracts, only while searching.
  const records = useOrgQuery<{ submissions: { id: string; title?: string; submission_number?: string; withdrawn_at?: string }[] }>(
    "org-submissions", state.search ? (slug) => `/conferences/organizer/${slug}/submissions` : null,
  );
  const searchItems = useMemo<CommandItem[]>(() => {
    const items: CommandItem[] = [];
    const active = all.filter((c) => c.phase !== "completed" && c.phase !== "draft");
    // Answers: counted from the organizer's data, never written by a model.
    if (current) {
      const n = current.numbers;
      if (current.phase !== "completed") {
        items.push(
          { id: "a-screen", group: "Answers", icon: <CircleHelp className="size-4" />, label: `${current.needs.toScreen} papers wait for screening in ${current.short}`, description: "Open Screening", keywords: ["how many papers are waiting", "papers to screen", "pending screening", "new papers"], onSelect: () => go("screening") },
          { id: "a-review", group: "Answers", icon: <CircleHelp className="size-4" />, label: `${n.inReview} in review, ${current.needs.overdueReviews} reviews overdue`, description: `${current.short} · open Reviewers`, keywords: ["how many in review", "overdue reviews", "late reviewers"], onSelect: () => go("reviewers") },
        );
      }
      items.push(
        { id: "a-paid", group: "Answers", icon: <CircleHelp className="size-4" />, label: `${n.awaitingPayment ?? 0} awaiting payment in ${current.short}`, description: `${n.registered} confirmed · open Registrations`, keywords: ["who hasn't paid", "unpaid registrations", "payments pending", "who has not paid yet"], onSelect: () => go("registrations") },
      );
    }
    const counts = { active: active.length, drafts: all.filter((c) => c.phase === "draft").length, done: all.filter((c) => c.phase === "completed").length };
    items.push({ id: "a-confs", group: "Answers", icon: <CircleHelp className="size-4" />, label: `${all.length} conferences: ${counts.active} active, ${counts.drafts} draft, ${counts.done} completed`, description: "Open Overview", keywords: ["how many conferences", "my conferences", "all conferences"], onSelect: () => go("overview") });
    const last = demo ? flow.inbox.filter((x) => x.side === "organizer").sort((a, b) => +new Date(b.at) - +new Date(a.at))[0] : undefined;
    if (last) items.push({ id: "a-last", group: "Answers", icon: <CircleHelp className="size-4" />, label: `Latest: ${last.title}`, description: `${new Date(last.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}${last.from ? ` · ${last.from}` : ""}`, keywords: ["what is the last request", "latest request", "newest", "last message"], onSelect: () => (last.href ? navigate({ to: last.href }) : go("inbox")) });
    const next = active
      .flatMap((c) => c.dates.map((d) => ({ c, d, in: daysUntil(d.at) })))
      .filter((x) => x.in >= 0)
      .sort((a, b) => a.in - b.in)[0];
    if (next) items.push({ id: "a-next", group: "Answers", icon: <CircleHelp className="size-4" />, label: `Next date: ${next.d.label}, ${next.c.short}`, description: `${shortDate(next.d.at)} · ${next.in === 0 ? "today" : next.in === 1 ? "tomorrow" : `in ${next.in} days`}`, keywords: ["next deadline", "when does it close", "what is due", "upcoming dates"], onSelect: () => enter(next.c) });
    const revenue: Record<string, number> = {};
    for (const c of active) {
      for (const [currency, value] of Object.entries(conferenceRevenueByCurrency(c.numbers))) {
        revenue[currency] = Math.round(((revenue[currency] ?? 0) + value) * 100) / 100;
      }
    }
    if (Object.values(revenue).some(v => v > 0)) items.push({ id: "a-rev", group: "Answers", icon: <CircleHelp className="size-4" />, label: `${formatConferenceRevenue(revenue)} collected across active conferences`, description: active.map((c) => `${c.short} ${formatConferenceRevenue(conferenceRevenueByCurrency(c.numbers))}`).join(" · "), keywords: ["revenue", "how much money", "collected", "income"], onSelect: () => go("registrations") });

    // Conferences, then this conference's pages, then papers.
    all.forEach((c) => items.push({ id: `c-${c.id}`, group: "Conferences", label: c.short, icon: <ConferenceTile c={c} />, description: `${PHASE_LABEL[c.phase]} · ${countdown(c)}`, keywords: [c.name, c.seriesName], onSelect: () => enter(c) }));
    navFor("organizer", { conference: current, admin: admin === true })
      .flatMap((s) => s.items)
      .flatMap((i) => (i.items?.length ? i.items : [i]))
      .forEach((i) => items.push({ id: `p-${i.id}`, group: current ? `Go to · ${current.short}` : "Go to", label: i.label, icon: i.icon ? <i.icon className="size-4" /> : <ArrowRight className="size-4" />, onSelect: () => (i.id === "new-conference" ? openNewConference() : go(i.id)) }));
    if (state.search && !demo && current?.live) {
      for (const paper of records.data?.submissions ?? []) {
        const reference = paper.submission_number;
        if (!reference || paper.withdrawn_at) continue;
        items.push({ id: "submission-" + paper.id, group: "Paper trackers", label: paper.title || reference,
          icon: <FileText className="size-4" />, description: reference, keywords: [reference, "abstract document paper tracker"],
          onSelect: () => { void navigate({ to: "/p/$reference", params: { reference } }); } });
      }
    }
    if (demo)
      SAMPLE_REFERENCES.map((r) => findPaper(r, true))
        .filter((p): p is NonNullable<typeof p> => Boolean(p))
        .forEach((p) => items.push({ id: `paper-${p.reference}`, group: "Papers", label: p.title, icon: <FileText className="size-4" />, description: `${p.reference} · ${p.track}`, keywords: [p.reference, ...p.authors.map((a) => a.name)], onSelect: () => navigate({ to: "/p/$reference", params: { reference: p.reference } }) }));
    items.push({ id: "new", group: "Actions", label: "New conference", icon: <CalendarPlus className="size-4" />, onSelect: () => openNewConference() });
    return items;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [all, current, flow.inbox, demo, admin, state.search, records.data]);

  return (
    <>
      <CommandPalette items={switcherItems} open={state.switcher} onOpenChange={(o) => set({ switcher: o })} hotkey="" showTrigger={false} placeholder="Find a conference…" />
      <WorkspaceSearch role="organizer" extra={searchItems} />
      <NewConference open={state.create !== false} prefill={state.create || null} onClose={() => set({ create: false })} onMade={() => go("home")} />
    </>
  );
}

/* ── New conference ──────────────────────────────────────── */

const SMALL = new Set(["on", "of", "and", "in", "for", "the", "&", "a"]);
/** "International Conference on Data Systems 2028" → "ICDS 2028". */
function suggestShort(name: string) {
  const year = name.match(/\b(20\d{2})\b/)?.[1];
  const words = name.replace(/\b20\d{2}\b/, "").split(/\s+/).filter((w) => w && !SMALL.has(w.toLowerCase()));
  const mark = words.length > 1 ? words.map((w) => w[0]).join("").toUpperCase() : (words[0] ?? "").slice(0, 8);
  return [mark, year].filter(Boolean).join(" ");
}

function NewConference({ open, prefill, onClose, onMade }: { open: boolean; prefill: Prefill | null; onClose: () => void; onMade: () => void }) {
  const all = useConferences();
  const [demo] = useDemo();
  const post = usePost();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [short, setShort] = useState("");
  const [shortEdited, setShortEdited] = useState(false);
  const [mode, setMode] = useState<Mode>("online");
  const [city, setCity] = useState("");
  const [starts, setStarts] = useState<string | null>(null);
  const [ends, setEnds] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [status, setStatus] = useState<"idle" | "pending" | "success" | "error">("idle");

  // Fresh each time it opens; filled in when it's "Run it again".
  useEffect(() => {
    if (!open) return;
    setName(prefill?.name ?? "");
    setShort(prefill?.short ?? "");
    setShortEdited(Boolean(prefill));
    setMode(prefill?.mode ?? "online");
    setCity(prefill?.city ?? "");
    setStarts(prefill?.starts || null);
    setEnds(prefill?.ends || null);
    setTried(false);
    setStatus("idle");
  }, [open, prefill]);

  const shortName = shortEdited ? short : suggestShort(name);
  const series = shortName.replace(/\s*\d{4}\s*$/, "").trim();
  const sameSeries = series ? all.filter((c) => c.series.toLowerCase() === series.toLowerCase()) : [];
  const errors = {
    name: !name.trim() ? "Give it the name people will see." : undefined,
    short: !shortName.trim() ? "A short name, such as ICDS 2028." : all.some((c) => c.short.toLowerCase() === shortName.trim().toLowerCase()) ? `You already have ${shortName.trim()}.` : undefined,
    starts: !starts ? "When does it start? You can change it later." : undefined,
    ends: starts && ends && ends < starts ? "Ends before it starts." : undefined,
  };
  const ok = !Object.values(errors).some(Boolean);

  const make = async () => {
    setTried(true);
    if (!ok || !starts) return;
    setStatus("pending");
    const input = { name, short: shortName, mode, city: mode === "online" ? undefined : city.trim() || undefined, starts, ends: ends ?? starts };
    let c: { short: string };
    if (demo) {
      await new Promise((r) => setTimeout(r, 450));
      c = createConference(input, all);
    } else {
      // A real draft edition in Supabase (worker: POST /organizer/editions): series, edition, you as chair.
      try {
        const made = await post<{ ok?: boolean; id?: string; error?: string }>("/organizer/editions", input);
        await queryClient.invalidateQueries({ queryKey: ["org-editions"] });
        if (made?.id) openConference(made.id);
        c = { short: shortName };
      } catch (err) {
        setStatus("idle");
        toast.error("The conference wasn't created", { description: err instanceof Error ? err.message : "Try again in a moment." });
        return;
      }
    }
    setStatus("success");
    window.setTimeout(() => {
      onClose();
      onMade();
      toast.success(`${c.short} is a draft`, { description: "Its Home lists the five steps left, in any order. Nothing is public yet." });
    }, 500);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <span className="mb-1 grid size-9 place-items-center rounded-lg bg-sunken text-ink-2">{prefill ? <Repeat2 className="size-4" /> : <CalendarPlus className="size-4" />}</span>
          <DialogTitle>{prefill ? "Run it again" : "New conference"}</DialogTitle>
          <DialogDescription>{prefill ? "Last year's name, mode and dates, a year on. Change what's different." : "Four things, about a minute. It stays a draft, not public, until you open the call."}</DialogDescription>
        </DialogHeader>
        <DialogPanel className="flex flex-col gap-4">
          <Input label="Conference name" placeholder="International Conference on Data Systems 2028" value={name} onValueChange={setName} error={tried ? errors.name : undefined} autoFocus />
          <Input
            label="Short name"
            placeholder="ICDS 2028"
            value={shortName}
            onValueChange={(v) => (setShort(v), setShortEdited(true))}
            error={tried || shortEdited ? errors.short : undefined}
            hint={series ? (sameSeries.length ? `Joins your ${series} series as edition ${Math.max(...sameSeries.map((c) => c.edition)) + 1}.` : `Starts a new series, ${series}. Next year's joins it.`) : "On the switcher, badges and certificate numbers."}
          />
          <RadioGroup
            label="How people attend"
            showLabel
            variant="cards"
            orientation="horizontal"
            value={mode}
            onValueChange={(v) => setMode(v as Mode)}
            options={(["online", "in-person", "hybrid"] as Mode[]).map((m) => ({ value: m, label: MODE_LABEL[m], description: m === "online" ? "Virtual stage" : m === "in-person" ? "One venue" : "Venue and stage" }))}
            className="[&_label]:min-w-0"
          />
          {mode !== "online" && <Input label="City" placeholder="Pune" value={city} onValueChange={setCity} hint="The venue can come later." />}
          <div className="grid gap-3 sm:grid-cols-2">
            <DatePicker label="Starts" value={starts} onValueChange={(v) => (setStarts(v), v && (!ends || ends < v) && setEnds(v))} error={tried ? errors.starts : undefined} />
            <DatePicker label="Ends" value={ends} onValueChange={setEnds} min={starts ?? undefined} error={errors.ends} hint="Same day for a one-day event." />
          </div>
        </DialogPanel>
        <DialogFooter>
          <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
          <StatusButton status={status} onClick={make} labels={{ idle: "Create draft", pending: "Creating", success: "Created", error: "Try again" }} />
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
