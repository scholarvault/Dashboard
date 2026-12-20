/**
 * The only credit indicator in the chat (13 Dec 2026, owner's call): a small Hairline `usage-meter` ring beside Send,
 * filling as this month's credits are used, amber under a fifth left, red when out. Hover or tap opens a coss Popover:
 * "189 of 250 credits left this month · resets 1 Jan", and Top up when low or out. No cost text on answers or in the
 * composer; a free turn simply doesn't move the ring.
 */
import { Popover, PopoverPopup, PopoverTrigger } from "@/components/ui/popover";
import { UsageMeter } from "@/components/hairline/usage-meter";
import { cn } from "@/lib/utils";
import type { Wallet } from "./credits";

const resetDate = (periodStart: string) => {
  const [y, m] = periodStart.split("-").map(Number);
  return new Date(Date.UTC(y, m, 1));
};

export function CreditRing({ wallet, onTopUp }: { wallet: Wallet | null; onTopUp: () => void }) {
  if (!wallet) return null;
  const total = Math.max(1, wallet.granted + wallet.purchased);
  const left = Math.max(0, wallet.remaining);
  const used = Math.max(0, total - left);

  const reset = wallet.periodStart && Number.isFinite(Date.parse(wallet.periodStart)) ? resetDate(wallet.periodStart).toLocaleDateString("en-IN", { day: "numeric", month: "short",timeZone:"UTC" }):"next month";
  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        delay={150}
        aria-label={`${left.toLocaleString("en-IN")} of ${total.toLocaleString("en-IN")} credits left this month`}
        className="tap relative grid size-8 place-items-center rounded-full transition-colors hover:bg-accent"
      >
        <UsageMeter variant="ring" used={used} limit={total} unit="credits" label="Credits this month" lowAt={0.2} className="pointer-events-none [&>span]:hidden [&_svg]:size-[18px] [&_circle:first-of-type]:stroke-ink/15" title="" />
      </PopoverTrigger>
      <PopoverPopup side="top" align="end" sideOffset={8} className="w-60">
        <div className="flex flex-col gap-1.5 text-[12.5px]">
          <p className="text-ink">
            <span className="num font-semibold">{left.toLocaleString("en-IN")}</span> of <span className="num">{total.toLocaleString("en-IN")}</span> credits left this month
          </p>
          <p className="text-[11.5px] text-ink-3">Monthly credits reset {reset}. Purchased credits carry over.</p>
          {(
            <button type="button" onClick={onTopUp} className={cn("tap relative mt-1 w-fit rounded-full px-3 py-1 text-[12px] font-medium", left <= 0 ? "bg-ink text-paper" : "border border-line text-ink hover:border-line-strong")}>
              Top up
            </button>
          )}
        </div>
      </PopoverPopup>
    </Popover>
  );
}
