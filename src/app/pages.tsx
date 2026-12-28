import { useDemo } from "./demo";
/**
 * What opens for each row of the sidebar. Home is the board; designed pages
 * open as themselves; pages that are a set of approved widgets show those
 * widgets in a grid. A row with nothing built yet says so plainly.
 */
import { SampleGate } from "./SampleGate";
import { FestiveLoading } from "@/components/fx/festival-looks";
import { lazy, Suspense, useEffect, useState, type ComponentType } from "react";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs";
import { Construction } from "lucide-react";
import { FOOTER, NAV, ORGANIZER_ALIAS } from "@/shell/nav";
import { CATALOG, type Role } from "@/widgets/catalog";
import { ConnectorsDirectory } from "@/widgets/connectors";
import type { SidebarItem } from "@/components/hairline/sidebar";


/**
 * A page loaded when it's first opened, not with the app: each page is its
 * own chunk, so the first load carries only the shell and the board.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function page<K extends string, P extends Record<string, any> = Record<string, never>>(load: () => Promise<{ [k in K]: unknown }>, name: K): ComponentType<P> {
  const C = lazy(async () => ({ default: (await load())[name] as ComponentType<P> }));
  const Page = (props: P) => (
    <Suspense fallback={<PageLoading />}>
      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
      <C {...(props as any)} />
    </Suspense>
  );
  Page.displayName = name;
  return Page;
}

/**
 * Shown while a page's code downloads. Not at first (16 Dec 2026): most pages arrive within a few hundred
 * milliseconds, and a card that appears and vanishes at once reads as a glitch. After 450 ms it fades in.
 */
function PageLoading() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setShow(true), 450);
    return () => window.clearTimeout(t);
  }, []);
  if (!show) return <div aria-busy="true" aria-label="Loading the page" className="min-h-40" />;
  return (
    <div className="grid min-h-[60dvh] animate-[sv-fade-in_.25s_ease-out] place-items-center" role="status" aria-busy="true" aria-label="Loading the page">
      {/* Centred, with today's festival from the admin's calendar when decorations are on. */}
      <FestiveLoading />
    </div>
  );
}

const ResearchChat = page<"ResearchChat", { className?: string }>(() => import("@/chat/ResearchChat"), "ResearchChat");
const MyCertificates = page(() => import("@/app/flow/MyCertificates"), "MyCertificates");
const ResearcherInbox = page(() => import("@/app/inbox/ResearcherInbox"), "ResearcherInbox");
const MyConferences = page(() => import("@/app/conferences/MyConferences"), "MyConferences");
const MyPapers = page(() => import("@/app/papers/MyPapers"), "MyPapers");
const ConferenceCheck = page(() => import("@/app/tools/ConferenceCheck"), "ConferenceCheck");
const CitationAudit = page(() => import("@/app/tools/CitationAudit"), "CitationAudit");
const IntegrityCheck = page(() => import("@/app/tools/IntegrityCheck"), "IntegrityCheck");
const ManuscriptStudio = page(() => import("@/app/tools/ManuscriptStudio"), "ManuscriptStudio");
const CitationMap = page(() => import("@/app/tools/CitationMap"), "CitationMap");
const AbstractPolish = page(() => import("@/app/tools/AbstractPolish"), "AbstractPolish");
const ResearchNumbers = page(() => import("@/app/tools/ResearchNumbers"), "ResearchNumbers");
const ShowcasePage = page(() => import("@/app/research/ShowcasePage"), "ShowcasePage");
const VaultPage = page(() => import("@/app/research/VaultPage"), "VaultPage");
const AcademicCV = page(() => import("@/app/tools/AcademicCV"), "AcademicCV");
const MessagesStudio = page(() => import("@/preview/organizer/OrganizerPages"), "MessagesStudio");
const OrganizerInbox = page(() => import("@/preview/organizer/OrganizerPages"), "OrganizerInbox");
const SeriesPage = page(() => import("@/preview/organizer/OrganizerPages"), "SeriesPage");
const StageGate = page(() => import("./organizer/stage/StageGate"), "StageGate");
const SettingsPage = page(() => import("./settings/SettingsPage"), "SettingsPage");
type TabProps = { tab?: string };
const AbstractsPage = page<"AbstractsPage", TabProps>(() => import("./organizer/OrganizerSections"), "AbstractsPage");
const CertificatesPage = page<"CertificatesPage", TabProps>(() => import("./organizer/OrganizerSections"), "CertificatesPage");
const ConferenceSettingsPage = page<"ConferenceSettingsPage", TabProps>(() => import("./organizer/OrganizerSections"), "ConferenceSettingsPage");
const RegistrationsBoard = page(() => import("./organizer/registrations/RegistrationsBoard"), "RegistrationsBoard");
const PeopleBoard = page<"PeopleBoard", { tab?: string }>(() => import("./organizer/people/PeopleBoard"), "PeopleBoard");
const RequestsBoard = page(() => import("./organizer/requests/RequestsBoard"), "RequestsBoard");
const LetterStudio = page(() => import("./organizer/letter/LetterStudio"), "LetterStudio");
const OrganizerConnectors = page(() => import("./organizer/OrganizerSections"), "OrganizerConnectors");
const MoneyStudio = page(() => import("./organizer/money/MoneyStudio"), "MoneyStudio");
const UsageDesk = page(() => import("./organizer/UsageDesk"), "UsageDesk");
const StoriesDesk = page(() => import("./organizer/stories/StoriesDesk"), "StoriesDesk");
const BillingPage = page(() => import("./billing/BillingPage"), "BillingPage");
const ReferPage = page(() => import("./refer/ReferPage"), "ReferPage");
const HelpPage = page(() => import("./help/HelpPage"), "HelpPage");
const ProfilePage = page(() => import("./profile/ProfilePage"), "ProfilePage");
const WhatsNewPage = page(() => import("./help/WhatsNewPage"), "WhatsNewPage");
const ConferencePageAdmin = page(() => import("./conference/PageAdmin"), "ConferencePageAdmin");
const EditionsPage = page(async () => {
  const [{ PageNudge }, { EditionWorkspace: Workspace }] = await Promise.all([import("./conference/PageAdmin"), import("@/preview/organizer/EditionWorkspace")]);
  return {
    EditionsPage: () => (
      <>
        <PageNudge />
        <Workspace />
      </>
    ),
  };
}, "EditionsPage");

