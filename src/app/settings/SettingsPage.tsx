/**
 * Settings: how the app behaves for you. Who you are lives in Profile.
 *
 * Sections as production has them (Account, Appearance, Notifications, Plan, Connected apps,
 * Privacy and data, Help), plus Sounds. A side list on wide screens; on phones a list you tap
 * into, with Back. Each section has its own link (#appearance, #privacy …), so Profile's
 * "Account settings" and old links open the right one.
 *
 * Only what works is here: anything not built yet says so in words, with no control.
 * Display, sounds and the sample are saved on this device, for every workspace.
 */
import { useEffect, useId, useState, type ReactNode } from "react";
import { Link, useParams } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import {
  Bell,
  UsersRound,
  LayoutDashboard,
  Trash2,
  ShieldCheck,
  MonitorSmartphone,
  Mail,
  Globe,
  Cookie,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Compass,
  Contrast,
  Download,
  FlaskConical,
  KeyRound,
  Link2,
  LockKeyhole,
  LogOut,
  Monitor,
  Moon,
  MoveHorizontal,
  Palette,
  PauseCircle,
  Play,
  Square,
  Plug,
  RotateCcw,
  Sun,
  Type,
  UserRound,
  VibrateOff,
  Volume2,
  WalletCards,
  Smartphone,
} from "lucide-react";
import { ShortcutSheet } from "@/components/hairline/shortcut-sheet";
import { openWelcome, startTour } from "@/app/onboarding/onboarding";
import { ReturnGuide } from "../onboarding/ReturnGuide";
import { DeleteAccount } from "./DeleteAccount";
import { CheckoutRecoverySwitch } from "./CheckoutRecoverySwitch";
import { useDemo } from "@/app/demo";
import { FestivalCalendar } from "@/app/admin/FestivalCalendar";
import { AppSettings } from "@/app/install/AppSettings";
import { StorySettings } from "./StorySettings";
import { useIsAdmin,useAccountScope, useMe, useResearch } from "@/app/api";
import { CLERK_ON } from "@/app/clerk";
import { authorizedSpaces,preferenceSubject,readWorkspacePreferences,writeWorkspacePreferences,WORKSPACE_NAMES,type StartupWorkspace,type WorkspacePreferences,type WorkspaceSpace } from "@/app/workspace-preferences";
import { AI_TRAINING_ICON, AiTrainingSwitch, aiTrainingHint, useAiTraining } from "@/chat/privacy-setting";
import { CookieLink } from "@/app/public/PublicFrame";
import { toast } from "@/components/hairline/toast-stack";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { cue, useSounds, type Cue } from "@/app/flow/sound";
import { stopSounds } from "@/components/hairline/ui-sounds";
import { resetFlow } from "@/app/flow/store";
import { resetCv } from "@/app/cv/cv";
import { resetMs } from "@/app/ms/ms";
import { resetRefer } from "@/app/refer/refer";
import { resetRecords } from "@/app/research/records";
import { resetConferences } from "@/app/organizer/conferences";
import { resetProfile, useProfile, useProfilePhoto } from "@/app/profile/profile";
import { useViewer } from "@/app/conference/viewer";
import { hapticSupport } from "@/lib/haptics";
import { resetDisplay, setDisplay, SIZES, useDisplay, type Display } from "@/app/display";
import { setPalette, SWATCHES, setTheme, useTheme, type ThemePref } from "@/app/theme";
import { seasonOn, setFestive, useFestiveSwitch } from "@/components/fx/festive";
import { accountsOn, openAccount, signOut } from "@/app/account";
import { shortcutsFor } from "@/app/shortcuts";

