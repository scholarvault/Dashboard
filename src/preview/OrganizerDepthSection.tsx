/**
 * The organizer workspace in depth: every page of the live portal, redrawn.
 * Built from reading the live code (D:\cloudflare-testing, read only) and
 * the screenshots of the preview build; no live action was taken.
 */
import { useState, type ReactNode } from "react";
import { Bell, CalendarRange, ClipboardCheck, Mic, Plug, Send, Settings2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { ConnectorsDirectory } from "@/widgets/connectors";
import { EditionWorkspace } from "./organizer/EditionWorkspace";
import { EditionSettings, MessagesStudio, OrganizerInbox, SeriesPage, StagesPage } from "./organizer/OrganizerPages";

const PAGES: { id: string; label: string; icon: typeof Bell; live: string; lead: string; C: () => ReactNode }[] = [
  {
    id: "edition",
    label: "Edition workspace",
    icon: ClipboardCheck,
    live: "/organizer/editions/[slug]: five tabs",
    lead: "The edition's five tabs, kept, with counts. Abstracts is a queue and a paper side by side: status chips, two labelled actions and a More menu where the icon strip was, the three-step workflow, the AI committee lane as advice only, and an email log per paper. Registrations carry attendance toggles and wire approval; Certificates keep the four steps and the certificate menu.",
    C: EditionWorkspace,
  },
  {
    id: "inbox",
    label: "Inbox",
    icon: Bell,
    live: "Bell (5) and Portfolio · Needs you",
    lead: "One list for everything waiting on you: wires, applications, bounces, failed connections, new submissions. Each row has its one action inline. Done rows leave.",
    C: OrganizerInbox,
  },
  {
    id: "messages",
    label: "Messages",
    icon: Send,
    live: "/organizer/messages",
    lead: "Who, How, What, as in the live page, with audiences you can combine, a preview as one real recipient sees it, and a recipient check before a hold sends it.",
    C: MessagesStudio,
  },
  {
    id: "series",
    label: "Series",
    icon: CalendarRange,
    live: "/organizer/series",
    lead: "A series carries from year to year. Each card shows its editions on a line, with the next year one click away.",
    C: SeriesPage,
  },
  {
    id: "stages",
    label: "Virtual stages",
    icon: Mic,
    live: "/organizer/stages",
    lead: "Live, upcoming and concluded stages. Before the day you rehearse; on the day it starts; afterwards proceedings and credentials sit on the card.",
    C: StagesPage,
  },
  {
    id: "settings",
    label: "Edition settings",
    icon: Settings2,
    live: "Edition gear: Letterhead engine, System health & SCVS, Edition setup, Website connection kit",
    lead: "The gear menu becomes a labelled page with four tabs. The letterhead shows a live A4 preview; health is the path a delegate takes, with the place they would get stuck and the fix; trust keeps the automated score and the expert review apart.",
    C: EditionSettings,
  },
  {
    id: "connections",
    label: "Connections",
    icon: Plug,
    live: "/organizer/connections: 12 providers",
    lead: "The live 12, with their five states (Connected, From Worker secrets, Check failed, Re-enter key, Not connected), plus three new: Crossref DOI deposit, ORCID author check and the built-in stage. Each says which widgets it feeds.",
    C: () => <ConnectorsDirectory role="organizer" />,
  },
];

export function OrganizerDepthSection() {
  const [page, setPage] = useState("edition");
  const p = PAGES.find((x) => x.id === page)!;
  return (
    <div className="flex flex-col gap-5">
      <div className="max-w-3xl">
        <h2 className="text-xl font-semibold tracking-tight text-ink">Organizer in depth</h2>
        <p className="mt-1 text-sm leading-relaxed text-ink-2">
          Every organizer page, not only the board. Built from a read-only pass over the live portal's code and your screenshots, then redrawn for a modern research dashboard: the jobs stay, the
          layout and controls are new. Names and numbers are samples.
        </p>
      </div>
      <nav className="flex flex-wrap gap-1.5" aria-label="Organizer pages">
        {PAGES.map((x) => (
          <button
            key={x.id}
            type="button"
            onClick={() => setPage(x.id)}
            className={cn("inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-[13px] font-medium", page === x.id ? "border-ink bg-ink text-primary-foreground" : "border-line bg-surface text-ink-2 hover:bg-sunken")}
          >
            <x.icon className="size-4" /> {x.label}
          </button>
        ))}
      </nav>
      <div className="rounded-xl border border-line bg-surface px-4 py-3">
        <p className="font-mono text-[11px] text-ink-3">Live: {p.live}</p>
        <p className="mt-1 text-[13px] leading-relaxed text-ink-2">{p.lead}</p>
      </div>
      <p.C />
    </div>
  );
}
