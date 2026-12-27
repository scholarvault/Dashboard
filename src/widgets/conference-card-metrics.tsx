/**
 * Keep registration counts on the same baseline and give mixed-currency revenue
 * its own row when a conference card is narrow. Container queries follow the
 * actual card width, not the viewport or a different widget's layout.
 */
export function ConferenceCardMetrics({
  papers,
  confirmed,
  pending = 0,
  collected,
}: {
  papers: number;
  confirmed: number;
  pending?: number;
  collected: string;
}) {
  const hasPending = pending > 0;
  const grid = hasPending
    ? "grid-cols-3 @[28rem]/metrics:grid-cols-[repeat(3,minmax(0,1fr))_minmax(0,1.65fr)]"
    : "grid-cols-2 @[28rem]/metrics:grid-cols-[repeat(2,minmax(0,1fr))_minmax(0,1.45fr)]";
  return (
    <div className="pointer-events-none @container/metrics min-w-0 border-t border-line pt-2.5 @[52rem]/series:border-l @[52rem]/series:border-t-0 @[52rem]/series:pt-0 @[52rem]/series:pl-5">
      <dl aria-label="Conference summary" className={`grid min-w-0 gap-x-2 gap-y-2.5 text-[11px] text-ink-3 ${grid}`}>
        <div className="flex min-w-0 flex-col text-center" data-metric="papers">
          <dt className="order-2">Papers</dt>
          <dd className="order-1 num text-[13px] font-semibold text-ink">{papers}</dd>
        </div>
        <div className="flex min-w-0 flex-col text-center" data-metric="confirmed">
          <dt className="order-2">Confirmed</dt>
          <dd className="order-1 num text-[13px] font-semibold text-ink">{confirmed}</dd>
        </div>
        {hasPending && (
          <div className="flex min-w-0 flex-col text-center text-warn" data-metric="pending">
            <dt className="order-2">Pending</dt>
            <dd className="order-1 num text-[13px] font-semibold">{pending}</dd>
          </div>
        )}
        <div
          data-metric="collected"
          className="col-span-full flex min-w-0 items-baseline justify-between gap-2 border-t border-line pt-2 @[28rem]/metrics:col-span-1 @[28rem]/metrics:flex-col @[28rem]/metrics:items-end @[28rem]/metrics:justify-start @[28rem]/metrics:gap-0 @[28rem]/metrics:border-t-0 @[28rem]/metrics:border-l @[28rem]/metrics:pt-0 @[28rem]/metrics:pl-3"
        >
          <dt className="shrink-0 @[28rem]/metrics:order-2">Collected</dt>
          <dd className="num min-w-0 text-right text-[13px] font-semibold text-ink [overflow-wrap:anywhere] @[28rem]/metrics:order-1">{collected}</dd>
        </div>
      </dl>
    </div>
  );
}
