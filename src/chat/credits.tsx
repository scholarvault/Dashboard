import {GoldChoice} from "./gold-choice";
"use client";

/**
 * Chat credits, in the chat.
 *
 * The meter is hairline's `usage-meter`: quiet while there is room, amber at a
 * fifth left, red and "No credits left" at zero. The top-up is a dialog with
 * the three packs; paying opens Dodo's hosted checkout, so no card data ever
 * touches this app.
 */
import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Coins, Sparkles } from "lucide-react";
import { UsageMeter } from "@/components/hairline/usage-meter";
import { StatusButton, type ActionStatus } from "@/components/hairline/status-button";
import { Dialog, DialogPopup, DialogHeader, DialogTitle, DialogDescription, DialogPanel } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { usePost, useTokenGetter } from "@/app/api";
import { rememberAnalyticsCheckout } from "@/lib/analytics";

export type Wallet = { periodStart: string; granted: number; used: number; purchased: number; remaining: number };
import { packOrder, packPrice } from "@/app/billing/pack-price";
export type Pack = import("@/app/api").CreditPack;

type CreditsState = {
  wallet: Wallet | null;
  packs: Pack[];
  freePerMonth: number | null;
  paymentsReady: boolean;
};

const EMPTY: CreditsState = { wallet: null, packs: [], freePerMonth: null, paymentsReady: false };