type SectionId = "account" | "stories" | "workspace" | "app" | "appearance" | "sounds" | "notifications" | "plan" | "connections" | "privacy" | "help";
const SECTIONS: { id: SectionId; label: string; icon: typeof Bell; line: string }[] = [
  { id: "account", label: "Account", icon: UserRound, line: "Sign-in, security and devices" },
  { id: "stories", label: "Research Stories", icon: Globe, line: "Reading interests, regions and source suggestions" },
  { id: "workspace", label: "Workspace", icon: LayoutDashboard, line: "Starting workspace and where you left off" },
  { id: "app", label: "App", icon: Smartphone, line: "Install, permissions, sound and haptics" },
  { id: "appearance", label: "Appearance", icon: Palette, line: "Theme, size and reading aids" },
  { id: "sounds", label: "Sounds", icon: Volume2, line: "Short sounds for a few moments" },
  { id: "notifications", label: "Notifications", icon: Bell, line: "Where updates reach you" },
  { id: "plan", label: "Plan and billing", icon: WalletCards, line: "Your plan, credits and invites" },
  { id: "connections", label: "Connected apps", icon: Plug, line: "Sign-in accounts and research sources" },
  { id: "privacy", label: "Privacy and data", icon: LockKeyhole, line: "Who sees you, your data, deleting" },
  { id: "help", label: "Help", icon: CircleHelp, line: "Shortcuts, help and what's new" },
];
const isSection = (h: string): h is SectionId => SECTIONS.some((s) => s.id === h);

