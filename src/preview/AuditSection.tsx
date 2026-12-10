/**
 * What the read-only audit of app.scholarvault.in found (5 Dec 2026), and
 * what the new design does about each. Only page reads and URL navigation
 * were used; nothing was clicked in the organizer portal except opening a
 * completed edition. No personal data is reproduced here.
 */
import { cn } from "@/lib/utils";
import { Tag } from "@/widgets/kit";

const PAGES = [
  { area: "Researcher", pages: "Home, Conference Finder, Submissions, My Conferences, Certificates, Integrity, Citations, LitMaps, Tone Studio, Resume Maker, Vault, Academic Impact, Settings" },
  { area: "Organizer", pages: "Portfolio, and the operations of one completed edition (read only)" },
  { area: "Reviewer", pages: "Overview, one completed assignment, Guidelines" },
];

const FINDINGS: { where: string; saw: string; fix: string; sev: "bug" | "confusing" | "gap" }[] = [
  { where: "Reviewer overview", saw: "A completed review is labelled \"24 days overdue\" next to \"Completed\".", fix: "Overdue is only computed for open reviews. Completed shows the date it was submitted.", sev: "bug" },
  { where: "My Conferences", saw: "\"Deadlines you shouldn't miss\" lists an abstract deadline of 25 Oct 2026, six weeks in the past.", fix: "Coming up shows future dates only; past ones move to history.", sev: "bug" },
  { where: "Academic Impact", saw: "ORCID shows as added to the profile, yet Citations says \"Connect ORCID\" and h-index \"Pending sync\".", fix: "Impact has three honest states: not connected, syncing (Working), synced.", sev: "bug" },
  { where: "Organizer edition", saw: "One author submitted the same title four times, three of them within 17 minutes; each is screened separately.", fix: "Possible duplicates widget, before screening.", sev: "gap" },
  { where: "Organizer portfolio", saw: "Trust shows 0/100 on the portfolio, while the edition header shows SCVS 10/10.", fix: "One trust score, with the checks behind it.", sev: "confusing" },
  { where: "Organizer portfolio", saw: "Google Analytics tiles stayed on \"...\" for the whole visit.", fix: "Audience widget: Loading has a limit, then Error with the source named.", sev: "bug" },
  { where: "Organizer portfolio", saw: "\"Abstracts / Leads 1 / 0\" beside \"Registration leads 1\" reads as a contradiction.", fix: "Edition overview names each count once, in pipeline order.", sev: "confusing" },
  { where: "Organizer edition", saw: "Screening, review and decision actions (Pass, Revision, Fail, Resend) are single clicks that email authors.", fix: "Anything that emails a person is a hold, and logged in the outbox.", sev: "gap" },
  { where: "Top bar", saw: "The plan appears as a crown, a gift and in Settings; notifications as a bell (6) and on Home.", fix: "Plan once in the sidebar foot; one Inbox.", sev: "confusing" },
  { where: "Home", saw: "Fourteen sections in a fixed order, many at zero for a new account.", fix: "Board with auto-arrange and honest Empty states.", sev: "gap" },
];

const SEV = { bug: "bg-bad-wash text-bad", confusing: "bg-warn-wash text-warn", gap: "bg-info-wash text-info" };

export function AuditSection() {
  return (
    <div className="flex flex-col gap-10">
      <div className="max-w-3xl">
        <h2 className="text-xl font-semibold tracking-tight text-ink">Live app audit</h2>
        <p className="mt-1 text-sm leading-relaxed text-ink-2">
          A read-only pass through app.scholarvault.in on 5 December 2026, signed in. Pages were opened by address and read; no button that acts was pressed, and in the organizer
          portal only a completed edition was opened. Names and emails seen there are not reproduced anywhere in this preview.
        </p>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        {PAGES.map((p) => (
          <div key={p.area} className="rounded-xl border border-line bg-surface p-4 shadow-card">
            <p className="text-[13px] font-semibold text-ink">{p.area}</p>
            <p className="mt-1 text-xs leading-relaxed text-ink-2">{p.pages}</p>
          </div>
        ))}
      </div>
      <div className="overflow-hidden rounded-xl border border-line bg-surface shadow-card">
        <table className="w-full text-left text-sm">
          <thead className="bg-sunken/60 text-xs text-ink-3">
            <tr>
              <th className="px-4 py-2.5 font-medium">Where</th>
              <th className="px-4 py-2.5 font-medium">What we saw</th>
              <th className="px-4 py-2.5 font-medium">In the new design</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {FINDINGS.map((f) => (
              <tr key={f.saw} className="align-top">
                <td className="whitespace-nowrap px-4 py-3">
                  <p className="font-medium text-ink">{f.where}</p>
                  <Tag className={cn("mt-1", SEV[f.sev])}>{f.sev}</Tag>
                </td>
                <td className="px-4 py-3 text-xs leading-relaxed text-ink-2">{f.saw}</td>
                <td className="px-4 py-3 text-xs leading-relaxed text-ink">{f.fix}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
