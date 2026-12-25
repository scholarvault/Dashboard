/**
 * Money: the platform administrator's payment desk, with five tabs.
 *
 * QuickPay links, the ledger, invoices and the invoice settings all read and
 * write the live database.
 */
import { useEffect, useState } from "react";
import { useLocation } from "@tanstack/react-router";
import { Lock } from "lucide-react";
import { useIsAdmin } from "@/app/api";
import { SegmentedControl } from "@/components/hairline/segmented-control";
import { QuickPayLinks } from "./quickpay-links";
import { MoneyLedger } from "./ledger";
import { Invoices } from "./invoices";
import { MoneySettings } from "./settings";
import { CheckoutAttempts } from "./checkout-attempts";

type Tab = "links" | "invoices" | "ledger" | "settings" | "checkouts";

export function MoneyStudio() {
  const href = useLocation().href;
  const [tab, setTab] = useState<Tab>(() => new URLSearchParams(window.location.search).get("tab") === "checkouts" ? "checkouts" : "links");
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("tab") === "checkouts") setTab("checkouts");
  }, [href]);
  const admin = useIsAdmin();
  if (admin === undefined) return <div className="h-40 animate-pulse rounded-2xl border border-line bg-surface" aria-busy />;
  if (!admin) return <TeamOnly what="Money" />;
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="max-w-full overflow-x-auto"><SegmentedControl
        label="Money"
        radius="rounded"
        className="self-start"
        value={tab}
        onValueChange={(v) => setTab(v as Tab)}
        options={[
          { value: "links", label: "QuickPay links" },
          { value: "invoices", label: "Invoices" },
          { value: "ledger", label: "Ledger" },
          { value: "checkouts", label: "Checkout attempts" },
          { value: "settings", label: "Settings" },
        ]}
      /></div>
      {tab === "links" ? <QuickPayLinks /> : tab === "ledger" ? <MoneyLedger /> : tab === "invoices" ? <Invoices /> : tab === "checkouts" ? <CheckoutAttempts /> : <MoneySettings />}
    </div>
  );
}

/** What another organizer sees on a team-only page reached by its address. The Worker refuses the data anyway. */
export function TeamOnly({ what }: { what: string }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center rounded-2xl border border-line bg-surface px-6 py-12 text-center shadow-card">
      <span className="grid size-10 place-items-center rounded-full bg-sunken text-ink-2">
        <Lock className="size-4" />
      </span>
      <p className="mt-3 text-[14px] font-semibold text-ink">{what} is run by the ScholarVault team</p>
      <p className="mt-1 text-[12.5px] leading-relaxed text-ink-3">
        Your conference's own payments are under the conference: Registrations and payments. Ask the team if you need something from here.
      </p>
    </div>
  );
}
