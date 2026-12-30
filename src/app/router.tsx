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
import { captureError, sendFeedback } from "@/lib/sentry";
import { GoldReturn, GoldSheet } from "@/app/billing/gold";
import { PurchaseReturn } from "@/app/billing/PurchaseReturn";
import { CookieStrip } from "@/app/public/PublicFrame";
import { SidebarScene } from "@/components/fx/winter";
import { InviteLanding } from "./refer/InviteLanding";
import { useApplyPendingInvite,readPendingInvite } from "./refer/pending-invite";
import { usePhoto } from "@/app/clerk";
import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { HandleSSOCallback, useAuth, useUser } from "@clerk/react";
import { openShortcuts, ShortcutsDialog } from "./shortcuts";
import { ToolGuide } from "./help/ToolExamples";
import { FirstRun } from "./onboarding/FirstRun";
import { signOut } from "./account";
import { createRootRoute, createRoute, createRouter, Navigate, Outlet, redirect, useNavigate, useParams, useLocation, lazyRouteComponent } from "@tanstack/react-router";
import { signInDestination, type AuthRole } from "@/auth/AuthCard";
import { SignedInHandler } from "@/auth/driver";
import { GuestLogin, OrganizerLogin, ResearcherLogin, ReviewerLogin } from "@/auth/LoginScreens";
import { WORKSPACES } from "@/shell/nav";
import type { Role } from "@/widgets/catalog";
import { SidebarTrigger } from "@/components/hairline/sidebar";
import { Toaster } from "@/components/hairline/toast-stack";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { WidgetAiProvider, WidgetStateProvider } from "@/widgets/kit";
import { useMe, useReviewHome,useAccountScope } from "./api";
import { authorizedSpaces,entryPath,observeWorkspace,preferenceSubject,readWorkspacePreferences,writeWorkspacePreferences,safeAuthDestination,type WorkspaceSpace } from "./workspace-preferences";
import { AppShell } from "./AppShell";
import { BoardPage } from "./BoardPage";
import { CLERK_ON, LOCAL_NO_SIGN_IN } from "./clerk";
import { DEMO_ALLOWED, useDemo } from "./demo";
import { SampleGate } from "./SampleGate";
import { useFilePendingApplication } from "@/auth/apply-store";
import { useAccount } from "./account-state";
import { useProfileSync } from "./profile/ProfileSync";
import { usePapersSync } from "./papers/usePapersSync";
import { FestiveLayer } from "@/components/fx/festive";
import { FestivalLayer, FestiveLoading } from "@/components/fx/festival-looks";
import { isStaleBuild, reloadOnce } from "./stale-build";
import { InstallLayer, openInstall } from "@/app/install/InstallSheet";
import { OfficialForm, RealEdition } from "./conference/real-edition";
import { findPaper } from "./public/records";
import { useFlow } from "./flow/store";
import { BackToTop } from "./BackToTop";
import { SidebarCredits } from "./SidebarCredits";
import { PhoneDock } from "./PhoneDock";
import { ArchiveProof } from "./public/ArchiveProof";
import { Replays } from "./public/Replays";
import { ConferenceGateway } from "./public/ConferenceGateway";
import { PublicGuides } from "./help/PublicGuides";
import { AccessLink, LegacyRecord } from "./public/AccessLink";
import { PaperPassport } from "./public/PaperPassport";
import { PublicCv } from "./cv/PublicCv";
import { CredentialCheck, LegacyCredential } from "./public/CredentialCheck";
import { ClaimLink } from "./public/ClaimLink";
import { ApplyFlow } from "./conference/ApplyFlow";
import { ReviewDesk } from "./review/ReviewDesk";
import { HOME, NotBuilt, pageFor, pageLabel, WidgetsPage } from "./pages";
import { ORGANIZER_OVERVIEW, phaseScenario, SCENARIOS, RESEARCHER_RETURNING, REVIEWER_REVIEWING } from "./scenarios";
import { useConferences, useCurrentConference } from "./organizer/conferences";
import { ConferenceCrumb } from "./organizer/ui";
const WorkspaceSearch = lazy(() => import("./WorkspaceSearch").then((m) => ({ default: m.WorkspaceSearch })));
const OrganizerLayer = lazy(() => import("./organizer/OrganizerLayer").then((m) => ({ default: m.OrganizerLayer })));
/** Organizer pages about one conference: their header names it, with the switcher. */
const ORG_WIDE = new Set(["overview", "inbox", "messages", "money", "usage", "stories", "stage", "connectors", "settings", "plan", "invite", "help", "profile", "new", "series", "editions"]);
import { ConferencePage } from "./conference/ConferencePage";
import { RegisterFlow } from "./conference/RegisterFlow";
import { SubmitFlow } from "./conference/SubmitFlow";
import { NativeGuestFlow, NativeGuestAccess, NativeGuestSubmissionRecord, NativeGuestRegistrationRecord } from "./conference/NativeGuestFlow";
import { FlowBell, FlowToasts } from "./flow/FlowLayer";
import { UpdateNotice } from "./help/UpdateNotice";
import { toggleTheme } from "./theme";

