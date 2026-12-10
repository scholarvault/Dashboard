/**
 * The app's routes (TanStack Router, code-based).
 *
 *   /                      → /research
 *   /sign-in               researcher sign-in    /research[/:page]
 *   /review/sign-in        reviewer sign-in      /review[/:page]
 *   /organize/sign-in      organizer sign-in     /organize[/:page]
 *   /join                  meeting-guest sign-in
 *   /meet/:room            the Virtual Stage room (RealtimeKit, our layout)
 *   /sso-callback          where Google, ORCID and LinkedIn come back to
 *   /preview               the approved design preview, kept as the reference
 *   /c/:slug[/submit|/register]  a hosted conference's public page and its two flows
 */
import { lazy, Suspense, type ReactNode } from "react";
import { HandleSSOCallback, useAuth, useUser } from "@clerk/react";
import { openShortcuts, ShortcutsDialog } from "./shortcuts";
import { FirstRun } from "./onboarding/FirstRun";
import { signOut } from "./account";
import { createRootRoute, createRoute, createRouter, Navigate, Outlet, redirect, useNavigate, useParams, lazyRouteComponent } from "@tanstack/react-router";
import { AFTER, type AuthRole } from "@/auth/AuthCard";
import { SignedInHandler } from "@/auth/driver";
import { GuestLogin, OrganizerLogin, ResearcherLogin, ReviewerLogin } from "@/auth/LoginScreens";
import { WORKSPACES } from "@/shell/nav";
import type { Role } from "@/widgets/catalog";
import { SidebarTrigger } from "@/components/hairline/sidebar";
import { Switch } from "@/components/ui/switch";
import { WidgetStateProvider } from "@/widgets/kit";
import { REAL_DATA, useMe } from "./api";
import { AppShell } from "./AppShell";
import { BoardPage } from "./BoardPage";
import { CLERK_ON, LOCAL_NO_SIGN_IN } from "./clerk";
import { useDemo } from "./demo";
import { PhoneDock } from "./PhoneDock";
import { AccessLink, LegacyRecord } from "./public/AccessLink";
import { PaperPassport } from "./public/PaperPassport";
import { PublicCv } from "./cv/PublicCv";
import { CredentialCheck, LegacyCredential } from "./public/CredentialCheck";
import { ClaimLink } from "./public/ClaimLink";
import { ApplyFlow } from "./conference/ApplyFlow";
import { NoPaper, ReviewDesk } from "./review/ReviewDesk";
import { HOME, NotBuilt, pageFor, pageLabel, WidgetsPage } from "./pages";
import { ORGANIZER_OVERVIEW, phaseScenario, SCENARIOS } from "./scenarios";
import { useConferences, useCurrentConference } from "./organizer/conferences";
import { ConferenceCrumb } from "./organizer/ui";
const OrganizerLayer = lazy(() => import("./organizer/OrganizerLayer").then((m) => ({ default: m.OrganizerLayer })));
/** Organizer pages about one conference: their header names it, with the switcher. */
const ORG_WIDE = new Set(["overview", "inbox", "messages", "stage", "connectors", "settings", "plan", "invite", "help", "profile", "new", "series", "editions"]);
import { ConferencePage } from "./conference/ConferencePage";
import { RegisterFlow } from "./conference/RegisterFlow";
import { SubmitFlow } from "./conference/SubmitFlow";
import { FlowBell, FlowToasts } from "./flow/FlowLayer";
import { UpdateNotice } from "./help/UpdateNotice";
import { toggleTheme } from "./theme";

const PreviewApp = lazy(() => import("@/preview/PreviewApp").then((m) => ({ default: m.PreviewApp })));

export const SPACES = { research: "researcher", review: "reviewer", organize: "organizer" } as const satisfies Record<string, Role>;
type Space = keyof typeof SPACES;
const SLUG: Record<Role, Space> = { researcher: "research", reviewer: "review", organizer: "organize" };
const SIGN_IN: Record<Role, string> = { researcher: "/sign-in", reviewer: "/review/sign-in", organizer: "/organize/sign-in" };

/* ── sign-in screens ─────────────────────────────────────── */

