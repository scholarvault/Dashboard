import { useEffect, useMemo } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowRight, BookOpen, FileText, LayoutGrid, LifeBuoy, ListChecks } from "lucide-react";
import { CommandPalette, type CommandItem } from "@/components/hairline/command-palette";
import { NAV } from "@/shell/nav";
import { CATALOG, type Role } from "@/widgets/catalog";
import { ASSIGNED } from "@/widgets/reviewer";
import { useResearch, type ReviewHome } from "./api";
import { useRealRead, type RealReport } from "./real/researcher";
import { useDemo } from "./demo";
import { helpAnswers } from "./help/answers";
import { useCurrentConference } from "./organizer/conferences";
import { setUi, useUi } from "./organizer/ui";

const spaces = { researcher: "research", reviewer: "review", organizer: "organize" } as const;
const guides: Record<Role, [string, string, string][]> = {
  organizer: [
    ["Download or resend an acceptance letter", "abstracts", "accepted paper email missing letter pdf resend confirmation"],
    ["Check a pending payment or receipt", "registrations", "payment failed registration money invoice bank receipt"],
    ["Issue or correct a certificate", "credentials", "name wrong error change certificate download correction"],
    ["Find a paper or its review status", "abstracts", "submission document screening reviewer overdue decision waiver"],
    ["Edit the acceptance letter template", "letter", "document logo signature letterhead"],
  ],
  reviewer: [
    ["Resume a review or check a deadline", "assignments", "paper document due date overdue draft resume assignment"],
    ["Report a conflict of interest", "conflicts", "conflict expertise cannot review"],
    ["Find my review certificates", "recognition", "credit record certificate document download recognition ORCID"],
    ["Open the review guidelines", "guidelines", "instructions scoring rubric documents"],
  ],
  researcher: [
    ["Check a conference", "venue", "verification legitimate conference"],
    ["Check my references", "cite", "citation audit DOI"],
  ],
};

/** Local lookup only. Each role contributes its own pages, guides, widgets and permitted records. */
export function WorkspaceSearch({ role, reviews, extra }: { role: Role; reviews?: ReviewHome; extra?: CommandItem[] }) {
  const { search } = useUi();
  const navigate = useNavigate();
  const space = spaces[role];
  const [demo] = useDemo();
  const conference = useCurrentConference();
  const records = useResearch();
  const checks = useRealRead<{items:RealReport[]}>(["checks",20], search && role==="researcher" ? "/real/researcher/checks?limit=20" : null);
  useEffect(() => () => setUi({ search: false }), [role]);
  const items = useMemo(() => {
    if (!search) return [];
    const go = (page: string, params: { widget?: string; faq?: number; record?:string; savedCheck?:string } = {}) => {
      void navigate({ to: "/$space/$page", params: { space, page }, search: params as never });
    };
    const rows: CommandItem[] = [...(extra ?? [])];
    if (role === "researcher" && !demo) {
      for (const p of records.data?.submissions ?? []) rows.push({id:"my-paper-"+p.id,label:p.title,group:"My papers",description:[p.number,p.conference].filter(Boolean).join(" · "),keywords:[p.number??"",p.conference],icon:<FileText/>,onSelect:()=>go("papers",{record:p.number || p.title})});
      for (const c of records.data?.credentials ?? []) rows.push({id:"my-cert-"+c.id,label:c.title || c.conference,group:"Certificates",description:c.number,keywords:[c.number,c.conference,c.type],icon:<FileText/>,onSelect:()=>go("certificates",{record:c.number})});
      for (const r of checks.data?.items ?? []) rows.push({id:"my-check-"+r.id,label:r.name||r.domain,group:"Recent checks",description:r.domain,keywords:[r.id,r.url??""],icon:<ListChecks/>,onSelect:()=>go("venue",{savedCheck:r.id})});
    }
    if (role === "reviewer") {
      const papers = demo ? ASSIGNED.map((p) => ({ id: p.id.slice(1), number: p.id, title: p.title, conference: "ICDS 2027" })) : reviews?.items ?? [];
      const pending = demo ? papers.length : reviews?.items.filter((p) => p.status !== "done").length;
      if (pending !== undefined) rows.push({ id: "open", label: `${pending} open review${pending === 1 ? "" : "s"}`, group: "Answers",
        keywords: ["how many assignments are waiting", "pending reviews", "papers left"], icon: <ListChecks />, onSelect: () => go("assignments") });
      if (!demo && reviews) rows.push({ id: "overdue", label: `${reviews.stats.overdue} overdue reviews`, group: "Answers",
        keywords: ["how many reviews overdue late deadline"], icon: <ListChecks />, onSelect: () => go("assignments") });
      for (const p of papers) rows.push({ id: "review-" + p.id, label: p.title, group: "Assigned papers", description: p.conference,
        keywords: [p.number ?? "", p.conference, "paper document"], icon: <FileText />,
        onSelect: () => { void navigate({ to: "/$space/$page/$item", params: {space, page:"assignments", item:p.id} }); } });
    }
    if (role !== "organizer") {
      for (const item of NAV[role].flatMap((s) => s.items).flatMap((i) => i.items?.length ? i.items : [i])) {
        rows.push({ id: "page-" + item.id, label: item.label, group: "Go to", icon: item.icon ? <item.icon /> : <ArrowRight />, onSelect: () => go(item.id) });
      }
    }
    for (const [label, page, keywords] of guides[role]) {
      rows.push({ id: "guide-" + label, label, keywords: [keywords], group: "Common tasks", icon: <ListChecks />, onSelect: () => go(page) });
    }
    helpAnswers(space, demo).forEach((a, faq) => rows.push({ id: "help-" + faq, group: "Help articles", label: a.question,
      keywords: [a.answer, "help documentation"], icon: <BookOpen />, onSelect: () => go("help", { faq }) }));
    rows.push({ id: "support", group: "Help", label: "Get help or report a problem", keywords: ["support bug error issue trouble broken not working feedback contact"], icon: <LifeBuoy />, onSelect: () => go("help") });
    for (const widget of CATALOG[role]) {
      if (role === "organizer" && widget.level === "one" && !conference) continue;
      const page = role === "researcher" || widget.level === "one" ? "home" : "overview";
      rows.push({ id: "widget-" + widget.id, group: "Widgets", label: widget.name, keywords: ["widget", "dashboard layout", widget.id],
        icon: <LayoutGrid />, onSelect: () => go(page, { widget: widget.id }) });
    }
    return rows;
  }, [search, role, reviews, extra, space, demo, conference, navigate, records.data, checks.data]);
  return <CommandPalette items={items} open={search} onOpenChange={(open) => setUi({search:open})}
    hotkey="k" showTrigger={false} placeholder="Search pages, papers, widgets or help" />;
}