const PreviewApp = lazy(() => import("@/preview/PreviewApp").then((m) => ({ default: m.PreviewApp })));

export const SPACES = { research: "researcher", review: "reviewer", organize: "organizer" } as const satisfies Record<string, Role>;
type Space = keyof typeof SPACES;
const SLUG: Record<Role, Space> = { researcher: "research", reviewer: "review", organizer: "organize" };
const SIGN_IN: Record<Role, string> = { researcher: "/sign-in", reviewer: "/review/sign-in", organizer: "/organize/sign-in" };

/** Public pages still served from samples: shown only with Demo data on (the creator's dev server). */
/** The paper's page: the designed page on the account's real paper (demo off), or the sample (demo on). */
function PaperPage() {
  usePapersSync();
  return <PaperPassport />;
}

/** Signed in: the real abstract form in the dashboard. A visitor without an account: the official form. */
/** Signed in: your designed registration on the real edition (RealEdition gives it the real categories). */
function RegisterForAccount() {
  // The accepted-paper picker reads the account's real papers; opened directly, nothing else has loaded them yet.
  const sync = usePapersSync();
  const me = useMe();
  useFlow();
  const { slug } = useParams({ strict: false }) as { slug: string };
  const requestedPaper = new URLSearchParams(useLocation({ select: l => l.searchStr })).get("paper");
  if (me.live && me.data && requestedPaper) {
    if (sync.loading) return <div role="status" className="mx-auto max-w-md p-6 text-center text-sm text-ink-2">Checking your submission…</div>;
    const verifiedPaper = sync.papers.find(p => p.reference === requestedPaper && p.edition.slug === slug && p.decision === "accepted");
    if (!verifiedPaper) return (
      <div className="mx-auto max-w-md space-y-3 rounded-2xl border border-line bg-surface p-6">
        <h1 className="text-xl font-semibold">Verify your author access</h1>
        <p className="text-sm text-ink-2">This accepted submission is not available in your account. Use the email address associated with the paper to access presenter registration.</p>
        <Button render={<a href={`/conference/${encodeURIComponent(slug)}/submission/${encodeURIComponent(requestedPaper)}?author=1`} />}>Open author access</Button>
      </div>
    );
    const paper = findPaper(requestedPaper, false);
    if (!paper || paper.edition.slug !== slug || paper.decision !== "accepted") return <div role="status" className="mx-auto max-w-md p-6 text-center text-sm text-ink-2">Opening your registration…</div>;
    return <RegisterFlow key={requestedPaper} />;
  }
  return me.live && me.data ? <RegisterFlow /> : <NativeGuestFlow kind="register" />;
}

/** /p/:reference/register: the designed registration for a real accepted paper. */
function PaperRegister() {
  usePapersSync();
  const [demo] = useDemo();
  const { reference } = useParams({ strict: false }) as { reference: string };
  useFlow();
  if (demo) return <RegisterFlow />;
  const p = findPaper(reference, false);
  if (!p) return <div className="mx-auto mt-16 h-48 max-w-2xl animate-pulse rounded-2xl bg-sunken" />;
  return (
    <RealEdition slug={p.edition.slug}>
      <RegisterFlow />
    </RealEdition>
  );
}

