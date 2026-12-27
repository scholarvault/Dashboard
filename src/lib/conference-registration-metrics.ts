/** Organizer metrics use canonical registration rows, never payment-attempt rows. */
export type RegistrationMetricRow = {
  id?: unknown;
  registration_status?: unknown;
  payment_status?: unknown;
  submission_id?: unknown;
  participant_type?: unknown;
  amount_due?: unknown;
  currency?: unknown;
};

export function isConfirmedRegistration(row: RegistrationMetricRow): boolean {
  return row.registration_status === "confirmed" &&
    (row.payment_status === "paid" || row.payment_status === "waived");
}

export function isAwaitingRegistrationPayment(row: RegistrationMetricRow): boolean {
  return row.registration_status === "pending" &&
    (row.payment_status === "not_started" || row.payment_status === "awaiting_payment");
}

/** Defensively count an ID once, using its latest snapshot when supplied in order. */
function uniqueRegistrations<T extends RegistrationMetricRow>(rows: readonly T[]): T[] {
  const keyed = new Map<string, T>();
  const withoutId: T[] = [];
  for (const row of rows) {
    if (typeof row.id === "string" && row.id) keyed.set(row.id, row);
    else withoutId.push(row);
  }
  return [...keyed.values(), ...withoutId];
}

/** Amounts are canonical ledger amounts (two-decimal major units), not FX estimates. */
export function registrationRevenue(rows: readonly RegistrationMetricRow[]): Record<string, number> {
  const minor = new Map<string, number>();
  for (const row of uniqueRegistrations(rows)) {
    if (row.registration_status === "cancelled" || row.payment_status !== "paid") continue;
    const currency = typeof row.currency === "string" ? row.currency.trim().toUpperCase() : "";
    const amount = Number(row.amount_due);
    if (!/^[A-Z]{3}$/.test(currency) || row.amount_due == null || !Number.isFinite(amount) || amount < 0) continue;
    minor.set(currency, (minor.get(currency) ?? 0) + Math.round(amount * 100));
  }
  return Object.fromEntries([...minor].map(([currency, value]) => [currency, value / 100]));
}

export function summarizeRegistrations<T extends RegistrationMetricRow>(rows: readonly T[]) {
  const active = uniqueRegistrations(rows).filter(row => row.registration_status !== "cancelled");
  return {
    active,
    confirmed: active.filter(isConfirmedRegistration),
    awaiting: active.filter(isAwaitingRegistrationPayment),
    paid: active.filter(row => row.payment_status === "paid"),
    waived: active.filter(row => row.payment_status === "waived"),
    failed: active.filter(row => row.payment_status === "failed"),
    revenueByCurrency: registrationRevenue(active),
  };
}

/** A submission funnel counts papers, not seats. Listeners cannot register a paper. */
export function confirmedSubmissionIds(rows: readonly RegistrationMetricRow[], acceptedIds: ReadonlySet<string>): Set<string> {
  return new Set(uniqueRegistrations(rows)
    .filter(row => isConfirmedRegistration(row) &&
      (row.participant_type === "presenter" || row.participant_type === "delegate" || row.participant_type === "co_author") &&
      typeof row.submission_id === "string" && acceptedIds.has(row.submission_id))
    .map(row => row.submission_id as string));
}

/** Compatibility fields from older dashboards, never aggregate amounts of different currencies. */
export function conferenceRevenueByCurrency(numbers: { revenue: number; revenueUsd?: number; revenueByCurrency?: Record<string, number> }): Record<string, number> {
  return numbers.revenueByCurrency ?? { INR: numbers.revenue, ...(numbers.revenueUsd ? { USD: numbers.revenueUsd } : {}) };
}

export function orderedRevenueEntries(amounts: Record<string, number>): [string, number][] {
  const order = (code: string) => code === "INR" ? 0 : code === "USD" ? 1 : 2;
  return Object.entries(amounts).sort(([a], [b]) => order(a) - order(b) || a.localeCompare(b));
}

export function formatConferenceMoney(amount: number, currency: string): string {
  if (!/^[A-Z]{3}$/.test(currency)) return amount.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  return new Intl.NumberFormat(currency === "USD" ? "en-US" : "en-IN", {
    style: "currency", currency, minimumFractionDigits: Number.isInteger(amount) ? 0 : 2, maximumFractionDigits: 2,
  }).format(amount);
}

export function formatConferenceRevenue(amounts: Record<string, number>): string {
  const entries = orderedRevenueEntries(amounts);
  return entries.length ? entries.map(([currency, value]) => formatConferenceMoney(value, currency)).join(" + ") : "₹0";
}
