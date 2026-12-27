/**
 * Registrations and payments, redesigned (Dec 2026). Not the old list of rows:
 *  - Money first: the total rolls up, a 14-day sparkline under it, and a
 *    Hairline DonutChart splits who registered by category.
 *  - Needs you: wires to approve as ApprovalCards (the UTR is matched before
 *    you approve) and unfinished checkouts with one Remind.
 *  - The roster is a Hairline DataTable (cards on a phone), filtered by a
 *    segmented control. Day-of attendance is one tap-through control:
 *    Check in → Attended → Presented, which certificates read later.
 * Sample people and money with Demo data on. With it off, the open
 * conference's registrations through production's participants route
 * (GET /api/conferences/organizer/:slug/participants: registrations,
 * categories, payments, attendance), mapped to the same rows. Approve wire,
 * Not received, Check in and the On the day control PATCH that route.
 */
import { useEffect, useMemo, useState } from "react";
import { useOrgApi, useOrgQuery, useRealMode, useRefreshOrg } from "@/app/real/organizer";
import { motion } from "motion/react";
import { BadgeCheck, CircleDashed, HandCoins, Mail, ShoppingCart, Wallet } from "lucide-react";
import { ApprovalCard } from "@/components/hairline/approval-card";
import { DataTable } from "@/components/hairline/data-table";
import { DonutChart } from "@/components/hairline/donut-chart";
import { NumberRoll } from "@/components/hairline/number-roll";
import { Sparkline } from "@/components/hairline/sparkline";
import { toast } from "@/components/hairline/toast-stack";
import { cn } from "@/lib/utils";
import { conferenceRevenueByCurrency, formatConferenceMoney, formatConferenceRevenue, isAwaitingRegistrationPayment, isConfirmedRegistration, registrationRevenue } from "@/lib/conference-registration-metrics";
import { Seg } from "@/widgets/kit";
import { useCurrentConference } from "../conferences";
import { AsyncButton, wait } from "../kit";

type State = "paid" | "wire" | "waiting" | "waived" | "failed" | "refund_pending" | "other";
type Step = 0 | 1 | 2 | 3;
type Reg = { id: string; name: string; inst: string; cat: string; via: string; amount: number; cur: string; state: State; step: Step; utr?: string; regId?: string; at?: string; confirmed?: boolean; awaitingPayment?: boolean };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ProdReg = Record<string, any>;
const STEP_OF: Record<string, Step> = { registered: 0, checked_in: 1, attended: 2, presented: 3 };
const STEP_TO = ["registered", "checked_in", "attended", "presented"] as const;
const PROVIDER: Record<string, string> = { federal_omniware: "Omniware", omniware: "Omniware", dodo: "Dodo", bank_transfer: "Bank wire", bank: "Bank wire", quickpay: "QuickPay" };
/** One registration from production's participants route, as a roster row. */
function toReg(r: ProdReg): Reg {
  const ca = r.custom_answers ?? {};
  const snap = r.attendee_snapshot ?? {};
  const pays: ProdReg[] = r.payments ?? [];
  const paidVia = pays.find((p) => p.status === "paid") ?? pays[0];
  const utr: string | undefined = ca.utr_number ?? ca.utr ?? undefined;
  const isWire = Boolean(utr) || pays.some((p) => /bank|wire|neft/i.test(String(p.provider)));
  const awaiting = isAwaitingRegistrationPayment(r);
  const state: State = r.payment_status === "paid" ? "paid" : r.payment_status === "waived" ? "waived"
    : r.payment_status === "failed" ? "failed" : r.payment_status === "refund_pending" ? "refund_pending"
    : awaiting ? (isWire ? "wire" : "waiting") : "other";
  const participant = Array.isArray(r.participant) ? r.participant[0] : r.participant;
  return {
    id: r.registration_number ?? r.id, regId: r.id,
    name: snap.name ?? snap.full_name ?? "Delegate", inst: snap.institution ?? snap.organization ?? "",
    cat: r.category?.name ?? String(r.participant_type ?? "").replace(/_/g, " "),
    via: state === "waived" ? "Waived" : state === "waiting" ? (pays.length ? "Checkout not finished" : "Not paid yet") : paidVia ? `${PROVIDER[paidVia.provider] ?? paidVia.provider}${utr ? ` · UTR ${utr}` : ""}` : utr ? `Bank wire · UTR ${utr}` : "",
    amount: Number(r.amount_due ?? 0), cur: String(r.currency ?? "").toUpperCase(), state,
    step: STEP_OF[String(participant?.participation_status ?? "registered")] ?? 0, utr, at: r.created_at,
    confirmed: isConfirmedRegistration(r), awaitingPayment: awaiting,
  };
}