type Page = { kind: "board" } | { kind: "full"; C: ComponentType } | { kind: "page"; C: ComponentType } | { kind: "widgets"; ids: string[] } | { kind: "todo" };

const PAGES: Record<Role, Record<string, Page>> = {
  researcher: {
    home: { kind: "board" },
    ask: { kind: "full", C: () => <ResearchChat className="h-full" /> },
    inbox: { kind: "page", C: ResearcherInbox },
    conferences: { kind: "page", C: MyConferences },
    papers: { kind: "page", C: MyPapers },
    certificates: { kind: "page", C: MyCertificates },
    venue: { kind: "page", C: ConferenceCheck },
    cite: { kind: "page", C: CitationAudit },
    integrity: { kind: "page", C: IntegrityCheck },
    studio: { kind: "page", C: ManuscriptStudio },
    map: { kind: "page", C: CitationMap },
    polish: { kind: "page", C: AbstractPolish },
    cv: { kind: "page", C: AcademicCV },
    numbers: { kind: "page", C: ResearchNumbers },
    showcase: { kind: "page", C: ShowcasePage },
    vault: { kind: "page", C: VaultPage },
    connectors: { kind: "page", C: () => <ConnectorsDirectory role="researcher" /> },
    settings: { kind: "page", C: SettingsPage },
    plan: { kind: "page", C: BillingPage },
    invite: { kind: "page", C: ReferPage },
    help: { kind: "page", C: HelpPage },
    profile: { kind: "page", C: ProfilePage },
    new: { kind: "page", C: WhatsNewPage },
  },
  organizer: {
    // Overview: every conference. Home: the open conference's board, arranged by its phase.
    overview: { kind: "board" },
    home: { kind: "board" },
    // Inbox and Series read real records with Demo data off; Editions shows the real conference widgets instead.
    inbox: { kind: "page", C: () => <OrganizerInbox /> },
    messages: { kind: "page", C: MessagesStudio },
    money: { kind: "page", C: MoneyStudio },
    usage: { kind: "page", C: UsageDesk },
    stories: { kind: "page", C: StoriesDesk },
    stage: { kind: "page", C: StageGate },
    connectors: { kind: "page", C: OrganizerConnectors },
    abstracts: { kind: "page", C: () => <AbstractsPage /> },
    screening: { kind: "page", C: () => <AbstractsPage tab="screening" /> },
    letter: { kind: "page", C: () => <LetterStudio /> },
    reviewers: { kind: "page", C: () => <AbstractsPage tab="review" /> },
    people: { kind: "page", C: () => <PeopleBoard /> },
    requests: { kind: "page", C: () => <RequestsBoard /> },
    registrations: { kind: "page", C: () => <RegistrationsBoard /> },
    credentials: { kind: "page", C: () => <CertificatesPage /> },
    corrections: { kind: "page", C: () => <CertificatesPage tab="corrections" /> },
    "conference-page": { kind: "page", C: () => <ConferencePageAdmin /> },
    "edition-settings": { kind: "page", C: () => <ConferenceSettingsPage /> },
    // The conference's own connection settings are a sample; with Demo data off, the real Connectors page.
    connections: { kind: "page", C: () => <ConferenceSettingsPage tab="connections" /> },
    series: { kind: "page", C: () => <SeriesPage /> },
    // The same five-tab edition workspace; with Demo data off each tab is the designed page on the open conference's records.
    editions: { kind: "page", C: () => <SampleGate fallback={<RealEditionTabs />}><EditionsPage /></SampleGate> },
    settings: { kind: "page", C: SettingsPage },
    plan: { kind: "page", C: BillingPage },
    invite: { kind: "page", C: ReferPage },
    help: { kind: "page", C: HelpPage },
    profile: { kind: "page", C: ProfilePage },
    new: { kind: "page", C: WhatsNewPage },
  },
  reviewer: {
    overview: { kind: "board" },
    assignments: { kind: "widgets", ids: ["assigned", "due", "coi", "integrity", "rubric"] },
    invitations: { kind: "widgets", ids: ["invites", "availability"] },
    guidelines: { kind: "widgets", ids: ["anchors", "rubric"] },
    conflicts: { kind: "widgets", ids: ["expertise", "coi"] },
    recognition: { kind: "widgets", ids: ["rate", "recognition", "stats", "feedback"] },
    connectors: { kind: "page", C: () => <ConnectorsDirectory role="reviewer" /> },
    settings: { kind: "page", C: SettingsPage },
    plan: { kind: "page", C: BillingPage },
    invite: { kind: "page", C: ReferPage },
    help: { kind: "page", C: HelpPage },
    profile: { kind: "page", C: ProfilePage },
    new: { kind: "page", C: WhatsNewPage },
  },
};

