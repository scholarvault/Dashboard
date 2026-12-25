import { useAppIcon } from "@/components/brand/seasonal-icon";
import { useCvScopeBridge } from "@/app/cv/cv";
/**
 * Layout A, chosen on 5 Dec 2026: the Hairline Sidebar with the workspace
 * switcher, collapsible groups, search, plan card and user menu, around
 * whatever page is open. Shared by the app and the design preview.
 */
import { BookOpen, ClipboardCheck, Presentation } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Building2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogDescription, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { MenuEntry } from "@/components/hairline/menu-list";
import { Sidebar } from "@/components/hairline/sidebar";
import { FOOTER, NAV, navFor, ORGANIZER_ALIAS, WORKSPACES } from "@/shell/nav";
import { useCurrentConference } from "@/app/organizer/conferences";
import { openNewConference, openSearch } from "@/app/organizer/ui";
import { useFlow } from "@/app/flow/store";
import { usePost, useReviewHome } from "@/app/api";
import { useQueryClient } from "@tanstack/react-query";
import { useDemo } from "@/app/demo";
import { useTheme } from "@/app/theme";
import { useNewDot } from "@/app/help/releases";
import type { Role } from "@/widgets/catalog";
import { useIsAdmin } from "@/app/api";

/** The workspace menu's icons (17 Dec 2026): Research, Review, Organizer. */
const WORKSPACE_ICON: Record<string, typeof BookOpen> = { researcher: BookOpen, reviewer: ClipboardCheck, organizer: Presentation };

const USER_MENU: MenuEntry[] = [
  { id: "profile", label: "Profile" },
  { id: "plan", label: "Plan and credits" },
  { id: "settings", label: "Settings" },
  { id: "invite", label: "Invite a colleague" },
  { id: "help", label: "Help and support" },
  { type: "separator" },
  { id: "theme", label: "Dark theme", keepOpen: true },
  { id: "install", label: "Install app" },
  { id: "keys", label: "Keyboard shortcuts", shortcut: "?" },
  { type: "separator" },
  { id: "out", label: "Sign out", destructive: true },
];

export type ShellUser = { name: string; detail?: string; avatar?: string; gold?: boolean };

