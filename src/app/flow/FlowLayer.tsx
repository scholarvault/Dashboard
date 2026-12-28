/**
 * Where the sample round trip reaches people: the bell's inbox in the top bar
 * (Hairline NotificationInbox) and a toast for each new notice (Hairline toast
 * stack, which fans out on hover like bencho's), with the "chime" cue if
 * sounds are on. Authors see the author side, organizers the organizer side.
 */
import { useFestival,useFestivalPreview,useLocalDay } from "@/components/fx/festival-calendar";
import { useFestiveSwitch } from "@/components/fx/festive";
import { useState } from "react";
import { onArrival,showSystem } from "@/app/install/permissions";
import { useEffect, useMemo, useRef } from "react";
import { useNavigate } from "@tanstack/react-router";
import { NotificationInbox, type InboxItem } from "@/components/hairline/notification-inbox";
import { toast, Toaster } from "@/components/hairline/toast-stack";
import { archive, markShown, setRead, useFlow, type Side } from "./store";
import { cue } from "./sound";
import { useDemo } from "@/app/demo";
import { useNotificationFeed, usePost } from "@/app/api";
import { burst } from "@/components/fx/festive";
import { useQueryClient } from "@tanstack/react-query";

/** Fresh enough to toast: older notices only wait in the inbox. */
const FRESH_MS = 2 * 60_000;

/** Production's links point at its own dashboard; these are the same places here. */
export function dashboardHref(url: string | null): string | undefined {
  if (!url) return undefined;
  if (url.startsWith("/dashboard/reviewer")) return "/review/assignments";
  if (url.startsWith("/dashboard/conferences/") || url.startsWith("/conference/")) return "/research/papers";
  if (url.startsWith("/dashboard/credentials") || url.includes("/certificates")) return "/research/certificates";
  if (url.startsWith("/dashboard")) return "/research/home";
  return url;
}

/** Good news worth a small celebration. */
const GOOD = /submission_accepted|registration_confirmed|payment_confirmed|credential_issued|credential_reissued|referral_reward|revision_received/;

/** Organizer notices go to the organizer's bell; everything else to the author's. */
const ORGANIZER_TYPES = /^organizer_|review_submitted|role_application|inbound_lead/;
/** Reviewer notices go to the reviewer's bell. */
const REVIEWER_TYPES = /^review_(assigned|revision_ready)|^reviewer_/;
type BellKind = "organizer" | "author" | "reviewer";
export const noticeAudience = (t: string): BellKind => (ORGANIZER_TYPES.test(t) ? "organizer" : REVIEWER_TYPES.test(t) ? "reviewer" : "author");

export function FlowBell({ side, className, reviewer = false }: { side: Side; className?: string; reviewer?: boolean }) {
  const [demo] = useDemo();
  if (!demo) return <RealBell kind={reviewer ? "reviewer" : side === "organizer" ? "organizer" : "author"} className={className} />;
  return <SampleBell side={side} className={className} />;
}

