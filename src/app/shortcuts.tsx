/**
 * Keyboard shortcuts: the ones the app really has, nothing planned. Hairline Shortcut sheet,
 * as a dialog (account menu → Keyboard shortcuts, or "?" anywhere outside a text box) and
 * inline in Settings → Help. Add a row here only when its key works.
 */
import { useSyncExternalStore } from "react";
import { ShortcutSheet, type ShortcutGroup } from "@/components/hairline/shortcut-sheet";

export const SHORTCUTS: ShortcutGroup[] = [
  {
    title: "Anywhere",
    items: [
      { id: "keys", label: "Show keyboard shortcuts", keys: "?" },
      { id: "close", label: "Close a dialog, sheet or menu", keys: "escape" },
    ],
  },
  {
    title: "Organizer",
    items: [{ id: "search", label: "Search, or ask about your conference", keys: "mod+k" }],
  },
  {
    title: "Inbox",
    items: [
      { id: "next", label: "Next notification", keys: "j" },
      { id: "prev", label: "Previous notification", keys: "k" },
      { id: "done", label: "Mark done", keys: "e" },
      { id: "read", label: "Mark read or unread", keys: "u" },
      { id: "snooze", label: "Snooze until tomorrow, 9 am", keys: "s" },
    ],
  },
];

/** The groups that apply where you are: the organizer search lives in the organizer workspace only. */
export function shortcutsFor(path: string = typeof window === "undefined" ? "" : window.location.pathname): ShortcutGroup[] {
  return path.startsWith("/organize") ? SHORTCUTS : SHORTCUTS.filter((g) => g.title !== "Organizer");
}

let open = false;
const listeners = new Set<() => void>();
const set = (v: boolean) => ((open = v), listeners.forEach((l) => l()));
export const openShortcuts = () => set(true);

/** The dialog, mounted once beside the app shell. "?" toggles it. */
export function ShortcutsDialog() {
  const isOpen = useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => open,
    () => false,
  );
  return <ShortcutSheet variant="dialog" groups={shortcutsFor()} open={isOpen} onOpenChange={set} hotkey="?" />;
}