const currencyOf = (r: Reg) => r.cur === "₹" ? "INR" : r.cur === "$" ? "USD" : r.cur;
const confirmedSeat = (r: Reg) => r.confirmed !== false && (r.state === "paid" || r.state === "waived");

/** Fourteen days of INR takings from real registrations (paid, by the day they registered). */
function lastFortnight(rows: Reg[]) {
  const out: { value: number; label: string }[] = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = d.toLocaleDateString("en-CA");
    out.push({ value: rows.filter((r) => r.state === "paid" && currencyOf(r) === "INR" && r.at && new Date(r.at).toLocaleDateString("en-CA") === key).reduce((a, r) => a + r.amount, 0), label: d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }) });
  }
  return out;
}

const ROWS: Reg[] = [
  { id: "REG-261204-7ACE", name: "P. Iyer", inst: "Sample engineering college", cat: "Faculty", via: "Omniware · UPI", amount: 4999, cur: "₹", state: "paid", step: 3 },
  { id: "REG-261203-19BD", name: "V. Krishnan", inst: "Sample university", cat: "Student", via: "Bank wire", amount: 2499, cur: "₹", state: "wire", step: 0, utr: "4021 7781 9902" },
  { id: "REG-261201-55F0", name: "J. Okafor", inst: "Sample institute, Lagos", cat: "International", via: "Dodo · card", amount: 120, cur: "$", state: "paid", step: 1 },
  { id: "REG-261130-0C11", name: "M. Joseph", inst: "Sample institute of technology", cat: "Listener", via: "Checkout not finished", amount: 999, cur: "₹", state: "waiting", step: 0 },
  { id: "REG-261129-A2E4", name: "D. Ramesh", inst: "Sample university", cat: "Faculty", via: "Waived · keynote", amount: 0, cur: "₹", state: "waived", step: 2 },
  { id: "REG-261128-3F17", name: "K. Bose", inst: "Sample university", cat: "Student", via: "Omniware · net banking", amount: 2499, cur: "₹", state: "paid", step: 0 },
  { id: "REG-261127-90C2", name: "L. Thomas", inst: "Sample institute of statistics", cat: "Faculty", via: "Omniware · card", amount: 4999, cur: "₹", state: "paid", step: 0 },
  { id: "REG-261126-6B08", name: "A. Rao", inst: "Sample university", cat: "Student", via: "Bank wire", amount: 2499, cur: "₹", state: "wire", step: 0, utr: "5530 1194 2271" },
];

const STATE: Record<State, { label: string; tone: string; icon: React.ReactNode }> = {
  paid: { label: "Paid", tone: "bg-ok-wash text-ok", icon: <BadgeCheck /> },
  wire: { label: "Wire to approve", tone: "bg-warn-wash text-warn", icon: <HandCoins /> },
  waiting: { label: "Not paid", tone: "bg-sunken text-ink-3", icon: <CircleDashed /> },
  waived: { label: "Waived", tone: "bg-info-wash text-info", icon: <Wallet /> },
  failed: { label: "Payment failed", tone: "bg-bad-wash text-bad", icon: <CircleDashed /> },
  refund_pending: { label: "Refund pending", tone: "bg-warn-wash text-warn", icon: <Wallet /> },
  other: { label: "Not confirmed", tone: "bg-sunken text-ink-3", icon: <CircleDashed /> },
};
const STEPS = ["Not here yet", "Checked in", "Attended", "Presented"] as const;

