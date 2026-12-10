/**
 * Where the sample round trip reaches people: the bell's inbox in the top bar
 * (Hairline NotificationInbox) and a toast for each new notice (Hairline toast
 * stack, which fans out on hover like bencho's), with the "chime" cue if
 * sounds are on. Authors see the author side, organizers the organizer side.
 */
import { useEffect, useMemo } from "react";
import { useNavigate } from "@tanstack/react-router";
import { NotificationInbox, type InboxItem } from "@/components/hairline/notification-inbox";
import { toast, Toaster } from "@/components/hairline/toast-stack";
import { archive, markShown, setRead, useFlow, type Side } from "./store";
import { cue } from "./sound";
import { useDemo } from "@/app/demo";

/** Fresh enough to toast: older notices only wait in the inbox. */
const FRESH_MS = 2 * 60_000;

export function FlowBell({ side, className }: { side: Side; className?: string }) {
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
