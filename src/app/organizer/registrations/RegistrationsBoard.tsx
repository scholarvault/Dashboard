/**
 * Registrations and payments, redesigned (Dec 2026). Not the old list of rows:
 *  - Money first: the total rolls up, a 14-day sparkline under it, and a
 *    Hairline DonutChart splits who registered by category.
 *  - Needs you: wires to approve as ApprovalCards (the UTR is matched before
 *    you approve) and unfinished checkouts with one Remind.
 *  - The roster is a Hairline DataTable (cards on a phone), filtered by a
 *    segmented control. Day-of attendance is one tap-through control:
 *    Check in → Attended → Presented, which certificates read later.
 * Sample people and money; nothing is charged, sent or saved.
 */
import { useMemo, useState } from "react";
import { motion } from "motion/react";
import { BadgeCheck, CircleDashed, HandCoins, Mail, ShoppingCart, Wallet } from "lucide-react";
import { ApprovalCard } from "@/components/hairline/approval-card";
import { DataTable } from "@/components/hairline/data-table";
import { DonutChart } from "@/components/hairline/donut-chart";
import { NumberRoll } from "@/components/hairline/number-roll";
import { Sparkline } from "@/components/hairline/sparkline";
import { toast } from "@/components/hairline/toast-stack";
import { cn } from "@/lib/utils";
import { Seg } from "@/widgets/kit";
import { useCurrentConference } from "../conferences";
import { AsyncButton, wait } from "../kit";

type State = "paid" | "wire" | "waiting" | "waived";
type Step = 0 | 1 | 2 | 3;
type Reg = { id: string; name: string; inst: string; cat: string; via: string; amount: number; cur: "₹" | "$"; state: State; step: Step; utr?: string };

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
};
const STEPS = ["Not here yet", "Checked in", "Attended", "Presented"] as const;

/** Fourteen days of takings, a shape for the sparkline. Sample. */
const DAYS = [8, 12, 9, 15, 22, 18, 14, 25, 31, 27, 19, 34, 41, 38].map((v, i) => ({ value: v * 1000, label: `${i + 24 > 30 ? i - 6 : i + 24} ${i + 24 > 30 ? "Dec" : "Nov"}` }));

export function RegistrationsBoard() {
  const c = useCurrentConference();
  const [rows, setRows] = useState(ROWS);
  const [filter, setFilter] = useState<"all" | State>("all");
  const n = c?.numbers;
  const wires = rows.filter((r) => r.state === "wire");
  const unfinished = (n ? n.registered - n.paid : 0) || rows.filter((r) => r.state === "waiting").length;
  const shown = useMemo(() => rows.filter((r) => filter === "all" || r.state === filter), [rows, filter]);
  const setStep = (id: string, step: Step) => setRows((all) => all.map((r) => (r.id === id ? { ...r, step } : r)));

  if (!n || n.registered === 0)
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
          <p className="num mt-1 flex items-baseline gap-1 text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
            ₹<NumberRoll value={n.revenue} />
          </p>
          <Sparkline data={DAYS} variant="area" height={56} showScrubber prefix="₹" label="Collected per day, last 14 days" className="mt-3 w-full" />
          <dl className="mt-4 grid grid-cols-4 gap-2 border-t border-line pt-3">
            {[
              ["Registered", n.registered],
              ["Paid", n.paid],
              ["Not paid", unfinished],
              ["Wires", wires.length],
            ].map(([k, v]) => (
              <div key={k} className="min-w-0">
                <dt className="truncate text-[11px] text-ink-3">{k}</dt>
                <dd className="num text-lg font-semibold text-ink">
                  <NumberRoll value={Number(v)} />
                </dd>
              </div>
            ))}
          </dl>
        </section>
        <DonutChart
          title="Who registered"
          description="By category · sample"
          centerLabel="registered"
          data={[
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
                    { label: "Bank statement", value: <span className="text-ok">Matched on 6 Dec</span> },
                  ]}
                  reason="Approving confirms the registration and emails the delegate. Sample: nothing is sent."
                  approveLabel="Approve wire"
                  denyLabel="Not received"
                  onApprove={() => setTimeout(() => setRows((all) => all.map((r) => (r.id === w.id ? { ...r, state: "paid", via: `Bank wire · UTR ${w.utr}` } : r))), 900)}
                  onDeny={() => setTimeout(() => setRows((all) => all.map((r) => (r.id === w.id ? { ...r, state: "waiting" } : r))), 900)}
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
                  <p className="mt-0.5 text-xs leading-relaxed text-ink-3">Each gets one reminder with their own checkout link, so they pick up where they stopped.</p>
                </div>
              </div>
              <AsyncButton
                run={async () => {
                  await wait(900);
                  toast.success(`${unfinished} reminders ready`, { description: "Sample: nothing was sent." });
                }}
                labels={{ idle: "Remind them", pending: "Preparing", success: "Ready" }}
                icon={<Mail />}
                className="self-start"
              />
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
            { key: "amount", header: "Amount", value: (r) => (r.cur === "$" ? r.amount * 84 : r.amount), cell: (r) => <Amount r={r} />, align: "right", sortable: true, width: "130px", card: "trailing" },
            { key: "state", header: "Status", value: (r) => STATE[r.state].label, cell: (r) => <StatePill s={r.state} />, width: "130px", card: "hidden" },
            { key: "step", header: "On the day", value: (r) => r.step, cell: (r) => <Attendance r={r} onStep={(s) => setStep(r.id, s)} />, sortable: true, width: "170px" },
          ]}
          actions={[
            {
              id: "checkin",
              label: "Check in",
              progress: ["Checking in", "Checked in"],
              run: (sel) => {
                const ids = new Set(sel.filter((r) => r.state === "paid" || r.state === "waived").map((r) => r.id));
                setRows((all) => all.map((r) => (ids.has(r.id) && r.step === 0 ? { ...r, step: 1 } : r)));
              },
            },
            { id: "remind", label: "Remind to pay", progress: ["Preparing", "Ready"], run: async () => void (await wait(700), toast.success("Reminders ready", { description: "Sample: nothing was sent." })) },
          ]}
        />
        <p className="text-[11px] text-ink-3">Sample delegates and money. A wire is approved only once its UTR matches the bank statement. Attendance feeds who gets which certificate.</p>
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
      <span className="num text-[13px] font-semibold text-ink">{r.amount ? `${r.cur}${r.amount.toLocaleString("en-IN")}` : "–"}</span>
      <span className="truncate text-[10px] text-ink-3">{r.via}</span>
    </span>
  );
}

function StatePill({ s }: { s: State }) {
  return <span className={cn("inline-flex h-5 items-center rounded-md px-1.5 text-[11px] font-medium", STATE[s].tone)}>{STATE[s].label}</span>;
}

/** One control for the day: tap to move a delegate along; three dots fill as they go. Unpaid people can't be checked in. */
function Attendance({ r, onStep }: { r: Reg; onStep: (s: Step) => void }) {
  const can = r.state === "paid" || r.state === "waived";
  const next = ((r.step + 1) % 4) as Step;
  return (
    <button
      type="button"
      disabled={!can}
      onClick={(e) => {
        e.stopPropagation();
        onStep(next);
      }}
      title={can ? `Mark: ${STEPS[next]}` : "Pay first"}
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