/** The bell on real data: conference_notifications for this account, marked read on the server. */
function RealBell({ kind, className }: { kind: BellKind; className?: string }) {
  const feed = useNotificationFeed();
  const day=useLocalDay(), festival=useFestival(), preview=useFestivalPreview(), festive=useFestiveSwitch();
  const [read,setGreetingRead]=useState(false);
  const greeting=festive && !preview && festival?.key==="newyear-2027" && day>="2027-01-01" && day<="2027-01-03";
  const id="sv:newyear:2027", title="Happy New Year 2027", body="Wishing you a year of discovery and collaboration from ScholarVault.";
  useEffect(()=>{
    if(!greeting)return;
    try{
      setGreetingRead(localStorage.getItem(id+":read")==="1");
      if(localStorage.getItem(id))return;
      localStorage.setItem(id,"1");
      if(document.hidden)void showSystem(title,body,"/research").catch(()=>undefined);
      else toast.success(title,{description:body});
    }catch{/* The bell still works in private mode. */}
  },[greeting]);
  const post = usePost();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const items: InboxItem[] = useMemo(
    () =>
      feed.items
        .filter((n) => noticeAudience(n.notification_type) === kind)
        .map((n) => ({ id: n.id, title: n.title, body: n.body ?? "", at: n.created_at, read: Boolean(n.read_at), href: dashboardHref(n.action_url), actor: n.edition ? { name: n.edition.short_name ?? n.edition.name } : undefined })),
    [feed.items, kind],
  );
  // Good news gets a moment: confetti (balloons for a certificate) and a toast, once per notice, this device.
  useEffect(() => {
    let seen: string[] = [];
    try {
      seen = JSON.parse(localStorage.getItem("sv:celebrated:v1") ?? "[]");
    } catch {
      /* private mode */
    }
    const fresh = feed.items.find((n) => !n.read_at && GOOD.test(n.notification_type) && !seen.includes(n.id) && Date.now() - Date.parse(n.created_at) < 3 * 86_400_000);
    if (!fresh) return;
    try {
      localStorage.setItem("sv:celebrated:v1", JSON.stringify([...seen, fresh.id].slice(-200)));
    } catch {
      /* private mode */
    }
    burst(/credential/.test(fresh.notification_type) ? "balloons" : "confetti");
    toast.success(fresh.title, { description: fresh.body ?? undefined });
  }, [feed.items]);
  // Arrivals (16 Dec 2026): the first load only sets the baseline; anything newer after that gets a sound, a haptic
  // and (in the background) a system notification. The unread count always goes on the app icon's badge.
  const baseline = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (feed.isLoading) return;
    const mine = feed.items.filter((n) => noticeAudience(n.notification_type) === kind);
    const unread = mine.filter((n) => !n.read_at);
    const newest = [...mine].sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    if (baseline.current === undefined) {
      baseline.current = newest?.created_at ?? null;
      onArrival(unread.length);
      return;
    }
    const since = baseline.current;
    const fresh = unread.filter((n) => !since || n.created_at > since).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    if (newest) baseline.current = newest.created_at;
    onArrival(unread.length, fresh ? { title: fresh.title, body: fresh.body ?? undefined, url: dashboardHref(fresh.action_url) ?? undefined } : undefined);
  }, [feed.items, feed.isLoading, kind]);
  const markRead = async (ids: string[]) => {
    if(ids.includes(id)){
      setGreetingRead(true);
      try{localStorage.setItem(id+":read","1")}catch{/* session only */}
      ids=ids.filter(x=>x!==id);
      if(!ids.length)return;
    }
    await post("/me/notifications/read", { ids }).catch(() => undefined);
    await qc.invalidateQueries({ queryKey: ["me-notifications"] });
  };
  return (
    <NotificationInbox
      className={className}
      value={greeting?[{id,title,body,at:new Date(2027,0,1).toISOString(),read},...items]:items}
      onRead={(ids, read) => (read ? void markRead(ids) : undefined)}
      onArchive={(ids) => void markRead(ids)}
      onOpen={(item) => item.href && navigate({ to: item.href })}
      label={kind === "organizer" ? "Organizer inbox" : kind === "reviewer" ? "Reviewer inbox" : "Your inbox"}
    />
  );
}

function SampleBell({ side, className }: { side: Side; className?: string }) {
  const flow = useFlow();
  const [demo] = useDemo();
  const navigate = useNavigate();
  // The inbox is sample notices: with demo data off it is empty, like the rest.
  // Newest first, always: the inbox starts a day heading whenever the day changes, so out-of-order notices gave two
  // "Yesterday" headings with the same key, and React left them behind on an emptied list.
  const items: InboxItem[] = useMemo(
    () =>
      (demo ? flow.inbox : [])
        .filter((n) => n.side === side && !n.archived && !(n.snoozed && new Date(n.snoozed).getTime() > Date.now()))
        .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
        .map((n) => ({ id: n.id, title: n.title, body: n.body, at: n.at, read: n.read, href: n.href, actor: n.from ? { name: n.from } : undefined })),
    [flow.inbox, side, demo],
  );
  return (
    <NotificationInbox
      className={className}
      value={items}
      // Passing these is what turns on "Mark all read" and each row's archive (Done) button. They save to the store,
      // which feeds `value`, so the list updates from there. Archived notices stay in the Inbox page's Done view.
      onRead={(ids, read) => setRead(ids, read)}
      onArchive={(ids) => archive(ids)}
      onOpen={(item) => item.href && navigate({ to: item.href })}
      label={side === "organizer" ? "Organizer inbox" : "Your inbox"}
    />
  );
}

/** Toasts new notices for this side, once across tabs. Renders the toaster. */
export function FlowToasts({ side, dock = false }: { side: Side; dock?: boolean }) {
  const flow = useFlow();
  const [demo] = useDemo();
  const navigate = useNavigate();
  useEffect(() => {
    if (!demo) return;
    const fresh = flow.inbox.filter((n) => n.side === side && !n.shown && !n.read && Date.now() - new Date(n.at).getTime() < FRESH_MS);
    if (!fresh.length) return;
    markShown(fresh.map((n) => n.id));
    fresh
      .slice(0, 3)
      .reverse()
      .forEach((n) =>
        toast.info(n.title, {
          description: n.body,
          duration: 7000,
          action: n.href ? { label: "Open", onClick: () => (setRead([n.id], true), navigate({ to: n.href! })) } : undefined,
        }),
      );
    cue("chime");
  }, [flow.inbox, side, navigate, demo]);
  return <Toaster position="bottom-right" hotkey="" className={dock ? "max-md:!bottom-[calc(max(env(safe-area-inset-bottom),14px)+72px)]" : ""} />;
}