/** Signed in: the designed submission on the real edition (its tracks, dates and open/closed); it posts to the real route. */
function SubmitForAccount() {
  const me = useMe();
  const auth=useAuthState();
  const scope=useAccountScope();
  const [demo]=useDemo();
  // While Clerk or the account is resolving, do not mount an editable guest
  // form just to replace it with the account form when the request completes.
  if(!demo&&(!auth.isLoaded||((CLERK_ON&&auth.isSignedIn)||LOCAL_NO_SIGN_IN))){
    // Preserve an already verified form through background refetch failure, but
    // never trust cached data belonging to a different Clerk identity.
    if(auth.isLoaded&&me.live&&me.data?.userId&&(CLERK_ON?scope===me.data.userId:LOCAL_NO_SIGN_IN))return <SubmitFlow />;
    if(auth.isLoaded&&me.error)return <div className="mx-auto max-w-md space-y-3 p-6 text-center" role="alert"><p className="text-sm text-ink-2">We couldn’t verify your account for this submission. Try loading it again.</p><Button variant="outline" onClick={()=>location.reload()}>Reload</Button></div>;
    if(!auth.isLoaded||me.isLoading||!me.data)return <div className="grid min-h-48 place-items-center" role="status" aria-busy="true" aria-label="Opening your submission"><FestiveLoading /></div>;
    return <div className="mx-auto max-w-md space-y-3 p-6 text-center" role="alert"><p className="text-sm text-ink-2">Your account changed. Reload before starting your submission.</p><Button variant="outline" onClick={()=>location.reload()}>Reload</Button></div>;
  }
  return me.live && me.data ? <SubmitFlow /> : <NativeGuestFlow kind="submit" />;
}

/** A conference's public page: the sample with Demo data on, otherwise the real edition from Supabase. */
function realConference<P extends object>(C: React.ComponentType<P>, live: React.ReactNode) {
  return function RealConference(props: P) {
    return (
      <SampleGate fallback={<RealEdition>{live}</RealEdition>}>
        <C {...props} />
      </SampleGate>
    );
  };
}

/* ── sign-in screens ─────────────────────────────────────── */