function SignInScreen({ role, children }: { role: AuthRole; children: ReactNode }) {
  const navigate = useNavigate();
  const { isSignedIn } = useAuthState();
  if (isSignedIn && role !== "guest") return <Navigate to={AFTER[role]} />;
  return (
    <SignedInHandler value={() => navigate({ to: AFTER[role] })}>
      <div className="h-app overflow-hidden">{children}</div>
    </SignedInHandler>
  );
}

/** Clerk's state when a key is set; signed in by default in preview mode. */
function useAuthState() {
  if (!CLERK_ON) return { isLoaded: true, isSignedIn: true, name: undefined as string | undefined };
  // CLERK_ON never changes while the app runs, so the hook order is stable.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const { isLoaded, isSignedIn } = useAuth();
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const { user } = useUser();
  return { isLoaded, isSignedIn: Boolean(isSignedIn), name: user?.fullName ?? user?.primaryEmailAddress?.emailAddress ?? undefined };
}

/* ── workspaces ──────────────────────────────────────────── */

function Workspace() {
  const params = useParams({ strict: false }) as { space?: string; page?: string; item?: string };
  const navigate = useNavigate();
  const auth = useAuthState();
  const me = useMe();
  const [demo, setDemo] = useDemo();
  const role = SPACES[params.space as Space];
  const conferences = useConferences();
  const conf = useCurrentConference();
  const organizer = role === "organizer";
  // One conference only: there is nothing to overview, so its Home opens first.
  const page = params.page ?? (organizer && conferences.length === 1 ? "home" : HOME[role]);

  if (!auth.isLoaded) return <div className="grid h-app place-items-center text-sm text-ink-3">Opening your workspace…</div>;
  if (!auth.isSignedIn) return <Navigate to={SIGN_IN[role]} />;

  const ws = WORKSPACES.find((w) => w.id === role)!;
  const label = pageLabel(role, page) ?? "Page";
  const p = pageFor(role, page);
  const go = (id: string) => (id === HOME[role] && !(organizer && conferences.length === 1) ? navigate({ to: "/$space", params: { space: SLUG[role] } }) : navigate({ to: "/$space/$page", params: { space: SLUG[role], page: id } }));

  return (
    <div className="h-app">
      <AppShell
        role={role}
        nav={page}
        onNav={go}
        onRole={(r) => navigate({ to: "/$space", params: { space: SLUG[r] } })}
        onUserMenu={(id) => (id === "theme" ? toggleTheme() : id === "keys" ? openShortcuts() : id === "out" ? signOut() : ["settings", "profile", "plan", "invite", "help"].includes(id) ? go(id) : undefined)}
        user={{ name: me.data?.name ?? auth.name ?? "Shyam R", detail: me.data?.plan ? `${me.data.plan[0].toUpperCase()}${me.data.plan.slice(1)} plan` : LOCAL_NO_SIGN_IN ? "Sign-in off" : CLERK_ON ? undefined : "Preview mode" }}
        notice={REAL_DATA ? false : <DemoNotice on={demo} onChange={setDemo} />}
      >
        {role === "reviewer" && page === "assignments" && params.item ? (
          <div className="flex h-full min-w-0 flex-1 flex-col">
            {demo ? <ReviewDesk id={params.item} onBack={() => go("assignments")} /> : <NoPaper onBack={() => go("assignments")} />}
          </div>
        ) : p.kind === "board" ? (
          organizer ? (
            page === "home" && conf ? (
              <BoardPage key={`home-${conf.id}-${demo}`} role={role} scenario={phaseScenario(conf.phase)} level="one" empty={!demo} eyebrow={ws.name} crumb={<ConferenceCrumb fallback={ws.name} />} title="Home" />
            ) : (
              <BoardPage key={`overview-${demo}`} role={role} scenario={ORGANIZER_OVERVIEW} level="all" empty={!demo} eyebrow={ws.name} title="Overview" />
            )
          ) : (
            <BoardPage
              key={`${role}-${demo}`}
              role={role}
              scenario={demo ? SCENARIOS[role][Math.min(1, SCENARIOS[role].length - 1)] : SCENARIOS[role][0]}
              empty={!demo}
              eyebrow={ws.name}
              title={label}
            />
          )
        ) : (
          <div className="flex h-full min-w-0 flex-1 flex-col">
            <header className="relative z-30 flex h-14 shrink-0 items-center gap-1.5 border-b border-line bg-paper/90 px-3 backdrop-blur sm:gap-2 sm:px-5">
              <SidebarTrigger className="-ml-1 shrink-0" />
              <div className="min-w-0">
                {organizer && !ORG_WIDE.has(page) ? <ConferenceCrumb fallback={ws.name} /> : <p className="truncate text-[11px] text-ink-3">{ws.name}</p>}
                <h1 className="truncate text-sm font-semibold text-ink">{label}</h1>
              </div>
              {role !== "reviewer" && <FlowBell side={role === "organizer" ? "organizer" : "author"} className="ml-auto" />}
            </header>
            <main className={p.kind === "full" ? "min-h-0 flex-1 pb-20 md:pb-0" : "min-h-0 flex-1 overflow-y-auto px-3 pb-28 pt-3 sm:px-5 sm:pt-5 md:pb-5"}>
              <WidgetStateProvider state={demo ? null : "empty"} strict={!demo}>
                {p.kind === "full" || p.kind === "page" ? <p.C /> : p.kind === "widgets" ? <WidgetsPage role={role} ids={p.ids} /> : <NotBuilt label={label} />}
              </WidgetStateProvider>
            </main>
          </div>
        )}
      </AppShell>
      {role !== "reviewer" && <FlowToasts side={role === "organizer" ? "organizer" : "author"} dock />}
      <UpdateNotice space={SLUG[role]} page={page} />
      <ShortcutsDialog />
      <FirstRun role={role} page={page} accountName={me.data?.name ?? auth.name ?? ""} />
      {organizer && (
        <Suspense fallback={null}>
          <OrganizerLayer />
        </Suspense>
      )}
      {/* The review desk has its own scoring dock, so the phone dock steps aside there. */}
      {!(role === "reviewer" && page === "assignments" && params.item) && <PhoneDock role={role} page={page} pageLabel={label} demo={demo} onNav={go} agent={demo && !organizer ? SCENARIOS[role][Math.min(1, SCENARIOS[role].length - 1)].agent : null} />}
    </div>
  );
}

