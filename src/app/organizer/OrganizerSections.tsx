import { useIsAdmin } from "@/app/api";
import { AiUsage } from "../settings/AiUsage";
/**
 * Organizer pages that hold more than one job, each as coss Tabs:
 *  - Abstracts: Screening (the first step), Submissions, Acceptance letter.
 *  - Certificates: Issued, Corrections.
 *  - Conference settings: Settings, Connections (what this conference uses).
 *  - Connectors: the organizer's accounts, connected once for every conference.
 * The route picks the opening tab, so /organize/screening lands on Screening.
 */
import { useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowRight, Check, Copy, Globe, Mail, MessageCircle, Plug, Presentation, Stamp, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { CorrectionsQueue } from "@/app/flow/CorrectionsQueue";
import { IssuedBoard } from "./certificates/IssuedBoard";
import { ConferenceSettings } from "./settings/ConferenceSettings";
import { ConnectorsDirectory } from "@/widgets/connectors-hub";
import { AiUsageCard } from "./AiUsageCard";
import { CONNECTORS, STATUS, useRealConnectors } from "@/widgets/connectors";
import { useConnectorOverrides } from "@/widgets/connector-state";
import { SOURCES, SourceTile, type SourceId } from "@/widgets/sources";
import { useCurrentConference, type Conference } from "./conferences";
import { useRealCorrections } from "@/app/real/corrections";
import { useRealMode } from "@/app/real/organizer";

type Tab = { value: string; label: string; count?: number; C: () => ReactNode };

/** One strip of underline tabs over the page; scrolls sideways on a phone instead of wrapping. */
function SectionTabs({ tabs, initial }: { tabs: Tab[]; initial?: string }) {
  const [tab, setTab] = useState(initial && tabs.some((t) => t.value === initial) ? initial : tabs[0].value);
  return (
    <Tabs value={tab} onValueChange={(v) => setTab(String(v))} className="gap-0">
      <div className="-mx-3 overflow-x-auto px-3 sm:-mx-5 sm:px-5 [scrollbar-width:none]">
        <TabsList variant="underline" className="w-max justify-start">
          {tabs.map((t) => (
            <TabsTab key={t.value} value={t.value}>
              {t.label}
              {t.count ? <span className="num ml-1.5 rounded-full bg-sunken px-1.5 text-[11px] text-ink-2">{t.count}</span> : null}
            </TabsTab>
          ))}
        </TabsList>
      </div>
      {tabs.map((t) => (
        <TabsPanel key={t.value} value={t.value} className="pt-4 sm:pt-5">
          <t.C />
        </TabsPanel>
      ))}
    </Tabs>
  );
}

/** Abstracts is its own design now: the pipeline board in abstracts/AbstractsBoard.tsx. */
export { AbstractsBoard as AbstractsPage } from "./abstracts/AbstractsBoard";

export function CertificatesPage({ tab }: { tab?: string }) {
  const c = useCurrentConference();
  const real = useRealMode();
  return (
    <SectionTabs
      initial={tab}
      tabs={[
        { value: "issued", label: "Issued", C: () => <IssuedBoard /> },
        { value: "corrections", label: "Corrections", count: c?.needs.corrections, C: () => (real ? <RealCorrectionsTab /> : <CorrectionsQueue />) },
      ]}
    />
  );
}

/** The designed corrections queue, fed the open conference's own requests (Demo data off). */
function RealCorrectionsTab() {
  const feed = useRealCorrections();
  return <CorrectionsQueue real={feed} />;
}

export function ConferenceSettingsPage({ tab }: { tab?: string }) {
  return (
    <SectionTabs
      initial={tab}
      tabs={[
        { value: "settings", label: "Settings", C: () => <ConferenceSettings /> },
        { value: "connections", label: "Connections", C: () => <ConferenceConnections /> },
      ]}
    />
  );
}

/* ── Connectors: two levels ──────────────────────────────────
 * Accounts are connected once, for the organizer (the Connectors page).
 * Each conference then picks which of them it uses, and the settings that
 * are its own: which address it sends from, which gateways take its fees,
 * its site's analytics property, the forms on its site. */

export function OrganizerConnectors() {
  const admin = useIsAdmin();
  return (
    <div className="flex flex-col gap-5">
      <TwoLevels />
      {admin && <details className="rounded-xl border border-line bg-surface p-4"><summary className="cursor-pointer text-sm font-medium">AI usage · Platform admin</summary><div className="mt-4 grid min-w-0 gap-4"><AiUsage /><AiUsageCard /></div></details>}
      <ConnectorsDirectory role="organizer" />
    </div>
  );
}

function TwoLevels() {
  return (
    <div className="grid gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2">
      <div className="flex gap-3">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-sunken text-ink-2">
          <Plug className="size-4" />
        </span>
        <div>
          <p className="text-[13px] font-semibold text-ink">Here: connect each account once</p>
          <p className="mt-0.5 text-xs leading-relaxed text-ink-3">Email, payment gateways, analytics, hosting. Every conference you run can use them.</p>
        </div>
      </div>
      <div className="flex gap-3">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-wash text-brand-ink">
          <Check className="size-4" />
        </span>
        <div>
          <p className="text-[13px] font-semibold text-ink">In each conference: choose what it uses</p>
          <p className="mt-0.5 text-xs leading-relaxed text-ink-3">Conference settings, then Connections: its sender address, its gateways, its site's analytics and forms.</p>
        </div>
      </div>
    </div>
  );
}

const account = (id: SourceId) => CONNECTORS.organizer.find((c) => c.id === id);
const ON_STATUSES = ["connected", "worker", "syncing", "failed", "rekey"];

/** Live status: with Demo data off, the account's real connections; with it on, a check saved on this device wins over the sample list. */
function useAccountStatus() {
  const overrides = useConnectorOverrides();
  const real = useRealMode();
  const live = useRealConnectors("organizer");
  const statusOf = (id: SourceId) => (real ? (live.find((c) => c.id === id)?.status ?? "off") : (overrides[id]?.status ?? account(id)?.status ?? "off"));
  const isConnected = (id: SourceId) => ON_STATUSES.includes(statusOf(id));
  return { statusOf, isConnected };
}

export function ConferenceConnections() {
  const c = useCurrentConference();
  const navigate = useNavigate();
  const toConnectors = () => navigate({ to: "/$space/$page", params: { space: "organize", page: "connectors" } });
  if (!c) return <p className="text-sm text-ink-3">Open a conference first.</p>;
  return <ConnectionsFor key={c.id} c={c} toConnectors={toConnectors} />;
}

function ConnectionsFor({ c, toConnectors }: { c: Conference; toConnectors: () => void }) {
  const { isConnected } = useAccountStatus();
  const real = useRealMode();
  const site = real ? "your conference site" : `${c.id}.example.org`;
  const [sender, setSender] = useState("resend");
  const [messaging, setMessaging] = useState<Record<string, boolean>>({ whatsapp: true, telegram: false });
  const [gateways, setGateways] = useState<Record<string, boolean>>({ omniware: true, dodo: false, bank: true });
  const [orcid, setOrcid] = useState(true);
  const [stage, setStage] = useState(c.mode !== "in-person");
  const slug = c.id;
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <p className="text-xs leading-relaxed text-ink-3">
        What <span className="font-medium text-ink-2">{c.short}</span> uses from your connected accounts. Accounts themselves are connected once, in{" "}
        <button type="button" onClick={toConnectors} className="tap relative font-medium text-ink-2 underline-offset-2 hover:underline">
          Connectors
        </button>
        .{real ? " Choices per conference aren't saved yet; the accounts themselves are." : " Sample settings; nothing is saved yet."}
      </p>

      <Group icon={<Mail />} title="Email" line="Decisions, receipts and certificates go out from here.">
        <Row id="resend" name="Sends from" toConnectors={toConnectors}>
          <Select value={sender} onValueChange={(v) => setSender(String(v))} items={[{ value: "resend", label: real ? "Resend · the conference sender" : `Resend · conference@${slug}.example.org` }, { value: "brevo", label: "Brevo" }]}>
            <SelectTrigger size="sm" className="w-full min-w-0 sm:w-64">
              <SelectValue />
            </SelectTrigger>
            <SelectPopup>
              <SelectItem value="resend">{real ? "Resend · the conference sender" : `Resend · conference@${slug}.example.org`}</SelectItem>
              <SelectItem value="brevo" disabled={!isConnected("brevo")}>
                Brevo {isConnected("brevo") ? "" : "· not connected"}
              </SelectItem>
            </SelectPopup>
          </Select>
        </Row>
      </Group>

      <Group icon={<MessageCircle />} title="Messaging" line="WhatsApp reminders to delegates and private alerts to your committee.">
        {(["whatsapp", "telegram"] as const).map((id) => (
          <Row key={id} id={id} toConnectors={toConnectors}>
            <Switch
              checked={isConnected(id) && Boolean(messaging[id])}
              disabled={!isConnected(id)}
              onCheckedChange={(v) => setMessaging((m) => ({ ...m, [id]: v }))}
              aria-label={`Use ${SOURCES[id].name} for ${c.short}`}
            />
          </Row>
        ))}
      </Group>

      <Group icon={<Wallet />} title="Payments" line="Which gateways take this conference's registration fees.">
        {(["omniware", "dodo", "bank"] as const).map((id) => (
          <Row key={id} id={id} toConnectors={toConnectors}>
            <Switch checked={isConnected(id) && gateways[id]} disabled={!isConnected(id)} onCheckedChange={(v) => setGateways((g) => ({ ...g, [id]: v }))} aria-label={`Use ${SOURCES[id].name} for ${c.short}`} />
          </Row>
        ))}
      </Group>

      <Group icon={<Globe />} title="Your site" line="Every conference has its own site, so its forms and analytics are its own.">
        <Embed slug={slug} real={real} />
        <Row id="ga4" name="Analytics property" toConnectors={toConnectors}>
          <span className="truncate text-xs text-ink-2">{site}</span>
        </Row>
        <Row id="gsc" name="Search Console site" toConnectors={toConnectors}>
          <span className="truncate text-xs text-ink-2">{site}</span>
        </Row>
      </Group>

      <Group icon={<Presentation />} title="Stage and checks" line="Built in; switch them on per conference.">
        <Row id="realtime" toConnectors={toConnectors}>
          <Switch checked={stage} onCheckedChange={setStage} aria-label={`Virtual Stage for ${c.short}`} />
        </Row>
        <Row id="orcid" name="ORCID checks on authors" toConnectors={toConnectors}>
          <Switch checked={orcid} onCheckedChange={setOrcid} aria-label={`ORCID checks for ${c.short}`} />
        </Row>
      </Group>
    </div>
  );
}