function SignInScreen({ role, children }: { role: AuthRole; children: ReactNode }) {
  const navigate = useNavigate();
  const { isSignedIn } = useAuthState();
  // Development only: /sign-in?look shows the page while signed in (or with sign-in off), to design and check it.
  const look = import.meta.env.DEV && typeof window !== "undefined" && new URLSearchParams(window.location.search).has("look");
  const destination=signInDestination(role);
  useEffect(()=>{
    if(isSignedIn&&role!=="guest"&&!look){try{sessionStorage.removeItem("sv:after");}catch{}}
  },[isSignedIn,role,look]);
  if (isSignedIn && role !== "guest" && !look) return <Navigate to={destination} replace />;
  return (
    <SignedInHandler value={() => {const to=signInDestination(role);try{sessionStorage.removeItem("sv:after");}catch{}void navigate({to,replace:true});}}>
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

/** Neutral startup: wait for the verified account before choosing a landing.
 * Explicit links never pass through this route. */
function WorkspaceLanding(){
  const auth=useAuthState();
  const me=useMe();
  const scope=useAccountScope();
  const [demo]=useDemo();
  const sampleAccess=DEMO_ALLOWED&&(demo||(!CLERK_ON&&!LOCAL_NO_SIGN_IN));
  if(!auth.isLoaded||(auth.isSignedIn&&!sampleAccess&&me.isLoading))return <div className="grid h-app place-items-center" role="status" aria-busy="true" aria-label="Opening your workspace"><FestiveLoading /></div>;
  if(!auth.isSignedIn)return <Navigate to="/sign-in" replace/>;
  // Referral acceptance is an explicit Research journey, not an automatic landing.
  if(readPendingInvite())return <Navigate to="/$space" params={{space:"research"}} replace/>;
  const subject=sampleAccess?null:preferenceSubject(me,scope,CLERK_ON);
  const allowed=authorizedSpaces(subject?me.data?.workspaces:null);
  const preference=readWorkspacePreferences(subject,allowed);
  return <Navigate to={entryPath(preference,allowed)} replace/>;
}
function Workspace() {
  const params = useParams({ strict: false }) as { space?: string; page?: string; item?: string };
  const navigate = useNavigate();
  const auth = useAuthState();
  const accountScope=useAccountScope();
  const location=useLocation();
  useEffect(()=>{
    if(!CLERK_ON||!auth.isSignedIn)return;
    try{
      const start=Number(sessionStorage.getItem("sv:google-start"));
      sessionStorage.removeItem("sv:google-start");
      if(start&&Date.now()-start<600000)localStorage.setItem("sv:last-method","google");
    }catch{}
  },[auth.isSignedIn]);
  const me = useMe();
  // The account photo (Clerk) or this device's copy; initials when there is none (src/app/clerk.tsx).
  const photo = usePhoto().url;
  // An invite picked up from an invite link is applied once the person is signed in (src/app/refer/pending-invite.ts).
  useApplyPendingInvite(auth.isSignedIn);
  const [demo, setDemo] = useDemo();
  // An application made on a sign-in page is filed once the person is in (src/auth/apply-store.ts).
  useFilePendingApplication(auth.isSignedIn && me.live);
  // New or returning, Gold or free: picks the board's arrangement (src/app/account-state.ts).
  const account = useAccount();
  // A reviewer with assignments gets the designed "Reviewing" board on real data.
  const reviewHome = useReviewHome(!me.error && me.data?.workspaces.reviewer === true);
  // The profile reads and writes the account when real data is on (src/app/profile/ProfileSync.tsx).
  useProfileSync();
  // Real papers into the designed papers pages (src/app/papers/usePapersSync.ts).
  usePapersSync();
  const role = SPACES[params.space as Space];
  const conferences = useConferences();
  const conf = useCurrentConference();
  const organizer = role === "organizer";
  // One conference only: there is nothing to overview, so its Home opens first.
  const page = params.page ?? (organizer && conferences.length === 1 ? "home" : HOME[role]);

  // Real signed-in users are never authorized by the URL or by sample mode. Only the explicit local design preview allows every workspace.
  const sampleAccess = DEMO_ALLOWED && (demo || (!CLERK_ON && !LOCAL_NO_SIGN_IN));
  const allowedRoles: Role[] = WORKSPACES.filter(w => sampleAccess || w.id === "researcher" || (!me.error && me.data?.workspaces[w.id as Role] === true)).map(w => w.id as Role);
  const subject=sampleAccess||!auth.isSignedIn?null:preferenceSubject(me,accountScope,CLERK_ON);
  const preferenceSpaces=authorizedSpaces(subject?me.data?.workspaces:null);
  const permissionKey=preferenceSpaces.join(",");
  useEffect(()=>{
    if(!subject||!role||!allowedRoles.includes(role))return;
    const current=readWorkspacePreferences(subject,preferenceSpaces);
    const next=observeWorkspace(current,preferenceSpaces,SLUG[role],location.pathname,location.searchStr,location.hash);
    // Touch only this account's preference. No dynamic IDs, queries or hashes are recorded.
    writeWorkspacePreferences(subject,preferenceSpaces,next);
  },[subject,role,permissionKey,location.pathname,location.searchStr,location.hash]); // eslint-disable-line react-hooks/exhaustive-deps
  // All privileged pages wait for /me, not only the board.
  if (!auth.isLoaded || (auth.isSignedIn && !sampleAccess && me.isLoading) ||
      (auth.isSignedIn && !demo && pageFor(role,page).kind==="board" && ((role==="researcher" && me.data && account.kind==="loading") || (allowedRoles.includes(role) && role==="reviewer" && reviewHome.isLoading))))
    return (
      <div className="grid h-app place-items-center" role="status" aria-busy="true" aria-label="Opening your workspace">
        <FestiveLoading />
      </div>
    );
  if (!auth.isSignedIn) {
    const returnTo=safeAuthDestination(location.pathname+location.searchStr+(location.hash?"#"+location.hash:""));
    return <Navigate to={SIGN_IN[role]} search={returnTo?{returnTo}:{}} replace/>;
  }
  if (!allowedRoles.includes(role)) return <Navigate to="/$space" params={{ space: "research" }} replace />;

  const ws = WORKSPACES.find((w) => w.id === role)!;
  const label = pageLabel(role, page) ?? "Page";
  const p = pageFor(role, page);
  const go = (id: string) => (id === HOME[role] && !(organizer && conferences.length === 1) ? navigate({ to: "/$space", params: { space: SLUG[role] } }) : navigate({ to: "/$space/$page", params: { space: SLUG[role], page: id } }));

  return (
    <div data-workspace-shell="" className="h-app overflow-clip">
      <WidgetAiProvider on={role === "researcher"}>
      <AppShell
        role={role}
        nav={page}
        onNav={go}
        allowedRoles={allowedRoles}
        canCreateConference={sampleAccess || (!me.error && me.data?.canCreateConference === true)}
        onRole={(r) => { if (allowedRoles.includes(r) && r!==role) {
          const to=subject?entryPath(readWorkspacePreferences(subject,preferenceSpaces),preferenceSpaces,SLUG[r] as WorkspaceSpace):"/"+SLUG[r];
          void navigate({to});
        } }}
        onUserMenu={(id) => (id === "theme" ? toggleTheme() : id === "keys" ? openShortcuts() : id === "install" ? openInstall() : id === "out" ? signOut() : ["settings", "profile", "plan", "invite", "help"].includes(id) ? go(id) : undefined)}
        user={{ name: me.data?.name ?? auth.name ?? "Your account", avatar: photo ?? undefined, gold: ["gold", "institution"].includes(String(me.data?.plan ?? "").toLowerCase()), detail: me.data?.plan ? `${me.data.plan[0].toUpperCase()}${me.data.plan.slice(1)} plan` : LOCAL_NO_SIGN_IN ? "Sign-in off" : CLERK_ON ? undefined : "Preview mode" }}
        notice={<div className="flex flex-col gap-2"><SidebarScene />{role === "researcher" && <SidebarCredits />}{DEMO_ALLOWED && <DemoNotice on={demo} onChange={setDemo} />}</div>}
      >
        {role === "reviewer" && page === "assignments" && params.item ? (
          <div className="flex h-full min-w-0 flex-1 flex-col">
            <ReviewDesk id={params.item} onBack={() => go("assignments")} />
          </div>
        ) : p.kind === "board" ? (
          organizer ? (
            page === "home" && conf ? (
              <BoardPage key={`home-${conf.id}-${demo}-${me.data?.userId}`} role={role} scenario={phaseScenario(conf.phase)} level="one" empty={!demo} eyebrow={ws.name} crumb={<ConferenceCrumb fallback={ws.name} />} title="Home" />
            ) : (
              <BoardPage key={`overview-${demo}-${me.data?.userId}`} role={role} scenario={ORGANIZER_OVERVIEW} level="all" empty={!demo} eyebrow={ws.name} title="Overview" />
            )
          ) : (
            <BoardPage
              key={`${role}-${demo}-${me.data?.userId}`}
              role={role}
              scenario={demo ? SCENARIOS[role][Math.min(1, SCENARIOS[role].length - 1)] : role === "researcher" && account.kind === "returning" ? RESEARCHER_RETURNING : role === "reviewer" && (reviewHome.data?.items.length ?? 0) > 0 ? REVIEWER_REVIEWING : SCENARIOS[role][0]}
              empty={!demo}
              eyebrow={ws.name}
              title={label}
            />
          )
        ) : (
          <div className="flex h-full min-w-0 flex-1 flex-col">
            <header className="sv-app-header relative z-30 flex h-14 shrink-0 items-center gap-1.5 border-b border-line bg-paper/90 px-3 backdrop-blur sm:gap-2 sm:px-5">
              <SidebarTrigger className="-ml-1 shrink-0" />
              <div className="min-w-0">
                {organizer && !ORG_WIDE.has(page) ? <ConferenceCrumb fallback={ws.name} /> : <p className="truncate text-[11px] text-ink-3">{ws.name}</p>}
                <h1 className="truncate text-sm font-semibold text-ink">{label}</h1>
              </div>
              {role === "researcher" && <div className="ml-auto shrink-0"><ToolGuide key={page} page={page} /></div>}
              {role === "reviewer" ? !demo && <FlowBell side="author" reviewer className="ml-auto" /> : <FlowBell side={role === "organizer" ? "organizer" : "author"} className={role === "researcher" ? "shrink-0" : "ml-auto"} />}
            </header>
            <main data-workspace-scroll="" tabIndex={-1} className={p.kind === "full" ? "min-h-0 flex-1 pb-20 md:pb-0" : "min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-3 pb-28 pt-3 sm:px-5 sm:pt-5 md:pb-5"}>
              <WidgetStateProvider state={demo ? null : "empty"} strict={!demo}>
                {p.kind === "full" || p.kind === "page" ? <p.C /> : p.kind === "widgets" ? <WidgetsPage role={role} ids={p.ids} /> : <NotBuilt label={label} />}
              </WidgetStateProvider>
            </main>
          </div>
        )}
        <FirstRun role={role} page={page} accountName={me.data?.name ?? auth.name ?? ""} />
      </AppShell>
      </WidgetAiProvider>
      {/* The reviewer side has no flow notices, but its buttons report through toasts, so it needs a toaster too. */}
      {role !== "reviewer" ? <FlowToasts side={role === "organizer" ? "organizer" : "author"} dock /> : <Toaster position="bottom-right" hotkey="" />}
      <BackToTop key={`${role}/${page}/${params.item ?? ""}`} />
      <FestiveLayer />
      <FestivalLayer />
      <InstallLayer offerAlerts={!demo && (page==="home" || page==="overview")} />
      {/* Gold in one tap, from anywhere (src/app/billing/gold.tsx), and the welcome back from the checkout. */}
      <GoldSheet />
      <GoldReturn />
      <PurchaseReturn />
      <UpdateNotice space={SLUG[role]} page={page} />
      <ShortcutsDialog />

      <Suspense fallback={null}>
        {organizer ? <OrganizerLayer /> : <WorkspaceSearch key={role} role={role} reviews={role === "reviewer" ? reviewHome.data : undefined} />}
      </Suspense>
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
  const [after]=useState(()=>{try{return safeAuthDestination(sessionStorage.getItem("sv:after"))??"/";}catch{return "/";}});
  useEffect(()=>{try{sessionStorage.removeItem("sv:after");}catch{}},[]);
  const signInPath=after.startsWith("/review")?"/review/sign-in":after.startsWith("/organize")?"/organize/sign-in":"/sign-in";
  const back=after==="/"?signInPath:signInPath+"?returnTo="+encodeURIComponent(after);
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
  component: () => <><Outlet/><CookieStrip/></>,
  notFoundComponent: () => (
    <div className="grid h-app place-items-center">
      <NotBuilt label="This page" />
    </div>
  ),
});
const index = createRoute({ getParentRoute: () => root, path: "/", component: WorkspaceLanding });
// Keep bookmarks from the previous dashboard out of public profile routing.
const legacyDashboard = createRoute({
  getParentRoute: () => root, path: "/dashboard/$",
  beforeLoad: ({ params }) => {
    const [key, slug, action] = (params._splat ?? "").split("/");
    if (!key) throw redirect({ to: "/$space", params: { space: "research" }, replace: true });
    const destinations: Record<string, string> = {
      history: "venue", scvs: "venue", verify: "venue", submissions: "papers", certificates: "certificates",
      profile: "profile", settings: "settings", ask: "ask", vault: "vault", integrity: "integrity",
      alerts: "inbox", discover: "conferences", conferences: "conferences", registrations: "conferences",
      citations: "cite", litmaps: "map", "tone-studio": "polish", "resume-maker": "cv",
      billing: "plan", gold: "plan", organizer: "overview", reviewer: "overview", home: "home",
    };
    if (key === "conferences" && slug && /^[a-z0-9-]+$/i.test(slug)) {
      const suffix = action === "submit" || action === "register" ? "/" + action : "";
      throw redirect({ href: "/c/" + slug + suffix, replace: true });
    }
    if (key === "reviewer" && slug && /^\d+$/.test(slug)) {
      throw redirect({ to: "/$space/$page/$item", params: { space: "review", page: "assignments", item: slug }, replace: true });
    }
    const space = key === "organizer" ? "organize" : key === "reviewer" ? "review" : "research";
    const page = Object.hasOwn(destinations, key) ? destinations[key] : "help";
    throw redirect({ to: "/$space/$page", params: { space, page }, replace: true });
  },
});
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
// An invite link (16 Dec 2026): who invited you, then Continue with email; the code is applied after sign-in.
const inviteLink = createRoute({ getParentRoute: () => root, path: "/i/$code", component: InviteLanding });
const sso = createRoute({ getParentRoute: () => root, path: "/sso-callback", component: SsoCallback });
/** Public pages of hosted conferences: anyone can read; submitting and registering ask for sign-in. */
const conf = createRoute({ getParentRoute: () => root, path: "/c/$slug", component: realConference(ConferencePage, <ConferencePage />) });
const confSubmit = createRoute({ getParentRoute: () => root, path: "/c/$slug/submit", component: realConference(SubmitFlow, <SubmitForAccount />) });
const confApply = createRoute({ getParentRoute: () => root, path: "/c/$slug/apply/$role", component: realConference(ApplyFlow, <OfficialForm kind="apply" />) });
const legacyApply = createRoute({ getParentRoute: () => root, path: "/conferences/$slug/apply/$role", component: realConference(ApplyFlow, <OfficialForm kind="apply" />) });
const confRegister = createRoute({ getParentRoute: () => root, path: "/c/$slug/register", component: realConference(RegisterFlow, <RegisterForAccount />) });
const nativeGuestAccess = createRoute({ getParentRoute: () => root, path: "/c/$slug/guest/access", component: NativeGuestAccess });
const nativeGuestSubmission = createRoute({ getParentRoute: () => root, path: "/c/$slug/guest/submission/$reference", component: NativeGuestSubmissionRecord });
const nativeGuestRegistration = createRoute({ getParentRoute: () => root, path: "/c/$slug/guest/registration/$reference", component: NativeGuestRegistrationRecord });
/** The paper passport, its email links, and production's old record links. */
const passport = createRoute({ getParentRoute: () => root, path: "/p/$reference", component: PaperPage });
const passportRegister = createRoute({ getParentRoute: () => root, path: "/p/$reference/register", component: PaperRegister });
const access = createRoute({ getParentRoute: () => root, path: "/c/$slug/access", component: AccessLink });
const legacyAccess = createRoute({ getParentRoute: () => root, path: "/conference/$slug/access", component: ConferenceGateway });
const embedded=createRoute({getParentRoute:()=>root,path:"/conference/$slug/embed",component:ConferenceGateway});
const stageLanding=createRoute({getParentRoute:()=>root,path:"/conference/$slug/live",component:ConferenceGateway});
const stageSignIn=createRoute({getParentRoute:()=>root,path:"/conference/$slug/live/sign-in",component:ConferenceGateway});
const docsHome = createRoute({getParentRoute:()=>root,path:"/docs",component:PublicGuides});
const docsArticle = createRoute({getParentRoute:()=>root,path:"/docs/$article",component:PublicGuides});
const installPage = createRoute({getParentRoute:()=>root,path:"/install",component:PublicGuides});
const legacyRecord = createRoute({ getParentRoute: () => root, path: "/conference/$slug/submission/$reference", component: LegacyRecord });
const credential = createRoute({ getParentRoute: () => root, path: "/v/$number", component: CredentialCheck });
const legacyCredential = createRoute({ getParentRoute: () => root, path: "/credentials/$number", component: LegacyCredential });
const legacyCertificate = createRoute({ getParentRoute: () => root, path: "/verify/certificate/$id", component: ArchiveProof });
const completion=createRoute({getParentRoute:()=>root,path:"/verify/conference/$code",component:ArchiveProof});
const assessment=createRoute({getParentRoute:()=>root,path:"/verify/conference-trust/$slug",component:ArchiveProof});
const recordings=createRoute({getParentRoute:()=>root,path:"/conference/$slug/replay",component:Replays});
const sharedCv = createRoute({ getParentRoute: () => root, path: "/cv/$slug", component: PublicCv });
const showcase = createRoute({ getParentRoute: () => root, path: "/s/$slug", component: lazyRouteComponent(() => import("./public/PublicShowcase"), "PublicShowcase") });
const team = createRoute({ getParentRoute: () => root, path: "/team", component: lazyRouteComponent(() => import("./team/TeamConsole"), "TeamConsole") });
const recordTalk=createRoute({getParentRoute:()=>root,path:"/record-talk",component:lazyRouteComponent(()=>import("./stage/RecordTalk"),"RecordTalk")});
const meet = createRoute({ getParentRoute: () => root, path: "/meet/$room", component: lazyRouteComponent(() => import("./stage/StageRoom"), "StageRoom") });
const claim = createRoute({ getParentRoute: () => root, path: "/claim/$token", component: ClaimLink });
const quickPay = createRoute({ getParentRoute: () => root, path: "/q/$code", component: lazyRouteComponent(() => import("./public/QuickPayPage"), "QuickPayPage") });
const legacyClaim = createRoute({ getParentRoute: () => root, path: "/claim/conference/$token", component: ClaimLink });
/** A public profile's address (17 Dec 2026): app/<handle>, the same rule as the Worker's. */
const HANDLE = /^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])$/;
const PublicProfile = lazyRouteComponent(() => import("./public/PublicProfile"), "PublicProfile");
const space = createRoute({
  getParentRoute: () => root,
  path: "/$space",
  beforeLoad: ({ params }) => {
    // A workspace (research, review, organize), else a public profile's handle; anything else goes to Research.
    if (!(params.space in SPACES) && !HANDLE.test(params.space.toLowerCase())) throw redirect({ to: "/$space", params: { space: "research" } });
  },
  component: SpaceOrProfile,
});
function SpaceOrProfile() {
  const { space: s } = useParams({ strict: false }) as { space: string };
  return s in SPACES ? <Workspace /> : <PublicProfile />;
}
const page = createRoute({ getParentRoute: () => space, path: "$page" });
/** One item inside a page, e.g. /review/assignments/214 opens the review desk. */
const item = createRoute({ getParentRoute: () => page, path: "$item" });

