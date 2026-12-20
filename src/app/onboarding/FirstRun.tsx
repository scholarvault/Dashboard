import {useSidebar} from "@/components/hairline/sidebar";
/**
 * Everything a new researcher meets once, mounted beside the workspace:
 *
 *   Welcome        set up your profile (Welcome.tsx); opens on the first visit to Research
 *   Tour           Hairline Tour line: one hairline frame glides from the sidebar's Home to the
 *                  account menu, the card riding along; the page stays usable underneath.
 *                  Desktop shows the sidebar; phones the dock; tablets (sidebar in a drawer) the
 *                  menu button. Steps whose target isn't on screen are left out.
 *   ProfileNudge   "Finish your profile" on Home, for anyone who skipped or left gaps: the
 *                  Hairline Onboarding checklist, folded to its ring; "Later" hides it three days
 *
 * Research workspace only for now: Review and Organize have their own first steps.
 */
import { useAccount } from "../account-state";
import { usePhoto } from "@/app/clerk";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { AnimatePresence, motion } from "motion/react";
import { OnboardingChecklist } from "@/components/hairline/onboarding-checklist";
import { TourLine, type TourStep } from "@/components/hairline/tour-line";
import { busy } from "@/app/help/UpdateNotice";
import { whenCalm } from "@/lib/calm";
import { useProfile } from "@/app/profile/profile";
import { onOpen, profileTasks, setOnboarding, snoozeNudge, useOnboarding } from "./onboarding";
import { Welcome } from "./Welcome";

/** On screen and not inside a closed drawer. */
function shown(el: Element | null): el is HTMLElement {
  if (!el || el.closest("[inert]")) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && r.right > 0 && r.left < window.innerWidth && r.bottom > 0 && r.top < window.innerHeight + 400;
}
/** The first of these selectors with something on screen. */
const first = (...selectors: string[]) => () => {
  for (const s of selectors) for (const el of document.querySelectorAll(s)) if (shown(el)) return el;
  return null;
};

const STEPS: TourStep[] = [
  { target: first('[data-row-id="home"]', 'button[aria-label="Home"]'), side: "right", title: "Home", body: "Your day at a glance: what's due, papers in review and what changed since you were last here." },
  { target: first('[data-row-id="ask"]', 'button[aria-label="Ask"]'), side: "right", title: "Ask AI", body: "Ask about the screen you're on: a call for papers, a review, a certificate." },
  { target: first('[data-row-id="inbox"]', 'button[aria-label="Inbox"]'), side: "right", title: "Inbox", body: "Messages from organizers, review results and new certificates arrive here." },
  { target: first('[data-row-id="participate"]', 'button[aria-label="Papers"]'), side: "right", title: "Your conferences and papers", body: "Conferences you've joined, papers you've sent and the certificates they earned." },
  { target: first('[data-row-id="tools"]'), side: "right", title: "Research tools", body: "Check a conference before you submit, audit your citations, polish an abstract, build your CV." },
  { target: first('[data-row-id="library"]'), side: "right", title: "Library", body: "Your Showcase, your research numbers and the Research Vault, where your papers are kept." },
  { target: () => (first('[data-row-id="tools"]')() ? null : first('[aria-label="Open sidebar"]')()), title: "Everything else", body: "The menu holds every tool and your library." },
  { target: first('[data-tour="demo"]'), side: "right", title: "See a busy account", body: "Turn Demo data on to see the workspace with papers in flight. Turn it off for your own." },
  { target: first('aside button[aria-label^="Account"]'), side: "right", title: "You", body: "Your profile, plan, settings and keyboard shortcuts. Take this tour again from Settings → Help." },
];