export function useCredits(live: boolean) {
  const [state, setState] = React.useState<CreditsState>(EMPTY);

  const getToken = useTokenGetter();
  /** Reads the wallet again; resolves with it (null when it could not be read). */
  const refresh = React.useCallback(async (): Promise<Wallet | null> => {
    if (!live) return null;
    try {
      const token = await getToken();
      const res = await fetch("/api/credits", { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      if (!res.ok) return null;
      const data = (await res.json()) as CreditsState;
      if (!data.wallet || !Number.isFinite(data.wallet.remaining) || !Number.isFinite(data.wallet.granted) || !Number.isFinite(data.wallet.purchased)) return null;
      setState({ ...EMPTY, ...data });
      return data.wallet ?? null;
    } catch {
      /* offline: keep the last known wallet */
      return null;
    }
  }, [live]); // eslint-disable-line react-hooks/exhaustive-deps

  React.useEffect(() => {
    void refresh();
    if(!live)return;
    const onFocus=()=>{if(!document.hidden)void refresh()};
    window.addEventListener("focus",onFocus);
    window.addEventListener("sv:scan-wallet",onFocus);
    return ()=>{window.removeEventListener("focus",onFocus);window.removeEventListener("sv:scan-wallet",onFocus)};
  }, [refresh,live]);

  /** The Worker sends the wallet after every turn, so the meter never guesses. */
  const queries = useQueryClient();
  const setWallet = React.useCallback((wallet: Wallet) => {
    setState((s) => ({ ...s, wallet }));
    // Refresh each active account reader with its own authenticated request.
    void queries.invalidateQueries({queryKey:["credits"]});
    void queries.invalidateQueries({queryKey:["credit-usage"]});
  }, [queries]);

  return { ...state, refresh, setWallet };
}



export function CreditMeter({
  wallet,
  freePerMonth,
  onTopUp,
  className,
}: {
  wallet: Wallet | null;
  freePerMonth: number | null;
  onTopUp: () => void;
  className?: string;
}) {
  if (!wallet) return null;
  const total = wallet.granted + wallet.purchased;
  const used = Math.max(0, total - wallet.remaining);
  const out = wallet.remaining <= 0;
  // Quiet until it matters: a full wallet is not news. The line appears at a
  // fifth left, which is when a researcher can still do something about it.
  const low = !out && total > 0 && wallet.remaining / total <= 0.2;
  if (!low && !out) return null;

  return (
    <div className={cn("flex items-center gap-3", className)}>
      <UsageMeter
        used={used}
        limit={Math.max(1, total)}
        unit="credits"
        label={out ? "No credits left" : `${wallet.remaining.toLocaleString("en-IN")} of ${total.toLocaleString("en-IN")} left`}
        resetAt={nextReset(wallet.periodStart)}
        lowAt={0.2}
        onUpgrade={onTopUp}
        upgradeLabel="Add credits"
        className="min-w-0 flex-1"
      />
      {freePerMonth != null && <span className="hidden shrink-0 font-mono text-[11px] text-ink-3 sm:block">{freePerMonth}/mo free</span>}
    </div>
  );
}

function nextReset(periodStart: string): Date {
  const [y, m] = periodStart.split("-").map(Number);
  return new Date(Date.UTC(y, m, 1));
}

export function TopUpDialog({
  open,
  onOpenChange,
  packs,
  paymentsReady,
  onCheckoutOpened,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  packs: Pack[];
  paymentsReady: boolean;
  onCheckoutOpened: () => void;
}) {
  const [busy, setBusy] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState<Record<string, ActionStatus>>({});
  const [error, setError] = React.useState<string | null>(null);
  const post = usePost();

  async function buy(pack: Pack) {
    if(busy||!pack.ready||!paymentsReady)return;
    setError(null);
    setBusy(pack.id);
    setStatus((s) => ({ ...s, [pack.id]: "pending" }));
    // The same purchase call as Plan and credits; opened in a new tab so the thread stays.
    const tab = window.open("", "_blank");
    try {
      const data = await post<{ url?: string | null; sessionId?:string; error?: string }>("/billing/dodo/checkout", packOrder(pack)).catch((e: Error) => ({ url: null, sessionId:undefined, error: e.message }));
      if (!data.url) {
        tab?.close();
        setStatus((s) => ({ ...s, [pack.id]: "error" }));
        setError(data.error ?? "The checkout could not open.");
        return;
      }
      setStatus((s) => ({ ...s, [pack.id]: "success" }));
      rememberAnalyticsCheckout(data.sessionId);
      if (tab) {tab.opener=null;tab.location.href = data.url;}
      else window.location.assign(data.url);
      onOpenChange(false);
      onCheckoutOpened();
    } catch {
      tab?.close();
      setStatus((s) => ({ ...s, [pack.id]: "error" }));
      setError("The checkout could not open.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Coins className="size-4 text-brand" /> Add credits
          </DialogTitle>
          <DialogDescription>
            Choose a one-time pack. Unused purchased credits carry over.
          </DialogDescription>
        </DialogHeader>
        <DialogPanel className="flex flex-col gap-2.5">
          {packs.map((p) => (
            <div
              key={p.id}
              className="flex items-center justify-between gap-4 rounded-xl border border-line bg-surface px-4 py-3"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold text-ink">
                  {p.label} · {p.credits.toLocaleString("en-IN")} credits
                </p>
                <p className="text-xs text-ink-2">{p.note}</p>
              </div>
              <StatusButton
                size="sm"
                variant={p.id === "research" ? "primary" : "outline"}
                status={status[p.id] ?? "idle"}
                labels={{ idle: "Buy "+packPrice(p), pending: "Opening", success: "Opened", error: "Retry" }}
                disabled={!p.ready || !paymentsReady || busy !== null}
                onClick={() => void buy(p)}
                onReset={() => setStatus((s) => ({ ...s, [p.id]: "idle" }))}
                resetAfter={2500}
              />
            </div>
          ))}
          {error && <p className="text-xs text-red-600">{error}</p>}
          {!paymentsReady && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
              Payments are not switched on yet. Try again later.
            </p>
          )}
          <GoldChoice disabled={busy!==null} close={()=>onOpenChange(false)}/>
          <p className="pb-2 text-center text-xs text-ink-2">Confirm payment at Dodo checkout.</p>
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}

/** Shown in place of the composer when the wallet is empty. The thread stays readable. */
export function OutOfCredits({ onTopUp, resetAt }: { onTopUp: () => void; resetAt: string }) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-xl border border-amber-300/60 bg-amber-50/70 px-4 py-3">
      <p className="flex items-center gap-2 text-sm font-semibold text-ink">
        <Sparkles className="size-4 text-amber-600" /> You have used this month's credits
      </p>
      <p className="text-xs text-ink-2">
        They reset on {nextReset(resetAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}. Add a pack to keep going now.
      </p>
      <StatusButton size="sm" variant="primary" labels={{ idle: "Add credits" }} onClick={onTopUp} />
    </div>
  );
}