/** Fourteen days of takings, a shape for the sparkline. Sample. */
const DAYS = [8, 12, 9, 15, 22, 18, 14, 25, 31, 27, 19, 34, 41, 38].map((v, i) => ({ value: v * 1000, label: `${i + 24 > 30 ? i - 6 : i + 24} ${i + 24 > 30 ? "Dec" : "Nov"}` }));

export function RegistrationsBoard() {
  const c = useCurrentConference();
  const real = useRealMode();
  const q = useOrgQuery<{ registrations: ProdReg[] }>("org-participants", (slug) => `/conferences/organizer/${slug}/participants`);
  const api = useOrgApi();
  const refresh = useRefreshOrg();
  const [rows, setRows] = useState(real ? [] : ROWS);
  useEffect(() => {
    if (real) setRows((q.data?.registrations ?? []).filter((r) => r.registration_status !== "cancelled" && r.payment_status !== "cancelled" && r.payment_status !== "refunded").map(toReg));
  }, [real, q.data]);
  const [filter, setFilter] = useState<"all" | State>("all");
  const sample = c?.numbers;
  // With real data every figure is counted from the rows themselves, so the money card and the roster agree.
  const n = real
    ? {
        registered: rows.filter(confirmedSeat).length,
        awaitingPayment: rows.filter(r => r.awaitingPayment).length,
        paid: rows.filter(r => r.state === "paid").length,
        revenue: 0,
        revenueByCurrency: registrationRevenue(rows.map(r => ({
          id: r.regId, registration_status: r.confirmed ? "confirmed" : "pending", payment_status: r.state,
          amount_due: r.amount, currency: currencyOf(r),
        }))),
      }
    : sample;
  const wires = rows.filter((r) => r.state === "wire");
  const unfinished = rows.filter((r) => r.state === "waiting").length;
  const awaiting = real ? n?.awaitingPayment ?? 0 : n?.awaitingPayment ?? rows.filter(r => r.state === "waiting" || r.state === "wire").length;
  const shown = useMemo(() => rows.filter((r) => filter === "all" || r.state === filter), [rows, filter]);
  /** Real: production's participants PATCH. Sample: this tab only. */
  const patch = async (r: Reg, body: Record<string, unknown>) => {
    await api(`/conferences/organizer/${q.slug}/participants`, { method: "PATCH", body: JSON.stringify({ registration_id: r.regId, ...body }) });
  };
  const setStep = (id: string, step: Step) => {
    const r = rows.find((x) => x.id === id);
    setRows((all) => all.map((x) => (x.id === id ? { ...x, step } : x)));
    if (!real || !r) return;
    patch(r, { action: "participation", status: STEP_TO[step] }).then(
      () => refresh("org-participants"),
      (e: unknown) => (setRows((all) => all.map((x) => (x.id === id ? { ...x, step: r.step } : x))), toast.error("Attendance didn't save", { description: e instanceof Error ? e.message : undefined })),
    );
  };
  const byCat = Object.entries(rows.filter(confirmedSeat).reduce<Record<string, number>>((m, r) => ((m[r.cat || "Other"] = (m[r.cat || "Other"] ?? 0) + 1), m), {})).sort((a, b) => b[1] - a[1]);

  if (real && q.isLoading) return <div className="h-64 animate-pulse rounded-2xl border border-line bg-surface" aria-busy="true" />;
  if (real && q.error) return <p className="rounded-xl bg-bad-wash p-4 text-[13px] text-bad">{(q.error as Error).message}</p>;
  if (!n || (real ? rows.length === 0 : n.registered === 0 && awaiting === 0))
    return (
      <div className="flex flex-col items-start gap-2 rounded-2xl border border-dashed border-line-strong p-6">
        <ShoppingCart className="size-5 text-ink-3" />
        <p className="text-[13px] font-semibold text-ink">No registrations yet</p>
        <p className="max-w-md text-xs text-ink-3">They arrive once fees are set and registration opens. Set fees in Conference settings, then connect a gateway in Connections.</p>
      </div>
    );

  return (
    <div className="flex flex-col gap-4">
      {/* Money and who */}
      <div className="grid gap-3 lg:grid-cols-[1.35fr_1fr]">
        <section className="relative overflow-hidden rounded-2xl border border-line bg-surface p-4 sm:p-5">
          <div className="pointer-events-none absolute -right-16 -top-16 size-48 rounded-full bg-brand-wash/60 blur-3xl" />
          <p className="text-xs text-ink-3">Collected for {c?.short}</p>
          <p className="num mt-1 flex flex-wrap items-baseline gap-1 break-words text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            {formatConferenceRevenue(conferenceRevenueByCurrency(n))}
          </p>
          <Sparkline data={real ? lastFortnight(rows) : DAYS} variant="area" height={56} showScrubber prefix="₹" label="INR collected per day, last 14 days" className="mt-3 w-full" />
          <dl className="mt-4 grid grid-cols-4 gap-2 border-t border-line pt-3">
            {[
              ["Confirmed", n.registered],
              ["Paid", n.paid],
              ["Awaiting payment", awaiting],
              ["Wires", wires.length],
            ].map(([k, v]) => (
              <div key={k} className="min-w-0">
                <dt className="break-words text-[11px] text-ink-3">{k}</dt>
                <dd className="num text-lg font-semibold text-ink">
                  <NumberRoll value={Number(v)} />
                </dd>
              </div>
            ))}
          </dl>
        </section>
        <DonutChart
          title="Confirmed delegates"
          description={real ? "By category" : "By category · sample"}
          centerLabel="confirmed"
          data={real ? byCat.slice(0, 5).map(([label, value], i) => ({ id: label, label, value, color: `var(--chart-${i + 1})` })) : [
            { id: "faculty", color: "var(--chart-1)", label: "Faculty", value: Math.round(n.registered * 0.44) },
            { id: "student", color: "var(--chart-2)", label: "Student", value: Math.round(n.registered * 0.36) },
            { id: "intl", color: "var(--chart-3)", label: "International", value: Math.round(n.registered * 0.1) },
            { id: "listener", color: "var(--chart-4)", label: "Listener", value: n.registered - Math.round(n.registered * 0.44) - Math.round(n.registered * 0.36) - Math.round(n.registered * 0.1) },
          ]}
          className="rounded-2xl border border-line bg-surface"
        />
      </div>

      {/* Needs you */}
      {(wires.length > 0 || unfinished > 0) && (
        <section>
          <h3 className="mb-2 text-[13px] font-semibold text-ink">Needs you</h3>
          <div className="-mx-3 flex snap-x gap-3 overflow-x-auto px-3 pb-1 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 xl:grid-cols-3 [scrollbar-width:none]">
            {wires.map((w) => (
              <motion.div key={w.id} layout exit={{ opacity: 0, scale: 0.96 }} className="w-[85%] shrink-0 snap-start sm:w-auto">
                <ApprovalCard
                  title={`Wire from ${w.name}`}
                  description={`${w.cat} · ${w.id}`}
                  details={[
                    { label: "Amount", value: <span className="num">₹{w.amount.toLocaleString("en-IN")}</span> },
                    { label: "UTR", value: <span className="font-mono">{w.utr}</span> },
                    ...(real ? [] : [{ label: "Bank statement", value: <span className="text-ok">Matched on 6 Dec</span> }]),
                  ]}
                  reason={real ? "Check the UTR on your bank statement first. Approving confirms the registration and emails the delegate their receipt." : "Approving confirms the registration and emails the delegate. Sample: nothing is sent."}
                  approveLabel="Approve wire"
                  denyLabel="Not received"
                  onApprove={() =>
                    real
                      ? patch(w, { action: "confirm_bank_wire" }).then(
                          () => (setRows((all) => all.map((r) => (r.id === w.id ? { ...r, state: "paid", confirmed: true, awaitingPayment: false, via: `Bank wire · UTR ${w.utr}` } : r))), toast.success(`Wire from ${w.name} approved`, { description: "Confirmed, and the receipt is on its way." }), refresh("org-participants")),
                          (e: unknown) => void toast.error("Not approved", { description: e instanceof Error ? e.message : undefined }),
                        )
                      : setTimeout(() => setRows((all) => all.map((r) => (r.id === w.id ? { ...r, state: "paid", confirmed: true, awaitingPayment: false, via: `Bank wire · UTR ${w.utr}` } : r))), 900)
                  }
                  onDeny={() =>
                    real
                      ? patch(w, { action: "reject_bank_wire" }).then(
                          () => (setRows((all) => all.map((r) => (r.id === w.id ? { ...r, state: "failed", confirmed: false, awaitingPayment: false } : r))), refresh("org-participants")),
                          (e: unknown) => void toast.error("That didn't save", { description: e instanceof Error ? e.message : undefined }),
                        )
                      : setTimeout(() => setRows((all) => all.map((r) => (r.id === w.id ? { ...r, state: "failed", confirmed: false, awaitingPayment: false } : r))), 900)
                  }
                  className="h-full"
                />
              </motion.div>
            ))}
            <div className="flex w-[85%] shrink-0 snap-start flex-col justify-between gap-3 rounded-2xl border border-line bg-surface p-4 sm:w-auto">
              <div className="flex items-start gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-sunken text-ink-2">
                  <ShoppingCart className="size-4" />
                </span>
                <div>
                  <p className="text-[13px] font-semibold text-ink">
                    <span className="num">{unfinished}</span> started but did not pay
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-3">{real ? "Their checkout link stays open: send it from Messages, or filter the roster to Not paid." : "Each gets one reminder with their own checkout link, so they pick up where they stopped."}</p>
                </div>
              </div>
              {real ? (
                <button type="button" className="self-start text-xs font-medium text-ink underline underline-offset-2" onClick={() => setFilter("waiting")}>
                  Show them
                </button>
              ) : <AsyncButton
                run={async () => {
                  await wait(900);
                  toast.success(`${unfinished} reminders ready`, { description: "Sample: nothing was sent." });
                }}
                labels={{ idle: "Remind them", pending: "Preparing", success: "Ready" }}
                icon={<Mail />}
                className="self-start"
              />}
            </div>
          </div>
        </section>
      )}

      {/* Roster */}
      <section className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="mr-auto text-[13px] font-semibold text-ink">Delegates</h3>
          <div className="-mx-3 w-[calc(100%+1.5rem)] overflow-x-auto px-3 sm:mx-0 sm:w-auto sm:px-0 [scrollbar-width:none]">
            <Seg
              value={filter}
              onChange={setFilter}
              options={[
                { value: "all", label: "All" },
                { value: "paid", label: "Paid" },
                { value: "wire", label: "Wires" },
                { value: "waiting", label: "Not paid" },
                { value: "waived", label: "Waived" },
                { value: "failed", label: "Failed" },
                { value: "refund_pending", label: "Refund pending" },
              ]}
            />
          </div>
        </div>
        <DataTable<Reg>
          key={filter}
          label="Delegates"
          noun={["delegate", "delegates"]}
          rows={shown}
          searchable
          searchPlaceholder="Name, registration or UTR"
          selectable
          columns={[
            { key: "name", header: "Delegate", value: (r) => `${r.name} ${r.id} ${r.utr ?? ""}`, cell: (r) => <Person r={r} />, searchable: true, card: "title" },
            { key: "cat", header: "Category", value: (r) => r.cat, cell: (r) => <span className="text-xs text-ink-2">{r.cat}</span>, card: "subtitle", width: "110px" },
            { key: "amount", header: "Amount", value: (r) => formatConferenceMoney(r.amount, currencyOf(r)), cell: (r) => <Amount r={r} />, align: "right", width: "130px", card: "trailing" },
            { key: "state", header: "Status", value: (r) => STATE[r.state].label, cell: (r) => <StatePill s={r.state} />, width: "130px", card: "hidden" },
            { key: "step", header: "On the day", value: (r) => r.step, cell: (r) => <Attendance r={r} onStep={(s) => setStep(r.id, s)} />, sortable: true, width: "170px" },
          ]}
          actions={[
            {
              id: "checkin",
              label: "Check in",
              progress: ["Checking in", "Checked in"],
              run: async (sel) => {
                const due = sel.filter((r) => confirmedSeat(r) && r.step === 0);
                const ids = new Set(due.map((r) => r.id));
                setRows((all) => all.map((r) => (ids.has(r.id) ? { ...r, step: 1 } : r)));
                if (real) {
                  const res = await Promise.allSettled(due.map((r) => patch(r, { action: "participation", status: "checked_in" })));
                  const bad = res.filter((x) => x.status === "rejected").length;
                  if (bad) toast.error(`${bad} not checked in`, { description: "Only confirmed, paid or waived registrations can be." });
                  refresh("org-participants");
                }
              },
            },
            ...(real ? [] : [{ id: "remind", label: "Remind to pay", progress: ["Preparing", "Ready"] as [string, string], run: async () => void (await wait(700), toast.success("Reminders ready", { description: "Sample: nothing was sent." })) }]),
          ]}
        />
        <p className="text-[11px] text-ink-3">{real ? "A wire is approved only once its UTR matches the bank statement. Attendance feeds who gets which certificate." : "Sample delegates and money. A wire is approved only once its UTR matches the bank statement. Attendance feeds who gets which certificate."}</p>
      </section>
    </div>
  );
}