/** The tour for a reviewer: where papers arrive, how to review fairly, and the credit it earns. */
const REVIEWER_STEPS: TourStep[] = [
  { target: first('[data-row-id="overview"]', 'button[aria-label="Overview"]'), side: "right", title: "Overview", body: "Papers waiting for you, what's due this week and how your reviews have landed." },
  { target: first('[data-row-id="assignments"]', 'button[aria-label="Assignments"]'), side: "right", title: "Assignments", body: "Papers a chair has given you. Each opens only after you've declared any conflict." },
  { target: first('[data-row-id="invitations"]', 'button[aria-label="Invitations"]'), side: "right", title: "Invitations", body: "Conferences asking you to review. Accept, decline, or set when you're free." },
  { target: first('[data-row-id="reviewing"]'), side: "right", title: "Reviewing well", body: "The guidelines and score anchors, and your conflicts and expertise, so you get papers you can judge." },
  { target: first('[data-row-id="record"]', 'button[aria-label="Record"]'), side: "right", title: "Your record", body: "Certificates, ORCID credit, and the conferences you can rate for other researchers, anonymously." },
  { target: first('[data-tour="demo"]'), side: "right", title: "See a busy account", body: "Turn Demo data on to see the workspace with reviews in flight. Turn it off for your own." },
  { target: first('aside button[aria-label^="Account"]'), side: "right", title: "You", body: "Your profile, settings and shortcuts. Take this tour again from Settings → Help." },
];

/** The tour for an organizer: everything above the conference, then the conference itself. */
const ORGANIZER_STEPS: TourStep[] = [
  { target: first('[data-row-id="overview"]', 'button[aria-label="Overview"]'), side: "right", title: "Overview", body: "Every conference you run, by phase, with what needs you today." },
  { target: first('[data-row-id="inbox"]', 'button[aria-label="Inbox"]'), side: "right", title: "Inbox", body: "Questions from authors, payment proofs, bounced emails and requests, in one list." },
  { target: first('[data-row-id="messages"]'), side: "right", title: "Messages", body: "Write to authors, delegates or reviewers across your conferences, and see what was delivered." },
  { target: first('[data-row-id="money"]'), side: "right", title: "Money", body: "Payment links, invoices and the ledger, for the ScholarVault team." },
  { target: first('[data-row-id="stage"]'), side: "right", title: "Virtual Stage", body: "Run sessions on your own video account: Cloudflare RealtimeKit, LiveKit or your usual meeting link." },
  { target: first('[data-row-id="connectors"]'), side: "right", title: "Connectors", body: "Email, payments, analytics and the rest, connected once and used by every conference." },
  { target: first('[data-row-id="conference"]'), side: "right", title: "Your conference", body: "Abstracts, reviewers, people, registrations, certificates and settings for the conference that's open." },
  { target: first('[data-tour="search"]', 'button[aria-label="Search"]'), side: "right", title: "Search, or ask", body: "Jump to any paper, person or page, and get quick answers about your data. Ctrl+K from anywhere." },
  { target: first('[data-tour="demo"]'), side: "right", title: "See a busy conference", body: "Turn Demo data on to see a conference in full swing. Turn it off for your own." },
  { target: first('aside button[aria-label^="Account"]'), side: "right", title: "You", body: "Your profile, settings and shortcuts. Take this tour again from Settings → Help." },
];

const STEPS_FOR: Record<string, TourStep[]> = { researcher: STEPS, reviewer: REVIEWER_STEPS, organizer: ORGANIZER_STEPS };