export function AppShell({
  role,
  nav,
  onNav,
  onRole,
  allowedRoles,
  canCreateConference = true,
  onUserMenu,
  user = { name: "Shyam R", detail: role === "researcher" ? "Gold · 1,200 credits" : "Gold plan" },
  notice,
  children,
}: {
  role: Role;
  nav: string;
  onNav: (id: string) => void;
  onRole: (r: Role) => void;
  /** Omitted only by the local design preview. */
  allowedRoles?: readonly Role[];
  canCreateConference?: boolean;
  onUserMenu?: (id: string) => void;
  user?: ShellUser;
  /** `false` hides the plan card (live mode, until credits come from real data). */
  notice?: ReactNode | false;
  children: ReactNode;
}) {
  useCvScopeBridge();
  const workspace = WORKSPACES.find((w) => w.id === role)!;
  // The theme row says where it goes: "Dark theme" in light, "Light theme" in dark.
  const theme = useTheme();
  const appIcon = useAppIcon();
  const newDot = useNewDot();
  const footer = FOOTER.map((i) => (i.id === "new" ? { ...i, dot: newDot } : i));
  // Phones (17 Dec 2026): no keyboard, so no Keyboard shortcuts; already installed, so no Install app.
  const touchOnly = typeof window !== "undefined" && window.matchMedia?.("(hover: none) and (pointer: coarse)").matches;
  const installed = typeof document !== "undefined" && document.documentElement.classList.contains("sv-installed");
  const userMenu = USER_MENU.filter((m) => !("id" in m) || !((m.id === "plan" && role !== "researcher") || (m.id === "keys" && touchOnly) || (m.id === "install" && installed))).map((m) => ("id" in m && m.id === "theme" ? { ...m, label: theme.shown === "dark" ? "Light theme" : "Dark theme" } : m));
  const [askInstitution, setAskInstitution] = useState(false);
  const [accessRequest, setAccessRequest] = useState<"reviewer" | "organizer" | null>(null);
  // The Inbox row counts what's really unread for this side, the same number as the bell.
  const flow = useFlow();
  const [demo] = useDemo();
  const side = role === "organizer" ? "organizer" : "author";
  const unread = demo ? flow.inbox.filter((n) => n.side === side && !n.read && !n.archived && !(n.snoozed && new Date(n.snoozed).getTime() > Date.now())).length : 0;
  // Organizers: the Conference group's badges follow the open conference; with none yet it offers New conference.
  const conference = useCurrentConference();
  const admin = useIsAdmin();
  const base = role === "organizer" ? navFor("organizer", { conference, admin: admin === true }) : NAV[role];
  // Fixed sample counts in the nav (Papers 1, Assignments 3, Invitations 2) only with Demo data on; otherwise real ones.
  const review = useReviewHome(allowedRoles?.includes("reviewer") ?? true);
  const realBadge: Record<string, number | undefined> = demo
    ? {}
    : { papers: undefined, invitations: undefined, assignments: review.data?.items?.filter((x) => x.status !== "done").length || undefined };
  const fix = (items: typeof base[number]["items"]): typeof items =>
    items.filter(i => canCreateConference || i.id !== "new-conference").map((i) => {
      let next = i.id === "inbox" && role !== "reviewer" ? { ...i, badge: unread || undefined } : i;
      if (i.id in realBadge) next = { ...next, badge: realBadge[i.id] };
      return next.items ? { ...next, items: fix(next.items) } : next;
    });
  const sections = base.map((sec) => ({ ...sec, items: fix(sec.items) }));
  const organizer = role === "organizer";
  // Pages reached from inside another (Screening from Abstracts) keep their row lit.
  const value = organizer ? (ORGANIZER_ALIAS[nav]?.under ?? nav) : nav;
  const pick = (id: string) => (organizer && id === "new-conference" ? (canCreateConference && openNewConference()) : onNav(id));
  return (
    <>
    <Sidebar
      sections={sections}
      footer={footer}
      value={value}
      onValueChange={pick}
      workspaces={WORKSPACES.filter(w => !allowedRoles || allowedRoles.includes(w.id as Role)).map((w) => ({ ...w, logo: appIcon, icon: WORKSPACE_ICON[w.id] }))}
      workspace={workspace.id}
      onWorkspaceChange={(id) => { if (!allowedRoles || allowedRoles.includes(id as Role)) onRole(id as Role); }}
      workspaceActions={[
        ...(allowedRoles && !allowedRoles.includes("reviewer") ? [{ id: "request-review", label: "Apply to review", onSelect: () => setAccessRequest("reviewer") }] : []),
        ...(allowedRoles && !allowedRoles.includes("organizer") ? [{ id: "request-organize", label: "Apply to organize", onSelect: () => setAccessRequest("organizer") }] : []),
        { id: "join", label: "Use an invite code", onSelect: () => (onNav("invite"), scrollToInviteBox()) },
        { id: "institution", label: "Request institution access", onSelect: () => setAskInstitution(true) },
      ]}
      user={user}
      userMenu={userMenu.map((m) => ("id" in m && m.type !== "checkbox" ? { ...m, onSelect: () => onUserMenu?.(m.id) } : m))}
      onSearch={openSearch}
      searchLabel={role === "researcher" ? "Search or ask" : "Search workspace and help"}
      searchShortcut="Ctrl K"
      notice={
        notice === false ? undefined : notice ?? (role !== "researcher" ? undefined :
          <div className="rounded-lg border border-line bg-paper p-2.5 text-xs">
            <p className="font-medium text-ink">Gold plan</p>
            <p className="mt-0.5 text-ink-3">1,200 of 2,000 credits left · renews 1 Jan</p>
            <div className="mt-2 h-1 overflow-hidden rounded-full bg-sunken">
              <div className="h-full w-3/5 rounded-full bg-brand" />
            </div>
          </div>
        )
      }
      label={`${workspace.name} navigation`}
      drawerBelow={1024}
      className="h-full"
    >
      {children}
    </Sidebar>
    <InstitutionRequest open={askInstitution} onOpenChange={setAskInstitution} />
    {accessRequest && <WorkspaceAccessRequest role={accessRequest} close={() => setAccessRequest(null)} />}
    </>
  );
}