function Group({ icon, title, line, children }: { icon: ReactNode; title: string; line: string; children: ReactNode }) {
  return (
    <section>
      <div className="mb-2 flex items-start gap-2.5">
        <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-md bg-sunken text-ink-2 [&_svg]:size-3.5">{icon}</span>
        <div>
          <h3 className="text-[13px] font-semibold text-ink">{title}</h3>
          <p className="text-xs text-ink-3">{line}</p>
        </div>
      </div>
      <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">{children}</div>
    </section>
  );
}

/** One account as this conference uses it: the account's own state on the left, this conference's choice on the right. */
function Row({ id, name, toConnectors, children }: { id: SourceId; name?: string; toConnectors: () => void; children: ReactNode }) {
  const { statusOf, isConnected } = useAccountStatus();
  const on = isConnected(id);
  const st = STATUS[statusOf(id)];
  return (
    <div className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center sm:gap-3">
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <SourceTile id={id} size="sm" />
        <div className="min-w-0">
          <p className="truncate text-[13px] font-medium text-ink">{name ?? SOURCES[id].name}</p>
          <p className="truncate text-[11px] text-ink-3">
            {name ? `${SOURCES[id].name} · ` : ""}
            <span className={cn("rounded px-1 py-px", st.tone)}>{st.label}</span>
          </p>
        </div>
      </div>
      <div className="flex min-w-0 items-center gap-2 sm:justify-end">
        {on ? (
          children
        ) : (
          <Button size="xs" variant="outline" onClick={toConnectors}>
            Connect in Connectors <ArrowRight />
          </Button>
        )}
      </div>
    </div>
  );
}