export const router = createRouter({
  routeTree: root.addChildren([recordTalk,embedded,stageLanding,stageSignIn,completion,assessment,recordings,docsHome,docsArticle,installPage,index, legacyDashboard, preview, signIn, reviewSignIn, organizeSignIn, join, inviteLink, sso, conf, confSubmit, confRegister, nativeGuestAccess, nativeGuestSubmission, nativeGuestRegistration, confApply, legacyApply, passport, passportRegister, access, legacyAccess, legacyRecord, credential, legacyCredential, legacyCertificate, claim, legacyClaim, quickPay, sharedCv, showcase, team, meet, space.addChildren([page.addChildren([item])])]),
  defaultPreload: "intent",
  defaultErrorComponent: RouteError,
});

/**
 * When a screen fails to open (17 Dec 2026). Most often the app was left open through a deploy: then it reloads into
 * the new build by itself (src/app/stale-build.ts). Anything else gets a plain message and Reload, not the raw error.
 */
function RouteError({ error }: { error: unknown }) {
  const stale = isStaleBuild(error);
  // Reloaded once in the last 30 s and still failing: show the message instead of reloading again.
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => {
    if (stale && !reloadOnce()) setGaveUp(true);
  }, [stale]);
  // A real failure goes to Sentry (when it's on: src/lib/sentry.ts).
  useEffect(() => {
    if (!stale) captureError(error, "route");
  }, [stale, error]);
  if (stale && !gaveUp)
    return (
      <div className="grid min-h-dvh place-items-center bg-paper" role="status" aria-busy="true" aria-label="Updating ScholarVault">
        <FestiveLoading />
      </div>
    );
  return (
    <div className="grid min-h-dvh place-items-center bg-paper px-6">
      <div className="flex max-w-sm flex-col items-center gap-3 text-center">
        <p className="text-[17px] font-semibold text-ink">{stale ? "ScholarVault was updated" : "This screen didn't open"}</p>
        <p className="text-[13px] leading-relaxed text-ink-2">{stale ? "Reload to get the new version. Nothing you saved is lost." : "We've been told about it. Reload to try again."}</p>
        <Button className="rounded-full" onClick={() => location.reload()}>Reload</Button>
        {!stale && <TellUs error={error} />}
      </div>
    </div>
  );
}

