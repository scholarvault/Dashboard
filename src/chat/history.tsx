/**
 * Chat history and continuity (13 Dec 2026).
 *
 *   The open conversation's id is kept on this device (`sv:chat:open`), so leaving Ask and coming back resumes it.
 *   Every conversation is also kept on this device (`sv:chat:threads:v1`, the last 30), so it reopens at once and works
 *   for people who turned chat saving off in Settings → Privacy. With saving on, the server has them too
 *   (GET /api/chat/threads, /api/chat/threads/:id from ai_chat_threads + ai_chat_turns), so History follows the
 *   account to other devices. Delete hides a conversation (hidden = true), with Undo.
 *
 * UI: `ChatBar` (History and New chat above the thread, in the Ask page and the board's assistant alike) and
 * `HistorySheet` (coss Sheet: from the right on wide screens, from the bottom on phones; rows grouped by day, a
 * hover/tap delete, Hairline toast with Undo).
 */
import { useEffect, useMemo, useState } from "react";
import { History, MessageSquarePlus, Trash2 } from "lucide-react";
import { Sheet, SheetPopup, SheetHeader, SheetTitle, SheetDescription, SheetPanel } from "@/components/ui/sheet";
import { toast } from "@/components/hairline/toast-stack";
import { useTokenGetter } from "@/app/api";
import { cn } from "@/lib/utils";

const OPEN = "sv:chat:open";
const LOCAL = "sv:chat:threads:v1";

export type StoredTurn = { id: number; prompt: string; started: number; files?: string[]; free?: boolean; live: Record<string, unknown> };
export type LocalThread = { id: string; title: string; mode: string; updatedAt: string; turns: StoredTurn[]; local?: boolean };
export type ThreadSummary = { id: string; title: string; mode: string; updatedAt: string; where: "account" | "device" };

const MODE_LABEL: Record<string, string> = { ask: "Ask", review: "Literature review", cite: "Citations", venue: "Venue", integrity: "Integrity", widget_about: "About a widget" };

export const newThreadId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `t-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

export function openThreadId(): string | null {
  try {
    return localStorage.getItem(OPEN);
  } catch {
    return null;
  }
}
export function setOpenThread(id: string | null) {
  try {
    if (id) localStorage.setItem(OPEN, id);
    else localStorage.removeItem(OPEN);
  } catch {
    /* private mode */
  }
}

function readLocal(): LocalThread[] {
  try {
    const v = JSON.parse(localStorage.getItem(LOCAL) ?? "[]") as LocalThread[];
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
function writeLocal(list: LocalThread[]) {
  try {
    localStorage.setItem(LOCAL, JSON.stringify(list.slice(0, 30)));
  } catch {
    // Full: drop the oldest half and try once more.
    try {
      localStorage.setItem(LOCAL, JSON.stringify(list.slice(0, 12)));
    } catch {
      /* give up quietly; the server copy still exists when saving is on */
    }
  }
}

export function localThread(id: string): LocalThread | null {
  return readLocal().find((t) => t.id === id) ?? null;
}

/** Keeps a finished conversation on this device. Long card payloads are dropped past the newest ten turns. */
export function saveLocalThread(t: LocalThread) {
  const turns = t.turns.map((x, i, all) => (i < all.length - 10 ? { ...x, live: { ...x.live, cards: [] } } : x));
  writeLocal([{ ...t, turns }, ...readLocal().filter((x) => x.id !== t.id)]);
}
function dropLocal(id: string) {
  writeLocal(readLocal().filter((x) => x.id !== id));
}

type ServerTurn = { id: string; mode: string; prompt: string; answer: string; tools: { name: string; result: string }[]; cards: { kind: string; data: unknown }[]; missing: string | null; credits: number; at: string };

/** One conversation from the account, shaped as the chat's own turns. */
export async function fetchThread(id: string, token: string | null): Promise<LocalThread | null> {
  const r = await fetch(`/api/chat/threads/${encodeURIComponent(id)}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} }).catch(() => null);
  if (!r?.ok) return null;
  const j = (await r.json().catch(() => null)) as { thread?: { id: string; title: string; mode: string; updatedAt: string }; turns?: ServerTurn[] } | null;
  if (!j?.thread) return null;
  return {
    id: j.thread.id,
    title: j.thread.title,
    mode: j.thread.mode,
    updatedAt: j.thread.updatedAt,
    turns: (j.turns ?? []).map((t, i) => ({
      id: Date.parse(t.at) + i,
      prompt: t.prompt,
      started: Date.parse(t.at),
      free: t.mode === "widget_about" || t.credits === 0,
      live: {
        text: t.answer,
        reasoning: "",
        tools: (t.tools ?? []).map((x) => ({ name: x.name, status: "done", detail: x.result })),
        cards: t.cards ?? [],
        cost: t.credits,
        turnId: t.id,
        empty: t.missing ?? null,
      },
    })),
  };
}

function dayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const diff = Math.floor((new Date(today.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86_400_000);
  if (diff <= 0) return "Today";
  if (diff === 1) return "Yesterday";
  if (diff < 7) return "This week";
  return d.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
}

/** Above the thread: History on the left, New chat on the right. Quiet until there is something to act on. */
export function ChatBar({ hasTurns, onNew, onHistory, compact }: { hasTurns: boolean; onNew: () => void; onHistory: () => void; compact?: boolean }) {
  return (
    <div className={cn("mx-auto flex w-full max-w-3xl items-center gap-1 pb-1 pt-1.5", compact ? "px-3" : "px-1")}>
      <button type="button" onClick={onHistory} className="tap relative inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[12.5px] font-medium text-ink-2 transition-colors hover:bg-sunken hover:text-ink pointer-coarse:h-10">
        <History className="size-4" /> History
      </button>
      <button
        type="button"
        onClick={onNew}
        disabled={!hasTurns}
        className="tap relative ml-auto inline-flex h-8 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-[12.5px] font-medium text-ink shadow-card transition-[opacity,border-color] hover:border-line-strong disabled:opacity-0 pointer-coarse:h-10"
      >
        <MessageSquarePlus className="size-4" /> New chat
      </button>
    </div>
  );
}

export function HistorySheet({ open, onOpenChange, current, onPick, onDeleted }: { open: boolean; onOpenChange: (o: boolean) => void; current: string | null; onPick: (id: string) => void; onDeleted: (id: string) => void }) {
  const getToken = useTokenGetter();
  const [server, setServer] = useState<ThreadSummary[] | null>(null);
  const [saving, setSaving] = useState(true);
  const [gone, setGone] = useState<Set<string>>(new Set());
  const [phone, setPhone] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 639px)").matches);

  useEffect(() => {
    if (!open) return;
    setPhone(window.matchMedia("(max-width: 639px)").matches);
    let live = true;
    void (async () => {
      const t = await getToken();
      const r = await fetch("/api/chat/threads", { headers: t ? { Authorization: `Bearer ${t}` } : {} }).catch(() => null);
      const j = r?.ok ? ((await r.json().catch(() => null)) as { threads?: ThreadSummary[]; saving?: boolean } | null) : null;
      if (!live) return;
      setServer((j?.threads ?? []).map((x) => ({ ...x, where: "account" as const })));
      setSaving(j?.saving !== false);
    })();
    return () => {
      live = false;
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const list = useMemo(() => {
    const byId = new Map<string, ThreadSummary>();
    for (const t of server ?? []) byId.set(t.id, t);
    for (const t of readLocal()) if (!byId.has(t.id) && t.turns.length) byId.set(t.id, { id: t.id, title: t.title, mode: t.mode, updatedAt: t.updatedAt, where: "device" });
    return [...byId.values()].filter((t) => !gone.has(t.id)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [server, gone, open]); // eslint-disable-line react-hooks/exhaustive-deps

  const groups = useMemo(() => {
    const out: { label: string; items: ThreadSummary[] }[] = [];
    for (const t of list) {
      const label = dayLabel(t.updatedAt);
      const g = out.find((x) => x.label === label);
      if (g) g.items.push(t);
      else out.push({ label, items: [t] });
    }
    return out;
  }, [list]);

  const remove = async (t: ThreadSummary) => {
    setGone((g) => new Set(g).add(t.id));
    const keep = localThread(t.id);
    dropLocal(t.id);
    onDeleted(t.id);
    const token = await getToken();
    const auth = token ? { Authorization: `Bearer ${token}` } : undefined;
    if (t.where === "account") await fetch(`/api/chat/threads/${encodeURIComponent(t.id)}`, { method: "DELETE", headers: auth }).catch(() => null);
    toast("Conversation deleted", {
      description: t.title.slice(0, 60),
      action: {
        label: "Undo",
        onClick: () => {
          if (keep) saveLocalThread(keep);
          if (t.where === "account") void fetch(`/api/chat/threads/${encodeURIComponent(t.id)}/restore`, { method: "POST", headers: auth });
          setGone((g) => {
            const n = new Set(g);
            n.delete(t.id);
            return n;
          });
        },
      },
    });
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetPopup side={phone ? "bottom" : "right"} className={cn(phone ? "max-h-[80dvh]" : "w-[380px] max-w-[92vw]")}>
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            <History className="size-4" /> History
          </SheetTitle>
          <SheetDescription>{saving ? "Your conversations, newest first. They follow your account." : "Kept on this device only, because chat saving is off in Settings → Privacy."}</SheetDescription>
        </SheetHeader>
        <SheetPanel className="flex flex-col gap-4 pb-6">
          {server === null && !list.length ? (
            <div className="flex flex-col gap-2">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-12 animate-pulse rounded-xl bg-sunken/70" />
              ))}
            </div>
          ) : !list.length ? (
            <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-[12.5px] text-ink-3">No conversations yet. Ask something and it shows up here.</p>
          ) : (
            groups.map((g) => (
              <section key={g.label} aria-label={g.label}>
                <p className="mb-1.5 px-1 text-[11px] font-medium text-ink-3">{g.label}</p>
                <ul className="overflow-hidden rounded-2xl border border-line bg-surface">
                  {g.items.map((t) => (
                    <li key={t.id} className={cn("group relative flex items-center border-t border-line first:border-t-0", t.id === current && "bg-brand-wash/40")}>
                      <button
                        type="button"
                        onClick={() => (onPick(t.id), onOpenChange(false))}
                        className={cn("flex min-w-0 flex-1 flex-col gap-0.5 px-3.5 py-2.5 text-left transition-colors hover:bg-sunken/50 pointer-coarse:min-h-14")}
                      >
                        <span className="line-clamp-1 text-[13px] font-medium text-ink">{t.title || "Untitled"}</span>
                        <span className="flex items-center gap-1.5 text-[11px] text-ink-3">
                          {new Date(t.updatedAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                          <span className="text-line-strong">·</span>
                          {MODE_LABEL[t.mode] ?? t.mode}
                          {t.where === "device" && (
                            <>
                              <span className="text-line-strong">·</span> This device
                            </>
                          )}
                          {t.id === current && (
                            <>
                              <span className="text-line-strong">·</span> <span className="font-medium text-brand-ink">Open</span>
                            </>
                          )}
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete "${t.title}"`}
                        onClick={() => void remove(t)}
                        className="tap relative mr-2 grid size-8 shrink-0 place-items-center rounded-full text-ink-3 opacity-0 transition-opacity hover:bg-sunken hover:text-bad focus-visible:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100"
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </SheetPanel>
      </SheetPopup>
    </Sheet>
  );
}