/** Requests are applications, not permissions. They only become available after staff approval. */
function WorkspaceAccessRequest({ role, close }: { role: "reviewer" | "organizer" | null; close: () => void }) {
  const post = usePost();
  const query = useQueryClient();
  const [affiliation, setAffiliation] = useState("");
  const [details, setDetails] = useState("");
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const submit = async () => {
    if (!role || !details.trim() || sending) return;
    setSending(true);
    setMessage(null);
    try {
      const outcome = await post<{ok: boolean; already?: boolean}>("/access/apply", { role, affiliation: affiliation.trim(), details: { purpose: details.trim() } });
      await query.invalidateQueries({ queryKey: ["me"] });
      setSent(true);
      setMessage(outcome.already ? "There is already an application on record for this workspace." : "Your application is with the editors. Your Research workspace remains available.");
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Your request could not be sent. Please try again.");
    } finally { setSending(false); }
  };
  return (
    <Dialog open={Boolean(role)} onOpenChange={(open) => { if (!open) close(); }}>
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <DialogTitle>{sent ? "Application received" : role === "reviewer" ? "Apply to review" : "Apply to organize"}</DialogTitle>
          <DialogDescription>{sent ? message : "The editors review applications. Sending a request does not grant immediate access."}</DialogDescription>
        </DialogHeader>
        {!sent && <DialogPanel className="flex flex-col gap-3">
          <label className="text-xs text-ink-2">Institution or affiliation<Input className="mt-1" value={affiliation} maxLength={300} onChange={e => setAffiliation(e.target.value)} /></label>
          <label className="text-xs text-ink-2">{role === "reviewer" ? "Research expertise and ORCID (if available)" : "Conference or series you plan to organize"}<textarea className="mt-1 block min-h-24 w-full rounded-md border border-line bg-paper p-2 text-sm text-ink" value={details} maxLength={2000} onChange={e => setDetails(e.target.value)} /></label>
          {message && <p role="alert" className="text-xs text-bad">{message}</p>}
        </DialogPanel>}
        <DialogFooter>
          <DialogClose render={<Button variant="ghost" />}>{sent ? "Close" : "Cancel"}</DialogClose>
          {!sent && <Button onClick={() => void submit()} disabled={!details.trim() || sending}>{sending ? "Sending..." : "Send application"}</Button>}
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

/**
 * Institution workspaces are not open to everyone: a university asks, and we
 * set one up with them. Demo: the request is not sent anywhere yet.
 */
function InstitutionRequest({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const [sent, setSent] = useState(false);
  const [name, setName] = useState("");
  return (
    <Dialog open={open} onOpenChange={(o) => (onOpenChange(o), !o && setTimeout(() => setSent(false), 300))}>
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <span className="mb-1 grid size-9 place-items-center rounded-lg bg-sunken text-ink-2">
            <Building2 className="size-4" />
          </span>
          <DialogTitle>{sent ? "Request noted" : "Institution access"}</DialogTitle>
          <DialogDescription>
            {sent
              ? "Demo: nothing was sent yet. Once requests are live, we reply within two working days."
              : "For universities and research offices that want one view of their faculty's papers, conferences and UGC CAS records. We set it up with you."}
          </DialogDescription>
        </DialogHeader>
        {!sent && (
          <DialogPanel className="flex flex-col gap-3">
            <label className="text-xs text-ink-2">
              Institution
              <Input className="mt-1" value={name} onChange={(e) => setName(e.target.value)} placeholder="Name of your university or college" />
            </label>
            <label className="text-xs text-ink-2">
              Your role there
              <Input className="mt-1" placeholder="e.g. IQAC coordinator, Dean of Research" />
            </label>
          </DialogPanel>
        )}
        <DialogFooter>
          {sent ? (
            <DialogClose render={<Button />}>Done</DialogClose>
          ) : (
            <>
              <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
              <Button disabled={!name.trim()} onClick={() => setSent(true)}>
                Request access
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

/** "Use an invite code": once the Invite page has loaded its code box, bring it into view (tries for about 5 seconds). */
function scrollToInviteBox(tries = 0) {
  const box = document.getElementById("were-invited");
  if (box && !document.querySelector("main [aria-busy=true]")) {
    window.setTimeout(() => box.scrollIntoView({ behavior: "smooth", block: "center" }), 150);
    return;
  }
  if (tries < 25) window.setTimeout(() => scrollToInviteBox(tries + 1), 200);
}