function Person({ r }: { r: Reg }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <span className={cn("grid size-8 shrink-0 place-items-center rounded-full text-[11px] font-semibold [&_svg]:size-3.5", STATE[r.state].tone)}>{STATE[r.state].icon}</span>
      <span className="min-w-0">
        <span className="block truncate text-[13px] font-medium text-ink">{r.name}</span>
        <span className="block truncate font-mono text-[10px] text-ink-3">{r.id}</span>
      </span>
    </span>
  );
}

function Amount({ r }: { r: Reg }) {
  return (
    <span className="flex flex-col items-end">
      <span className="num text-[13px] font-semibold text-ink">{r.amount ? formatConferenceMoney(r.amount, currencyOf(r)) : "–"}</span>
      <span className="truncate text-[10px] text-ink-3">{r.via}</span>
    </span>
  );
}

function StatePill({ s }: { s: State }) {
  return <span className={cn("inline-flex h-5 items-center rounded-md px-1.5 text-[11px] font-medium", STATE[s].tone)}>{STATE[s].label}</span>;
}

/** One control for the day: tap to move a delegate along; three dots fill as they go. Unpaid people can't be checked in. */
function Attendance({ r, onStep }: { r: Reg; onStep: (s: Step) => void }) {
  const can = confirmedSeat(r);
  const next = ((r.step + 1) % 4) as Step;
  return (
    <button
      type="button"
      disabled={!can}
      onClick={(e) => {
        e.stopPropagation();
        onStep(next);
      }}
      title={can ? `Mark: ${STEPS[next]}` : "Registration not confirmed"}
      className="group inline-flex h-7 items-center gap-2 rounded-lg border border-line bg-paper px-2 text-xs text-ink-2 transition-colors hover:border-line-strong disabled:opacity-40"
    >
      <span className="flex gap-0.5" aria-hidden>
        {[1, 2, 3].map((i) => (
          <span key={i} className="relative h-1.5 w-3 overflow-hidden rounded-full bg-line-strong">
            <motion.span initial={false} animate={{ scaleX: r.step >= i ? 1 : 0 }} transition={{ type: "spring", stiffness: 420, damping: 30 }} className="absolute inset-0 origin-left rounded-full bg-ok" />
          </span>
        ))}
      </span>
      <motion.span key={r.step} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="whitespace-nowrap">
        {can ? STEPS[r.step] : "Not paid"}
      </motion.span>
    </button>
  );
}