/** The forms on the organizer's own HTML site: one script tag per form. */
function Embed({ slug, real }: { slug: string; real?: boolean }) {
  const [copied, setCopied] = useState(false);
  // With real records, the line that is built: public/site-connect.js (announcement, deadlines, closed buttons).
  const code = real ? `<script src="${window.location.origin}/site-connect.js" data-conference="${slug}" defer></script>` : `<script src="https://scholarvault.in/embed.js" data-sv-conference="${slug}" data-sv-form="submit" defer></script>`;
  return (
    <div className="flex flex-col gap-2 px-3 py-3">
      <div className="flex items-center gap-2.5">
        <span className="grid size-6 place-items-center rounded-md bg-brand-wash text-brand-ink">
          <Stamp className="size-3.5" />
        </span>
        <p className="flex-1 text-[13px] font-medium text-ink">{real ? "Connect your site" : "Forms on your site"}</p>
        <Button
          size="xs"
          variant="ghost"
          onClick={() => {
            void navigator.clipboard?.writeText(code);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <pre className="overflow-x-auto rounded-lg bg-sunken px-2.5 py-2 font-mono text-[11px] leading-relaxed text-ink-2">{code}</pre>
      <p className="text-[11px] text-ink-3">{real ? "Before </head> on every page: it shows the live announcement, fills deadlines marked data-sv and closes the buttons when the call closes." : "Change data-sv-form to register or contact for the other forms. Planned; the embed script is not built yet."}</p>
    </div>
  );
}