/** Real data is off for now: the sidebar offers sample data or empty states. */
function DemoNotice({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  return (
    <div data-tour="demo" className="rounded-lg border border-line bg-surface p-2.5 text-xs">
      <label className="flex items-center justify-between gap-2">
        <span className="font-medium text-ink">Demo data</span>
        <Switch checked={on} onCheckedChange={onChange} aria-label="Demo data" />
      </label>
      <p className="mt-1 text-ink-3">{on ? "Showing sample numbers, to see a busy account." : "Showing empty states, as a new account sees them."}</p>
      {(LOCAL_NO_SIGN_IN || !CLERK_ON) && <p className="mt-1.5 border-t border-line pt-1.5 text-ink-3">{LOCAL_NO_SIGN_IN ? "Sign-in is off on this computer." : "No Clerk key: sign-in is simulated."}</p>}
    </div>
  );
}

function SsoCallback() {
  const navigate = useNavigate();
  const after = sessionStorage.getItem("sv:after") ?? "/research";
  const back = after.startsWith("/review") ? "/review/sign-in" : after.startsWith("/organize") ? "/organize/sign-in" : "/sign-in";
  return (
    <div className="grid h-app place-items-center text-sm text-ink-3">
      Finishing sign-in…
      <HandleSSOCallback
        navigateToApp={({ decorateUrl }) => {
          const to = decorateUrl(after);
          if (to.startsWith("http")) window.location.href = to;
          else navigate({ to });
        }}
        navigateToSignIn={() => navigate({ to: back })}
        navigateToSignUp={() => navigate({ to: back })}
      />
    </div>
  );
}

/* ── route tree ──────────────────────────────────────────── */

const root = createRootRoute({
  component: Outlet,
  notFoundComponent: () => (
    <div className="grid h-app place-items-center">
      <NotBuilt label="This page" />
    </div>
  ),
});
const index = createRoute({ getParentRoute: () => root, path: "/", beforeLoad: () => { throw redirect({ to: "/$space", params: { space: "research" } }); } });
const preview = createRoute({
  getParentRoute: () => root,
  path: "/preview",
  component: () => (
    <Suspense fallback={<div className="p-8 text-sm text-ink-3">Loading the design preview…</div>}>
      <PreviewApp />
    </Suspense>
  ),
});
const signIn = createRoute({ getParentRoute: () => root, path: "/sign-in", component: () => <SignInScreen role="researcher"><ResearcherLogin /></SignInScreen> });
const reviewSignIn = createRoute({ getParentRoute: () => root, path: "/review/sign-in", component: () => <SignInScreen role="reviewer"><ReviewerLogin /></SignInScreen> });
const organizeSignIn = createRoute({ getParentRoute: () => root, path: "/organize/sign-in", component: () => <SignInScreen role="organizer"><OrganizerLogin /></SignInScreen> });
const join = createRoute({ getParentRoute: () => root, path: "/join", component: () => <SignInScreen role="guest"><GuestLogin /></SignInScreen> });
const sso = createRoute({ getParentRoute: () => root, path: "/sso-callback", component: SsoCallback });
/** Public pages of hosted conferences: anyone can read; submitting and registering ask for sign-in. */
const conf = createRoute({ getParentRoute: () => root, path: "/c/$slug", component: ConferencePage });
const confSubmit = createRoute({ getParentRoute: () => root, path: "/c/$slug/submit", component: SubmitFlow });
const confApply = createRoute({ getParentRoute: () => root, path: "/c/$slug/apply/$role", component: ApplyFlow });
const legacyApply = createRoute({ getParentRoute: () => root, path: "/conferences/$slug/apply/$role", component: ApplyFlow });
const confRegister = createRoute({ getParentRoute: () => root, path: "/c/$slug/register", component: RegisterFlow });
/** The paper passport, its email links, and production's old record links. */
const passport = createRoute({ getParentRoute: () => root, path: "/p/$reference", component: PaperPassport });
const passportRegister = createRoute({ getParentRoute: () => root, path: "/p/$reference/register", component: RegisterFlow });
const access = createRoute({ getParentRoute: () => root, path: "/c/$slug/access", component: AccessLink });
const legacyAccess = createRoute({ getParentRoute: () => root, path: "/conference/$slug/access", component: AccessLink });
const legacyRecord = createRoute({ getParentRoute: () => root, path: "/conference/$slug/submission/$reference", component: LegacyRecord });
const credential = createRoute({ getParentRoute: () => root, path: "/v/$number", component: CredentialCheck });
const legacyCredential = createRoute({ getParentRoute: () => root, path: "/credentials/$number", component: LegacyCredential });
const legacyCertificate = createRoute({ getParentRoute: () => root, path: "/verify/certificate/$id", component: LegacyCredential });
const sharedCv = createRoute({ getParentRoute: () => root, path: "/cv/$slug", component: PublicCv });
const showcase = createRoute({ getParentRoute: () => root, path: "/s/$slug", component: lazyRouteComponent(() => import("./public/PublicShowcase"), "PublicShowcase") });
const team = createRoute({ getParentRoute: () => root, path: "/team", component: lazyRouteComponent(() => import("./team/TeamConsole"), "TeamConsole") });
const meet = createRoute({ getParentRoute: () => root, path: "/meet/$room", component: lazyRouteComponent(() => import("./stage/StageRoom"), "StageRoom") });
const claim = createRoute({ getParentRoute: () => root, path: "/claim/$token", component: ClaimLink });
const legacyClaim = createRoute({ getParentRoute: () => root, path: "/claim/conference/$token", component: ClaimLink });
const space = createRoute({
  getParentRoute: () => root,
  path: "/$space",
  beforeLoad: ({ params }) => {
    if (!(params.space in SPACES)) throw redirect({ to: "/$space", params: { space: "research" } });
  },
  component: Workspace,
});
const page = createRoute({ getParentRoute: () => space, path: "$page" });
/** One item inside a page, e.g. /review/assignments/214 opens the review desk. */
const item = createRoute({ getParentRoute: () => page, path: "$item" });

export const router = createRouter({
  routeTree: root.addChildren([index, preview, signIn, reviewSignIn, organizeSignIn, join, sso, conf, confSubmit, confRegister, confApply, legacyApply, passport, passportRegister, access, legacyAccess, legacyRecord, credential, legacyCredential, legacyCertificate, claim, legacyClaim, sharedCv, showcase, team, meet, space.addChildren([page.addChildren([item])])]),
  defaultPreload: "intent",
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
