/**
 * Connectors for each workspace, side by side with where they show up.
 */
import { useState } from "react";
import { Seg } from "@/widgets/kit";
import { ConnectorsDirectory } from "@/widgets/connectors";
import type { Role } from "@/widgets/catalog";

const WHERE: Record<Role, string[]> = {
  researcher: ["Research in numbers and Showcase fill from ORCID, OpenAlex, Scopus", "Ask AI's source picker: Web, Academic, Vault and each connector", "Vault: Bring research in", "Settings → Connected apps"],
  reviewer: ["Recognition sends reviews to ORCID's peer-review section", "Conflict of interest checks co-authors through OpenAlex", "This month subscribes to your calendar"],
  organizer: ["Audience, Checkout drop-offs and Trust read Analytics, Clarity and Sentry", "Messages and the outbox send through Resend or Brevo", "Registrations route payments through Omniware, Dodo or bank transfer"],
};

export function ConnectorsSection() {
  const [role, setRole] = useState<Role>("researcher");
  return (
    <div className="flex flex-col gap-5">
      <div className="max-w-3xl">
        <h2 className="text-xl font-semibold tracking-tight text-ink">Connectors</h2>
        <p className="mt-1 text-sm leading-relaxed text-ink-2">
          Laid out like the Dodo Payments Apps page: Explore, Connected and Created. Each card uses the service's real mark and says how it connects: One click (OAuth, with the exact permissions
          shown first), API key (the live dialogs, encrypted and tested), No sign-in, or a profile link, calendar link or export where there is no API. Created holds your own connectors (a custom
          API, a webhook, an MCP server) and Suggest. Eight services have no openly licensed mark yet and keep a lettered tile.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Seg
          value={role}
          onChange={setRole}
          options={[
            { value: "researcher", label: "Researcher" },
            { value: "reviewer", label: "Reviewer" },
            { value: "organizer", label: "Organizer" },
          ]}
        />
      </div>
      <div className="rounded-xl border border-line bg-surface px-4 py-3">
        <p className="text-xs font-medium text-ink-3">Where these show up</p>
        <ul className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-ink-2">
          {WHERE[role].map((w) => (
            <li key={w}>· {w}</li>
          ))}
        </ul>
      </div>
      <ConnectorsDirectory key={role} role={role} />
    </div>
  );
}