/** The open section, kept in the address's #hash. "" means none chosen (the phone list). */
function useSection(): [SectionId | "", (id: SectionId | "") => void] {
  const read = () => {
    const h = location.hash.slice(1);
    return isSection(h) ? h : "";
  };
  const [id, setId] = useState<SectionId | "">(read);
  useEffect(() => {
    const on = () => setId(read());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const go = (next: SectionId | "") => {
    history.replaceState(history.state, "", next ? `#${next}` : location.pathname + location.search);
    setId(next);
  };
  return [id, go];
}

export function SettingsPage() {
  const [requestedSection, go] = useSection();
  const {space} = useParams({strict:false}) as {space?:string};
  const research=space==="research";
  const me = useMe();
  const accountScope=useAccountScope();
  const subject=preferenceSubject(me,accountScope,CLERK_ON);
  const spaces=authorizedSpaces(subject?me.data?.workspaces:null);
  const multi=!!subject&&spaces.length>1;
  const section=(requestedSection==="workspace"&&!multi||requestedSection==="stories"&&!research)?"":requestedSection;
  useEffect(()=>{
    if(requestedSection==="workspace"&&!multi&&!me.isLoading)go("");
  },[requestedSection,multi,me.isLoading]); // eslint-disable-line react-hooks/exhaustive-deps
  const [filter,setFilter] = useState("");
  const visible=SECTIONS.filter(s=>(s.id!=="workspace"||multi)&&(s.id!=="stories"||research));
  const filtered = visible.filter(s=>(s.label+" "+s.line+" "+({account:"password email two factor profile sessions",help:"guide tour",appearance:"dark oled black gold cyan mint blue violet rose accent color font text contrast",sounds:"audio volume",privacy:"delete account"} as Record<string,string>)[s.id]).toLowerCase().includes(filter.trim().toLowerCase()));
  const shown = section || "account";
  const S = SECTIONS.find((s) => s.id === shown)!;

  return (
    <div className="mx-auto w-full max-w-5xl">
      {!section && <div className="mb-3 md:hidden"><input type="search" aria-label="Find a setting" value={filter} onChange={e=>setFilter(e.target.value)} placeholder="Find a setting" className="min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-base"/>{!filtered.length && <p role="status" className="p-3 text-sm">No settings match. Try another word.</p>}</div>}
      {/* Phones: the list, or one section with Back. */}
      <div className="md:hidden">
        <AnimatePresence mode="popLayout" initial={false}>
          {section ? (
            <motion.div key={section} initial={{ x: 24, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 24, opacity: 0 }} transition={{ type: "spring", stiffness: 420, damping: 38 }}>
              <button type="button" onClick={() => go("")} className="mb-3 -ml-1 inline-flex h-9 items-center gap-1 rounded-lg px-1.5 text-[13px] font-medium text-ink-2 hover:text-ink">
                <ChevronLeft className="size-4" /> Settings
              </button>
              <Body id={shown} />
            </motion.div>
          ) : (
            <motion.ul key="list" initial={{ x: -24, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: -24, opacity: 0 }} className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
              {filtered.map((s) => (
                <li key={s.id}>
                  <button type="button" onClick={() => go(s.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left">
                    <Icon icon={s.icon} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[14px] font-medium text-ink">{s.label}</span>
                      <span className="block text-[12px] text-ink-2">{s.line}</span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-ink-3" />
                  </button>
                </li>
              ))}
            </motion.ul>
          )}
        </AnimatePresence>
      </div>

      {/* Wider: the side list and the open section. */}
      <div className="hidden gap-6 md:grid md:grid-cols-[220px_minmax(0,1fr)]">
        <nav aria-label="Settings sections" className="sticky top-4 self-start">
          <ul className="flex flex-col gap-0.5">
            {visible.map((s) => {
              const on = s.id === shown;
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    aria-current={on ? "page" : undefined}
                    onClick={() => go(s.id)}
                    className={cn("relative flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] transition-colors", on ? "font-medium text-ink" : "text-ink-2 hover:bg-sunken/70 hover:text-ink")}
                  >
                    {on && <motion.span layoutId="settings-on" className="absolute inset-0 rounded-lg bg-sunken" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
                    <s.icon className="relative size-4 shrink-0" />
                    <span className="relative">{s.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="min-w-0">
          <header className="mb-4">
            <h2 className="text-[18px] font-semibold tracking-[-0.01em] text-ink">{S.label}</h2>
            <p className="text-[12.5px] text-ink-3">{S.line}</p>
          </header>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={shown} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.16 }}>
              <Body id={shown} />
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

function Body({ id }: { id: SectionId }) {
  switch (id) {
    case "account":
      return <Account />;
    case "stories":
      return <StorySettings />;
    case "workspace":
      return <WorkspaceSettings />;
    case "app":
      return <AppSettings />;
    case "appearance":
      return <Appearance />;
    case "sounds":
      return <Sounds />;
    case "notifications":
      return <Notifications />;
    case "plan":
      return <Plan />;
    case "connections":
      return <Connections />;
    case "privacy":
      return <Privacy />;
    case "help":
      return <Help />;
  }
}

/* ── pieces ───────────────────────────────────────────────── */

function Icon({ icon: I }: { icon: typeof Bell }) {
  return (
    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-sunken text-ink-2">
      <I className="size-4" />
    </span>
  );
}

function Group({ title, children, foot }: { title?: string; children: ReactNode; foot?: ReactNode }) {
  return (
    <section className="mb-4 overflow-hidden rounded-2xl border border-line bg-surface">
      {title && <h3 className="border-b border-line px-4 py-2.5 text-[12px] font-medium text-ink-3">{title}</h3>}
      <div className="divide-y divide-line">{children}</div>
      {foot && <p className="border-t border-line px-4 py-2.5 text-[11.5px] text-ink-3">{foot}</p>}
    </section>
  );
}

function Row({ icon, label, hint, children }: { icon?: typeof Bell; label: ReactNode; hint?: ReactNode; children?: ReactNode }) {
  const I = icon;
  return (
    <div className="flex flex-col gap-2.5 px-4 py-3 sm:flex-row sm:items-center sm:gap-3">
      <div className="flex min-w-0 flex-1 items-start gap-3">
        {I && <I className="mt-0.5 size-4 shrink-0 text-ink-3" />}
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-ink">{label}</p>
          {hint && <p className="text-[12px] text-ink-3">{hint}</p>}
        </div>
      </div>
      {children && <div className="flex shrink-0 items-center gap-2 sm:justify-end">{children}</div>}
    </div>
  );
}

/** Only a real, multi-workspace account sees this section. Preferences remain on
 * this browser; the immutable authenticated account owns the stored choices. */
function WorkspaceSettings(){
  const radioGroup=useId();
  const me=useMe();
  const scope=useAccountScope();
  const subject=preferenceSubject(me,scope,CLERK_ON);
  const spaces=authorizedSpaces(subject?me.data?.workspaces:null);
  const [,refresh]=useState(0);
  useEffect(()=>{
    const change=()=>refresh(v=>v+1);
    window.addEventListener("storage",change);
    window.addEventListener("sv:workspace-preferences",change);
    return()=>{window.removeEventListener("storage",change);window.removeEventListener("sv:workspace-preferences",change);};
  },[]);
  if(!subject||spaces.length<2)return null;
  const pref=readWorkspacePreferences(subject,spaces);
  const save=(mutate:(p:WorkspacePreferences)=>WorkspacePreferences)=>{
    const next=mutate(readWorkspacePreferences(subject,spaces));
    if(!writeWorkspacePreferences(subject,spaces,next))toast("Couldn't save this preference", {description:"Browser storage may be unavailable. Check your browser settings."});
    else refresh(v=>v+1);
  };
  const options:StartupWorkspace[]=["last",...spaces];
  const select=(startup:StartupWorkspace)=>save(current=>({...current,startup}));
  const setResume=(space:WorkspaceSpace,on:boolean)=>save(current=>{
    const pages={...current.pages};if(!on)delete pages[space];
    return {...current,resume:{...current.resume,[space]:on},pages};
  });
  return <div aria-label="Workspace preferences">
    <Group title="Open ScholarVault" foot="Used when you sign in normally or open the app. A specific invitation, meeting, or direct link still opens its destination.">
      <fieldset className="space-y-1 p-3">
        <legend className="px-1 text-[13px] font-semibold text-ink">Starting workspace</legend>
        {options.map(option=><label key={option} className={cn("flex min-w-0 cursor-pointer items-start gap-3 rounded-xl border px-3 py-3",pref.startup===option?"border-brand/40 bg-brand-wash/30":"border-transparent hover:bg-sunken")}>
          <input type="radio" name={`workspace-startup-${radioGroup}`} value={option} checked={pref.startup===option} onChange={()=>select(option)} className="mt-0.5 size-4 shrink-0 accent-brand"/>
          <span className="min-w-0 flex-1"><span className="flex flex-wrap items-center gap-2 text-[13px] font-medium text-ink">{option==="last"?"Last used":WORKSPACE_NAMES[option]}{option==="last"&&<span className="rounded-full bg-sunken px-2 py-0.5 text-[10px] font-medium text-ink-2">Recommended</span>}</span><span className="mt-0.5 block text-xs text-ink-2">{option==="last"?"Return to the workspace you used most recently.":`Always start in the ${WORKSPACE_NAMES[option]} workspace.`}</span></span>
        </label>)}
      </fieldset>
    </Group>
    <Group title="Resume where you left off" foot="Only supported dashboard and list pages are remembered. Meetings, individual records, drafts, editing screens and links with extra details always open explicitly.">
      {spaces.map(space=><Row key={space} label={WORKSPACE_NAMES[space]} hint={pref.resume[space]?"Open its last supported page when entering this workspace.":"Open its home or overview."}><Switch aria-label={`Resume ${WORKSPACE_NAMES[space]} workspace`} checked={pref.resume[space]===true} onCheckedChange={on=>setResume(space,on)}/></Row>)}
    </Group>
    <p className="px-1 text-xs text-ink-3">Saved for your account in this browser. If your workspace access changes, ScholarVault returns you to Research. You can change these choices any time.</p>
  </div>;
}

/** A link to a page in the current workspace, styled as a button. */
function PageButton({ page, hash, children }: { page: string; hash?: string; children: ReactNode }) {
  const { space = "research" } = useParams({ strict: false }) as { space?: string };
  return (
    <Button size="sm" variant="outline" render={<Link to="/$space/$page" params={{ space, page }} hash={hash} />}>
      {children}
    </Button>
  );
}

/* ── Account ──────────────────────────────────────────────── */

function Account() {
  const v = useViewer();
  const p = useProfile();
  const photo = useProfilePhoto();
  const name = v.name || p.printName;
  const on = accountsOn();
  return (
    <>
      <Group>
        <div className="flex items-center gap-3 px-4 py-4">
          <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-full bg-sunken text-[15px] font-semibold text-ink-2">
            {photo ? <img src={photo} alt="" className="size-full object-cover" /> : name.split(/\s+/).map((s) => s[0]).join("").slice(0, 2)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-semibold text-ink">{name}</p>
            <p className="truncate text-[12.5px] text-ink-3">{v.email || "No email: not signed in"}</p>
          </div>
          {v.sample && <span className="rounded bg-sunken px-1.5 py-px text-[10px] font-medium text-ink-3">Sample</span>}
        </div>
        <Row icon={UserRound} label="Your profile" hint="Your photo, the name on your certificates, affiliation, ORCID iD, positions and degrees.">
          <PageButton page="profile">Edit profile</PageButton>
        </Row>
      </Group>
      <Group title="Sign-in and security" foot={on ? "Each opens your account, handled by Clerk, our sign-in provider." : "Preview mode: sign-in is off here, so these say what they'd do."}>
        <Row icon={Mail} label="Email addresses" hint="Your sign-in email, and a backup in case you lose access to it.">
          <Button size="sm" variant="outline" onClick={openAccount}>
            Manage
          </Button>
        </Row>
        <Row icon={KeyRound} label="Password" hint="Change your password. Passkeys show here too once they are switched on for ScholarVault.">
          <Button size="sm" variant="outline" onClick={openAccount}>
            Change
          </Button>
        </Row>
        <Row icon={ShieldCheck} label="Two-step verification" hint="A code from an authenticator app as well as your password. Recommended; shows in your account once it is switched on for ScholarVault.">
          <Button size="sm" variant="outline" onClick={openAccount}>
            Set up
          </Button>
        </Row>
        <Row icon={MonitorSmartphone} label="Devices and sessions" hint="Where you're signed in now. Sign out of any you don't recognise.">
          <Button size="sm" variant="outline" onClick={openAccount}>
            Review
          </Button>
        </Row>
        <Row icon={LogOut} label="Sign out" hint="On this device only.">
          <Button size="sm" variant="outline" onClick={signOut}>
            Sign out
          </Button>
        </Row>
      </Group>
    </>
  );
}

/* ── Appearance ───────────────────────────────────────────── */

const THEMES: { id: ThemePref; label: string; icon: typeof Sun }[] = [
  { id: "light", label: "Light", icon: Sun },
  { id: "dark", label: "Dark", icon: Moon },
  { id: "system", label: "Same as device", icon: Monitor },
];

const AIDS: { k: keyof Omit<Display, "size">; icon: typeof Contrast; title: string; line: string }[] = [
  { k: "contrast", icon: Contrast, title: "High contrast", line: "Darker text and stronger borders" },
  { k: "spacing", icon: MoveHorizontal, title: "Reading spacing", line: "More room between letters, words and lines" },
  { k: "links", icon: Link2, title: "Underline links", line: "Every link is underlined" },
  { k: "motion", icon: PauseCircle, title: "Less motion", line: "Turns off transitions and smooth scrolling" },
  { k: "noHaptics", icon: VibrateOff, title: "No vibration", line: "Phones stop the small taps when you press buttons" },
];

function Appearance() {
  const highlightGroup = useId();
  const d = useDisplay();
  const theme = useTheme();
  const festive = useFestiveSwitch();
  const admin = useIsAdmin();
  return (
    <>
      <Group foot={seasonOn() ? "In season now. Turns the decorations and greetings off on this device." : "Shows on festivals where you are: Christmas, New Year, Pongal, Diwali, Eid and more."}>
        <label className="flex items-center justify-between gap-3 px-4 py-3">
          <span>
            <span className="block text-[13px] font-medium text-ink">Season's decorations</span>
            <span className="block text-[12px] text-ink-3">Festival decorations and greetings for your region, and confetti when something good happens</span>
          </span>
          <Switch checked={festive} onCheckedChange={setFestive} aria-label="Season's decorations" className="shrink-0" />
        </label>
      </Group>
      {/* The festival calendar, for the platform admin only (13 Dec 2026): src/app/admin/FestivalCalendar.tsx. */}
      {admin && (
        <div className="flex flex-col gap-2">
          <p className="px-1 text-[12px] font-semibold text-ink-2">Festival calendar · ScholarVault team only</p>
          <FestivalCalendar />
        </div>
      )}
      <Group foot="Saved on this device, for Research, Review and Organizer alike.">
        <div className="px-4 py-3">
          <p className="mb-1 flex items-center gap-1.5 text-[13px] font-medium text-ink">
            <Moon className="size-3.5 text-ink-3" /> Theme
          </p>
          <p className="mb-3 text-xs text-ink-3">The account menu switches it too. Same as device follows your system.</p>
          <div role="radiogroup" aria-label="Theme" className="grid grid-cols-3 gap-2">
            {THEMES.map((t) => {
              const on = theme.pref === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setTheme(t.id)}
                  className={cn("flex flex-col items-center gap-1.5 rounded-xl border px-1 py-2.5 text-center transition-colors", on ? "border-ink bg-ink text-paper" : "border-line bg-paper text-ink hover:bg-sunken")}
                >
                  <t.icon className="size-4" />
                  <span className="text-[11px] font-medium">{t.label}</span>
                </button>
              );
            })}
          </div>
          <div className="mt-4 flex items-center justify-between gap-3">
            <div><p className="text-[13px] font-medium">OLED black</p>
              <p className="mt-1 text-xs text-ink-2">Use pure black backgrounds in dark mode.</p></div>
            <Switch aria-label="OLED black" checked={theme.oled} onCheckedChange={on => setPalette(theme.accent, on)} />
          </div>
          <fieldset className="mt-4 min-w-0">
            <legend className="text-[13px] font-medium">Accent color · {theme.accent}</legend>
            <div className="mt-2 grid max-w-sm grid-cols-6">
              {(Object.keys(SWATCHES) as (keyof typeof SWATCHES)[]).map(color => (
                <label key={color} className="relative grid h-11 cursor-pointer place-items-center" title={color}>
                  <input type="radio" name={highlightGroup} aria-label={color} checked={theme.accent===color} onChange={() => setPalette(color,theme.oled)} className="peer sr-only" />
                  <span style={{background:SWATCHES[color]}} className="grid size-7 place-items-center rounded-full border border-black/15 text-sm font-bold text-black peer-checked:ring-2 peer-checked:ring-ink peer-checked:ring-offset-2 peer-checked:ring-offset-surface peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4">{theme.accent===color && "✓"}</span>
                </label>
              ))}
            </div>
          </fieldset>
        </div>
        <div className="px-4 py-3">
          <p className="mb-1 flex items-center gap-1.5 text-[13px] font-medium text-ink">
            <Type className="size-3.5 text-ink-3" /> Size
          </p>
          <p className="mb-3 text-xs text-ink-3">Scales text, widgets and icons together. Compact fits more on a phone.</p>
          <div role="radiogroup" aria-label="Size" className="grid grid-cols-4 gap-2">
            {SIZES.map((s, i) => {
              const on = d.size === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setDisplay({ size: s.id })}
                  className={cn("flex flex-col items-center gap-1 rounded-xl border px-1 py-2.5 text-center transition-colors", on ? "border-ink bg-ink text-paper" : "border-line bg-paper text-ink hover:bg-sunken")}
                >
                  <span className="font-semibold leading-none" style={{ fontSize: 13 + i * 3 }}>
                    Aa
                  </span>
                  <span className="text-[11px] font-medium">{s.label}</span>
                  <span className={cn("hidden text-[10px] leading-tight sm:block", on ? "text-paper/70" : "text-ink-3")}>{s.hint}</span>
                </button>
              );
            })}
          </div>
        </div>
      </Group>
      <Group title="Reading aids" foot="Your system's reduced-motion setting is always followed as well.">
        {AIDS.filter(a => a.k !== "noHaptics" || hapticSupport() !== "unavailable").map((a) => (
          <label key={a.k} className="flex cursor-pointer items-center gap-3 px-4 py-3">
            <a.icon className="size-4 shrink-0 text-ink-3" />
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-medium text-ink">{a.title}</span>
              <span className="block text-xs text-ink-3">{a.line}</span>
            </span>
            <Switch checked={d[a.k]} onCheckedChange={(v) => setDisplay({ [a.k]: v })} />
          </label>
        ))}
      </Group>
      <div className="flex justify-end">
        <Button size="sm" variant="ghost" onClick={() => { resetDisplay(); setPalette("Gold",false); }}>
          <RotateCcw /> Reset appearance
        </Button>
      </div>
    </>
  );
}

/* ── Sounds ───────────────────────────────────────────────── */

/** How long each cue sounds, so its button shows Stop while it plays. */
const CUES: { id: Cue; label: string; when: string; ms: number }[] = [
  { id: "christmas", label: "Christmas opening", when: "Jingle Bells during holiday loading", ms: 2600 },
  { id: "chime", label: "Notification", when: "Something for you arrives", ms: 1100 },
  { id: "gift", label: "Festival gift", when: "Your festival gift shakes", ms: 800 },
  { id: "unwrap", label: "Gift opened", when: "Today's day is ticked, or the gift unwraps", ms: 1200 },
  { id: "paid", label: "Paid", when: "A payment goes through", ms: 700 },
  { id: "copied", label: "Copied", when: "A link or number is copied, a change ticked off", ms: 400 },
  { id: "card", label: "Certificate", when: "A certificate arrives or is re-issued", ms: 600 },
  { id: "sent", label: "Sent", when: "A file or request goes to the other side", ms: 400 },
  { id: "error", label: "Didn't work", when: "A payment is declined", ms: 600 },
];

function Sounds() {
  const [on, setOn] = useSounds();
  // The cue playing now: its button reads Stop until it ends (17 Dec 2026: it used to stay on Play).
  const [playing, setPlaying] = useState<Cue | null>(null);
  useEffect(() => {
    if (!playing) return;
    const t = window.setTimeout(() => setPlaying(null), CUES.find((c) => c.id === playing)?.ms ?? 900);
    return () => window.clearTimeout(t);
  }, [playing]);
  const toggle = (id: Cue) => {
    stopSounds();
    if (playing === id) return setPlaying(null);
    cue(id, true);
    setPlaying(id);
  };
  return (
    <Group foot="On unless you turn them off. Everything they mark is also shown on screen. On an iPhone, the silent switch mutes them.">
      <label className="flex cursor-pointer items-center gap-3 px-4 py-3">
        <Volume2 className="size-4 shrink-0 text-ink-3" />
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-medium text-ink">Play sounds</span>
          <span className="block text-xs text-ink-3">Short, quiet sounds for a few moments</span>
        </span>
        <Switch checked={on} onCheckedChange={setOn} aria-label="Play sounds" />
      </label>
      <ul className="grid gap-px bg-line sm:grid-cols-2">
        {CUES.map((c) => (
          <li key={c.id} className="flex items-center gap-3 bg-surface px-4 py-2.5">
            <span className="min-w-0 flex-1">
              <span className={cn("block text-[13px] font-medium", on ? "text-ink" : "text-ink-3")}>{c.label}</span>
              <span className="block text-[11px] text-ink-3">{c.when}</span>
            </span>
            <Button size="xs" variant={playing === c.id ? "secondary" : "ghost"} onClick={() => toggle(c.id)} aria-pressed={playing === c.id} aria-label={playing === c.id ? `Stop the ${c.label} sound` : `Play the ${c.label} sound`}>
              {playing === c.id ? <Square className="fill-current" /> : <Play />} {playing === c.id ? "Stop" : "Play"}
            </Button>
          </li>
        ))}
      </ul>
    </Group>
  );
}

/* ── Notifications ────────────────────────────────────────── */

function Notifications() {
  return (
    <Group foot="Checkout reminders respect your email preferences. Other email notification controls are not available here yet.">
      <Row icon={Bell} label="In the app" hint="Papers, certificates, payments, reviews, deadlines and checks all arrive in your Inbox.">
        <PageButton page="inbox">Open Inbox</PageButton>
      </Row>
      <Row icon={Volume2} label="A sound when one arrives" hint="On by default. Turn it off in Sounds." />
      <Row icon={Mail} label="Checkout recovery reminders" hint="Allow one reminder for an unfinished Gold or credit-pack purchase. Email is sent only if your email preferences permit it.">
        <CheckoutRecoverySwitch />
      </Row>
    </Group>
  );
}

/* ── Plan and billing ─────────────────────────────────────── */

function Plan() {
  return (
    <Group>
      <Row icon={WalletCards} label="Plan and credits" hint="What your plan includes, the credits you have left, and receipts.">
        <PageButton page="plan">Open</PageButton>
      </Row>
      <Row icon={UserRound} label="Invite a colleague" hint="Share your code; you both get credits once they send their first paper.">
        <PageButton page="invite">Invite</PageButton>
      </Row>
    </Group>
  );
}

/* ── Connected apps ───────────────────────────────────────── */

function Connections() {
  return (
    <Group>
      <Row icon={Plug} label="Research sources" hint="ORCID, OpenAlex, Crossref, Zotero and the other sources for your library and profile.">
        <PageButton page="connectors">Connectors</PageButton>
      </Row>
      <Row icon={KeyRound} label="Sign-in accounts" hint="Google, ORCID or LinkedIn: the accounts you can sign in with.">
        <Button size="sm" variant="outline" onClick={openAccount}>
          Manage
        </Button>
      </Row>
    </Group>
  );
}

/* ── Privacy and data ─────────────────────────────────────── */

function resetSample() {
  resetFlow();
  resetProfile();
  resetCv();
  resetMs();
  resetRefer();
  resetRecords();
  resetConferences();
  try {
    localStorage.removeItem("sv:showcase:v1");
  } catch {
    /* private mode */
  }
  toast("Sample reset", { description: "Papers, certificates, the inbox, your profile, showcase, CV and manuscript are back to the start." });
}

function Privacy() {
  const v = useViewer();
  const [demo] = useDemo();
  const account = useMe();
  const records = useResearch();
  const downloadData = () => {
    if (!account.data || !records.data) return toast.error("Your records are unavailable. Please ask Help for an account export.");
    const data = JSON.stringify({account:account.data, research:records.data},null,2);
    const url = URL.createObjectURL(new Blob([data],{type:"application/json"}));
    const a = Object.assign(document.createElement("a"),{href:url,download:"scholarvault-summary.json"});
    a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  const [deleting, setDeleting] = useState(false);
  const ai = useAiTraining();
  return (
    <>
      <Group title="Who can see you">
        <Row icon={Globe} label="Public profile and visibility" hint="Manage your public page and decide who can see each field in Profile.">
          <PageButton page="profile">Open Profile</PageButton>
        </Row>
        <Row icon={UsersRound} label="Organizers you submit to" hint="See your name, affiliation, country and account email, so they can reach you about your paper. Needed to take part, so it can't be turned off." />
      </Group>
      <Group title="Your data">
        <Row icon={AI_TRAINING_ICON} label="Save my chats to improve answers" hint={aiTrainingHint(ai.on)}>
          <AiTrainingSwitch on={ai.on} set={(v) => void ai.set(v)} />
        </Row>
        <Row icon={Download} label="Account summary" hint="Download your account details and a list of papers and certificates. Contact Help for a full export.">
          {account.data && records.data ? <Button size="sm" variant="outline" onClick={downloadData}>Download</Button> : <PageButton page="help">Request</PageButton>}
        </Row>
        <Row icon={Cookie} label="Cookies and tracking" hint="Essential cookies remember sign-in and preferences. Optional analytics counts visits, research steps and verified purchases only if you enable it."><CookieLink/></Row>
        <Row icon={CircleHelp} label="Ask about your data" hint="What we hold, correcting it, or removing something: write to us from Help and feedback.">
          <PageButton page="help">Write to us</PageButton>
        </Row>
        {demo && <Row icon={FlaskConical} label="Reset the sample" hint="Puts the sample papers, certificate corrections, notifications, profile, showcase, CV and manuscript back to the start.">
          <Button size="sm" variant="outline" onClick={resetSample}>
            <RotateCcw /> Reset
          </Button>
        </Row>}
      </Group>
      <Group title="Leaving">
        <Row icon={Trash2} label="Delete your account" hint="Your profile, library, Showcase and sign-in. Issued certificates stay checkable. You'll be asked to confirm.">
          <Button size="sm" variant="destructive-outline" onClick={() => setDeleting(true)}>
            Delete…
          </Button>
        </Row>
      </Group>
      <DeleteAccount open={deleting} onOpenChange={setDeleting} email={v.email} onDownload={downloadData} />
    </>
  );
}

/* ── Help ─────────────────────────────────────────────────── */

function Help() {
  const {space} = useParams({strict:false}) as {space?:string};
  return (
    <>
      <Group title="Getting started">
        <Row icon={Compass} label="Take the tour" hint="A one-minute look round this workspace, from the first menu row to your account.">
          <Button size="sm" variant="outline" onClick={startTour}>
            Start
          </Button>
        </Row>
        {space==="research" && <Row icon={UserRound} label="Set up your profile" hint="The three steps a new account sees: your name as it prints, where you work, what you research.">
          <Button size="sm" variant="outline" onClick={openWelcome}>
            Open
          </Button>
        </Row>}
      </Group>
      {space==="research" && <ReturnGuide replay/>}
      <Group>
        <Row icon={CircleHelp} label="Help and feedback" hint="Answers, and a way to tell us what's wrong or missing.">
          <PageButton page="help">Open</PageButton>
        </Row>
        <Row icon={Bell} label="What's new" hint="Every change, newest first.">
          <PageButton page="new">Open</PageButton>
        </Row>
      </Group>
      <ShortcutSheet groups={shortcutsFor()} className="!max-w-none" />
    </>
  );
}