export const HOME: Record<Role, string> = { researcher: "home", organizer: "overview", reviewer: "overview" };

function flat(items: SidebarItem[]): SidebarItem[] {
  return items.flatMap((i) => [i, ...flat(i.items ?? [])]);
}

export function pageLabel(role: Role, id: string): string | undefined {
  // Pages reached from the account menu rather than the sidebar.
  if (id === "profile") return "Profile";
  if (id === "plan") return "Plan and credits";
  if (id === "invite") return "Invite a colleague";
  if (role === "organizer" && ORGANIZER_ALIAS[id]) return ORGANIZER_ALIAS[id].label;
  if (role === "organizer" && id === "home") return "Home";
  return flat([...NAV[role].flatMap((s) => s.items), ...FOOTER]).find((i) => i.id === id)?.label;
}

export function pageFor(role: Role, id: string): Page {
  return PAGES[role][id] ?? { kind: "todo" };
}

export function WidgetsPage({ role, ids }: { role: Role; ids: string[] }) {
  const [demo] = useDemo();
  const entries = ids.map((id) => CATALOG[role].find((c) => c.id === id && (demo || c.live))).filter((e): e is NonNullable<typeof e> => Boolean(e));
  return (
    <div className="@container">
      <div className="grid grid-cols-1 gap-4 @3xl:grid-cols-2">
        {entries.map((e) => (
          <div key={e.id} className="flex min-w-0 flex-col [&>section]:flex-1">
            <e.C />
          </div>
        ))}
      </div>
    </div>
  );
}

export function NotBuilt({ label }: { label: string }) {
  return (
    <div className="mx-auto mt-16 flex max-w-sm flex-col items-center text-center">
      <span className="grid size-11 place-items-center rounded-2xl bg-sunken text-ink-3">
        <Construction className="size-5" />
      </span>
      <p className="mt-4 text-[15px] font-semibold text-ink">{label} isn't built yet</p>
      <p className="mt-1 text-[13px] leading-relaxed text-ink-2">It's on the implementation plan.</p>
    </div>
  );
}

/** Editions on real data: the edition workspace's five tabs, each the designed page that already reads the open conference. */
function RealEditionTabs() {
  const [tab, setTab] = useState("abstracts");
  const tabs: [string, string, ComponentType][] = [
    ["abstracts", "Abstracts", () => <AbstractsPage />],
    ["people", "People and programme", () => <PeopleBoard />],
    ["requests", "Requests", RequestsBoard],
    ["registrations", "Registrations and payments", RegistrationsBoard],
    ["certificates", "Certificates", () => <CertificatesPage />],
  ];
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-paper shadow-card">
      <Tabs value={tab} onValueChange={(v) => setTab(String(v))} className="gap-0">
        <div className="overflow-x-auto border-b border-line bg-surface px-4">
          <TabsList variant="underline" className="w-max justify-start">
            {tabs.map(([id, label]) => (
              <TabsTab key={id} value={id}>
                {label}
              </TabsTab>
            ))}
          </TabsList>
        </div>
        <div className="p-4">
          {tabs.map(([id, , C]) => (
            <TabsPanel key={id} value={id}>
              {tab === id && <C />}
            </TabsPanel>
          ))}
        </div>
      </Tabs>
    </div>
  );
}
