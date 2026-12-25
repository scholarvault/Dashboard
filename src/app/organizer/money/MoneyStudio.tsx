/**
 * Money: the platform administrator's payment desk, with five tabs.
 *
 * QuickPay links, the ledger, invoices and the invoice settings all read and
 * write the live database.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocation } from "@tanstack/react-router";
import { Lock } from "lucide-react";
import { useIsAdmin } from "@/app/api";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs";
import { QuickPayLinks } from "./quickpay-links";
import { MoneyLedger } from "./ledger";
import { Invoices } from "./invoices";
import { MoneySettings } from "./settings";
import { CheckoutAttempts } from "./checkout-attempts";

const MONEY_TABS = [
  { value: "links", label: "QuickPay links", Panel: QuickPayLinks },
  { value: "invoices", label: "Invoices", Panel: Invoices },
  { value: "ledger", label: "Ledger", Panel: MoneyLedger },
  { value: "checkouts", label: "Checkout attempts", Panel: CheckoutAttempts },
  { value: "settings", label: "Settings", Panel: MoneySettings },
] as const;
type Tab = typeof MONEY_TABS[number]["value"];

export function MoneyStudio() {
  const href = useLocation().href;
  const [tab, setTab] = useState<Tab>(() => new URLSearchParams(window.location.search).get("tab") === "checkouts" ? "checkouts" : "links");
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("tab") === "checkouts") setTab("checkouts");
  }, [href]);
  const admin = useIsAdmin();
  const stripRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const strip = stripRef.current;
    if (!admin || !strip) return;
    // Reveal the chosen tab (including a checkout deep link) by moving only
    // this horizontal strip. scrollIntoView could also move the page.
    const reveal = () => {
      const selected = strip.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
      if (!selected) return;
      const visible = strip.getBoundingClientRect();
      const item = selected.getBoundingClientRect();
      if (item.left < visible.left + 4) strip.scrollLeft += item.left - visible.left - 4;
      else if (item.right > visible.right - 4) strip.scrollLeft += item.right - visible.right + 4;
    };
    reveal();
    const resize = new ResizeObserver(reveal);
    resize.observe(strip);
    return () => resize.disconnect();
  }, [admin, tab]);
  if (admin === undefined) return <div className="h-40 animate-pulse rounded-2xl border border-line bg-surface" aria-busy />;
  if (!admin) return <TeamOnly what="Money" />;
  return (
    <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)} className="min-w-0 gap-4">
      <div
        ref={stripRef}
        className="min-w-0 max-w-full overflow-x-auto overflow-y-hidden pb-px overscroll-x-contain overscroll-y-auto touch-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <TabsList aria-label="Money" variant="underline" activateOnFocus className="w-max justify-start px-1">
          {MONEY_TABS.map(({ value, label }) => (
            <TabsTab key={value} value={value} className="pointer-coarse:min-h-11 focus-visible:ring-inset">
              {label}
            </TabsTab>
          ))}
        </TabsList>
      </div>
      {MONEY_TABS.map(({ value, Panel }) => (
        <TabsPanel key={value} value={value} className="min-w-0">
          <Panel />
        </TabsPanel>
      ))}
    </Tabs>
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