export function FirstRun({ role, page, accountName }: { role: string; page: string; accountName: string }) {
  const ob = useOnboarding();
  const account = useAccount();
  const researcher = role === "researcher";
  const [welcome, setWelcome] = useState(false);
  const [tour, setTour] = useState(false);
  const [steps, setSteps] = useState<TourStep[]>([]);
  const [at, setAt] = useState(0);

  // First visit to Research: the welcome, once the page has had a moment to settle.
  useEffect(() => {
    if (!researcher || ob.welcome || page !== "home" || (account.kind !== "new" && account.kind !== "preview")) return;
    const t = window.setTimeout(() => setWelcome(true), 600);
    return () => window.clearTimeout(t);
  }, [researcher, page, ob.welcome, account.kind]);

  const {drawer, setDrawerOpen}=useSidebar();
  const [starting,start]=useState(false);
  useEffect(()=>onOpen(o=>{
    if(o==="welcome")return setWelcome(true);
    if(drawer)setDrawerOpen(true);
    start(true);
  }),[drawer,setDrawerOpen]);
  useEffect(()=>{
    if(!starting)return;
    const timer=window.setTimeout(()=>{
      const live=(STEPS_FOR[role]??STEPS).filter(s=>typeof s.target==="function"&&s.target());
      setSteps(live);setAt(0);setTour(!!live.length);start(false);
      if(drawer&&!live.length)setDrawerOpen(false);
    },drawer?380:0);
    return ()=>clearTimeout(timer);
  },[starting,role,drawer,setDrawerOpen]);

  // The screen changed under the tour (a phone turned, a window resized past the sidebar): if this
  // step's target has gone, end the tour rather than leave the frame round nothing.
  useEffect(() => {
    if (!tour) return;
    const check = () => {
      const t = steps[at]?.target;
      if (typeof t === "function" && !t()) setTour(false);
    };
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, [tour, steps, at]);

  return (
    <>
      {researcher && <Welcome open={welcome} onOpenChange={setWelcome} accountName={accountName} />}
      <TourLine
        key={steps.map((s) => s.title).join("|")}
        steps={steps}
        step={at}
        onStepChange={setAt}
        open={tour}
        onOpenChange={(o) => {
          setTour(o);
          if(!o){if(drawer)setDrawerOpen(false);setOnboarding({tour:"done"});}
        }}
        color="var(--ink)"
        doneLabel="Done"
      />
      {researcher && account.kind !== "returning" && page === "home" && !welcome && !tour && <ProfileNudge />}
    </>
  );
}

/** "Finish your profile": for anyone who skipped the welcome or left gaps in it. */
function ProfileNudge() {
  const ob = useOnboarding();
  const p = useProfile();
  const photo = usePhoto().url;
  const navigate = useNavigate();
  const tasks = useMemo(() => profileTasks(p, photo), [p, photo]);
  const left = tasks.filter((t) => !t.done).length;
  const snoozed = ob.nudgeUntil && new Date(ob.nudgeUntil).getTime() > Date.now();
  const due = Boolean(ob.welcome) && left > 0 && !snoozed;
  const [show, setShow] = useState(false);

  // Waits for the page to be free, like the update card, and never sits on top of it. It also takes its turn with
  // the other notices (src/lib/calm.ts), so opening the app isn't a pile of cards (17 Dec 2026).
  useEffect(() => {
    if (!due) return setShow(false);
    let t = 0;
    const cancel = whenCalm(
      "profile-nudge",
      () => {
        t = window.setTimeout(function wait() {
          if (busy() || document.querySelector("[data-update-notice]")) t = window.setTimeout(wait, 1500);
          else setShow(true);
        }, 0);
      },
      { after: 12_000, holdFor: 20_000 },
    );
    return () => (cancel(), window.clearTimeout(t));
  }, [due]);

  const open = (field: string) => navigate({ to: "/$space/$page", params: { space: "research", page: "profile" }, hash: field });

  return (
    <AnimatePresence>
      {show && due && (
        <motion.aside
          aria-label="Finish your profile"
          data-profile-nudge
          initial={{ opacity: 0, y: 24, scale: 0.96, filter: "blur(4px)" }}
          animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
          exit={{ opacity: 0, y: 16, scale: 0.97, filter: "blur(3px)", transition: { duration: 0.18 } }}
          transition={{ type: "spring", stiffness: 380, damping: 32 }}
          className="sv-nudge fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+92px)] z-40 mx-auto max-w-sm overflow-hidden rounded-[20px] border border-line bg-surface shadow-[0_24px_60px_-24px_rgba(27,26,23,.45)] md:inset-x-auto md:bottom-5 md:right-5 md:mx-0 md:w-[360px]"
        >
          <OnboardingChecklist
            className="!rounded-none !border-0 !bg-transparent"
            title={ob.welcome === "skipped" ? "Finish your profile" : "Round off your profile"}
            defaultCollapsed
            tasks={tasks.map((t) => ({ id: t.id, title: t.title, description: t.description, done: t.done, action: { label: t.action, onClick: () => open(t.field) } }))}
          />
          <div className="flex items-center justify-between gap-2 border-t border-line px-4 py-2">
            <p className="text-[11.5px] text-ink-3">It goes on your certificates and CV.</p>
            <div className="flex gap-1">
              <button type="button" onClick={snoozeNudge} className="rounded-full px-2.5 py-1 text-[12px] text-ink-3 transition-colors hover:bg-sunken hover:text-ink">
                Later
              </button>
              <button type="button" onClick={() => open(tasks.find((t) => !t.done)?.field ?? "profile-name")} className="rounded-full bg-ink px-3 py-1 text-[12px] font-medium text-paper transition-opacity hover:opacity-90">
                Finish
              </button>
            </div>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
