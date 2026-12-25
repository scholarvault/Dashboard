/**
 * The researcher's Inbox on real data: conference_notifications (GET /api/me/notifications) as the designed
 * Inbox's own Notice shape. Read state is the server's (POST /api/me/notifications/read); Done and Snooze have no
 * column in production, so they are kept on this device, by notice id.
 */
import { useMemo, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNotificationFeed, usePost, type FeedItem } from "@/app/api";
import { dashboardHref, noticeAudience } from "@/app/flow/FlowLayer";
import type { Notice, NoticeKind, NoticeSource } from "@/app/flow/store";

type Local = { done: string[]; snoozed: Record<string, string>; unread: string[] };
const KEY = "sv:inbox-real:v1";
const listeners = new Set<() => void>();
let local: Local = load();
function load(): Local {
  try {
    return { done: [], snoozed: {}, unread: [], ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Local>) };
  } catch {
    return { done: [], snoozed: {}, unread: [] };
  }
}
function commit(next: Local) {
  local = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* private mode */
  }
  listeners.forEach((l) => l());
}
const useLocal = () => useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => local, () => local);

function kindOf(t: string): NoticeKind {
  if (/credential|certificate/.test(t)) return "certificate";
  if (/payment|registration|refund|invoice|billing_checkout_recovery/.test(t)) return "payment";
  if (/^review|reviewer/.test(t)) return "review";
  if (/submission|revision|abstract|decision|screening|paper/.test(t)) return "paper";
  if (/deadline|cfp|closing|saved_call/.test(t)) return "deadline";
  if (/check|audit|verification/.test(t)) return "check";
  if (/usage|credit|plan|referral|billing|maintenance|policy|platform|welcome/.test(t)) return "platform";
  return "conference";
}
const ACTION = /revision_requested|changes_requested|payment_required|payment_failed|billing_checkout_recovery|review_assigned|reviewer_invit|abstract_draft_saved|registration_pending|usage_reset|correction/;

function sourceOf(n: FeedItem): NoticeSource {
  if (n.notification_type === "abstract_draft_saved" || kindOf(n.notification_type) === "check") return "system";
  if (!n.edition) return "scholarvault";
  return "organizer";
}

/** One notification as the designed Notice. */
export function toNotice(n: FeedItem, l: Local): Notice {
  const kind = kindOf(n.notification_type);
  const credential = n.action_url?.match(/\/credentials\/([\w-]+)/)?.[1];
  const paper = `${n.title} ${n.body ?? ""}`.match(/\bSV-[A-Z0-9]+-\d{6}-[A-Z0-9]+\b/)?.[0];
  const snoozed = l.snoozed[n.id];
  return {
    id: n.id,
    side: "author",
    kind,
    source: sourceOf(n),
    // Waiting on you: an asking type, unless it is a month old and already read (a lapsed offer, an old reminder).
    action: ACTION.test(n.notification_type) && (!n.read_at || Date.now() - Date.parse(n.created_at) < 30 * 86_400_000),
    ref: kind === "certificate" ? credential : paper,
    title: n.title,
    body: n.body ?? undefined,
    at: n.created_at,
    read: Boolean(n.read_at) && !l.unread.includes(n.id),
    archived: l.done.includes(n.id),
    snoozed,
    href: dashboardHref(n.action_url),
    from: n.edition ? n.edition.short_name ?? n.edition.name : undefined,
  };
}

/** The Inbox's notices and its four actions, on real data. */
export function useRealInbox() {
  const feed = useNotificationFeed();
  const post = usePost();
  const qc = useQueryClient();
  const l = useLocal();
  const notices = useMemo(() => feed.items.filter((n) => noticeAudience(n.notification_type) !== "organizer").map((n) => toNotice(n, l)), [feed.items, l]);
  return {
    live: feed.live,
    loading: feed.isLoading,
    notices,
    setRead: (ids: string[], read: boolean) => {
      if (read) {
        commit({ ...local, unread: local.unread.filter((x) => !ids.includes(x)) });
        const fresh = ids.filter((id) => feed.items.find((n) => n.id === id && !n.read_at));
        if (fresh.length) void post("/me/notifications/read", { ids: fresh }).then(() => qc.invalidateQueries({ queryKey: ["me-notifications"] }), () => undefined);
      } else commit({ ...local, unread: [...new Set([...local.unread, ...ids])] });
    },
    markDone: (ids: string[]) => {
      commit({ ...local, done: [...new Set([...local.done, ...ids])].slice(-500) });
      const fresh = ids.filter((id) => feed.items.find((n) => n.id === id && !n.read_at));
      if (fresh.length) void post("/me/notifications/read", { ids: fresh }).then(() => qc.invalidateQueries({ queryKey: ["me-notifications"] }), () => undefined);
    },
    restore: (ids: string[]) => {
      const snoozed = { ...local.snoozed };
      ids.forEach((id) => delete snoozed[id]);
      commit({ ...local, done: local.done.filter((x) => !ids.includes(x)), snoozed });
    },
    snooze: (ids: string[], until: string) => commit({ ...local, snoozed: { ...local.snoozed, ...Object.fromEntries(ids.map((id) => [id, until])) } }),
  };
}