/** "Tell us what happened" under a crashed screen: a line or two, sent with the error (Sentry, or our crash log). */
function TellUs({ error }: { error: unknown }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [sent, setSent] = useState<"idle" | "sending" | "sent" | "off">("idle");
  if (sent === "sent") return <p className="text-[12.5px] font-medium text-ok">Thank you. The team will look at it.</p>;
  if (sent === "off") return <p className="text-[12.5px] text-ink-3">It didn't send. Try again from Help and feedback once the page opens.</p>;
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-[12.5px] font-medium text-ink-2 underline underline-offset-2">
        Tell us what happened
      </button>
    );
  return (
    <div className="mt-1 flex w-full flex-col gap-2 text-left">
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={2000} placeholder="What were you doing just before?" className="w-full resize-none rounded-xl border border-line-strong bg-surface px-3 py-2 text-[14px] text-ink outline-none focus-visible:ring-2 focus-visible:ring-ring/40" />
      <Button
        size="sm"
        disabled={text.trim().length < 3 || sent === "sending"}
        onClick={async () => {
          setSent("sending");
          setSent((await sendFeedback(text.trim(), error)) ? "sent" : "off");
        }}
      >
        {sent === "sending" ? "Sending…" : "Send to the team"}
      </Button>
    </div>
  );
}

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
