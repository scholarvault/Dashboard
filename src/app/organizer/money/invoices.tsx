/**
 * Invoices: a numbered bill for an institution that needs one before it pays.
 *
 * Two document types, the way an Indian university asks for them:
 *   proforma    a quotation before payment, so the institution can sanction funds
 *   tax_invoice the official bill after payment, quoting the bank UTR
 *
 * The row lives in `conference_invoices`; the document is drawn on an A4 sheet,
 * printed from the browser, or downloaded as a real PDF.
 */
import { Hint } from "@/components/hint";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Ban, Check, ChevronRight, CircleAlert, Download, Loader2, Plus, Printer, RefreshCw, Send, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/hairline/input";
import { Textarea } from "@/components/hairline/textarea";
import { CurrencyInput } from "@/components/hairline/currency-input";
import { Select } from "@/components/hairline/select";
import { LiveQR } from "@/components/hairline/live-qr";
import { StatusButton, type ActionStatus } from "@/components/hairline/status-button";
import { Sheet, SheetClose, SheetPopup } from "@/components/ui/sheet";
import { toast } from "@/components/hairline/toast-stack";
import { HoldToConfirm } from "@/components/hairline/hold-to-confirm";
import { NumberRoll } from "@/components/hairline/number-roll";
import { StepperInput } from "@/components/hairline/stepper-input";
import { Stamp } from "@/components/hairline/stamp";
import { SwipeRow } from "@/components/fx/swipe-row";
import { Seg } from "@/widgets/kit";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { useCurrentConference } from "@/app/organizer/conferences";

export type InvoiceLine = { label: string; qty: number; rate: number };

export type InvoiceDocumentType = "proforma" | "tax_invoice";

export type InvoiceSupplier = {
  name: string;
  address: string | null;
  gstin: string | null;
  state: string | null;
  stateCode: string | null;
  pan: string | null;
  cin: string | null;
  email: string | null;
  phone: string | null;
};

export type InvoiceBank = {
  bankName: string | null;
  accountName: string | null;
  accountNumber: string | null;
  ifsc: string | null;
  upi: string | null;
};

export type InvoiceTaxMode = "cgst_sgst" | "igst" | "none";

export type Invoice = {
  id: string;
  number: string;
  conferenceSlug: string | null;
  documentType: InvoiceDocumentType;
  payerName: string;
  payerEmail: string | null;
  payerAddress: string | null;
  payerGstin: string | null;
  contactPerson: string | null;
  payerPhone: string | null;
  currency: string;
  lineItems: InvoiceLine[];
  subtotal: number;
  taxRate: number;
  taxAmount: number;
  total: number;
  notes: string | null;
  dueAt: string | null;
  validUntil: string | null;
  status: string;
  issuedAt: string;
  createdAt: string;
  placeOfSupply: string | null;
  placeOfSupplyCode: string | null;
  sacCode: string | null;
  reverseCharge: boolean;
  taxMode: InvoiceTaxMode;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  supplierSnapshot: InvoiceSupplier | null;
  bankSnapshot: InvoiceBank | null;
  terms: string | null;
  refundPolicy: string | null;
  jurisdiction: string | null;
  isExport: boolean;
  lutNumber: string | null;
  signatureSnapshot: string | null;
  signatoryName: string | null;
};

type InvoiceSettings = {
  supplier: InvoiceSupplier;
  bank: InvoiceBank;
  defaultSac: string;
  defaultTaxRate: number;
  terms: string | null;
  refundPolicy: string | null;
  jurisdiction: string | null;
  invoicePrefix: string;
  proformaPrefix: string;
  isExport: boolean;
  lutNumber: string | null;
  signatureDataUrl: string | null;
  signatoryName: string | null;
};

/* ── money and words ──────────────────────────────────────── */

const CURRENCIES = [
  { value: "INR", label: "INR (₹) Indian Rupee" },
  { value: "USD", label: "USD ($) US Dollar" },
  { value: "EUR", label: "EUR (€) Euro" },
  { value: "GBP", label: "GBP (£) Pound Sterling" },
  { value: "AED", label: "AED (د.إ) UAE Dirham" },
  { value: "SGD", label: "SGD (S$) Singapore Dollar" },
];

const SYMBOL: Record<string, string> = { INR: "₹", USD: "$", EUR: "€", GBP: "£", AED: "AED ", SGD: "S$" };
const money = (n: number, currency = "INR") => `${SYMBOL[currency] ?? `${currency} `}${Math.round(n).toLocaleString("en-IN")}`;
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—");

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function two(n: number): string {
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ""}`;
}

function three(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  return [h ? `${ONES[h]} Hundred` : "", r ? two(r) : ""].filter(Boolean).join(" ");
}

/** Indian grouping: crore, lakh, thousand. */
function indianWords(n: number): string {
  if (n === 0) return "Zero";
  const crore = Math.floor(n / 10000000);
  const lakh = Math.floor((n % 10000000) / 100000);
  const thousand = Math.floor((n % 100000) / 1000);
  const rest = n % 1000;
  return [
    crore ? `${indianWords(crore)} Crore` : "",
    lakh ? `${two(lakh)} Lakh` : "",
    thousand ? `${two(thousand)} Thousand` : "",
    rest ? three(rest) : "",
  ].filter(Boolean).join(" ");
}

/** International grouping: billion, million, thousand. */
function internationalWords(n: number): string {
  if (n === 0) return "Zero";
  const billion = Math.floor(n / 1e9);
  const million = Math.floor((n % 1e9) / 1e6);
  const thousand = Math.floor((n % 1e6) / 1000);
  const rest = n % 1000;
  return [
    billion ? `${three(billion)} Billion` : "",
    million ? `${three(million)} Million` : "",
    thousand ? `${three(thousand)} Thousand` : "",
    rest ? three(rest) : "",
  ].filter(Boolean).join(" ");
}

const UNIT: Record<string, [string, string]> = {
  INR: ["Rupees", "Paise"],
  USD: ["Dollars", "Cents"],
  EUR: ["Euros", "Cents"],
  GBP: ["Pounds", "Pence"],
  AED: ["Dirhams", "Fils"],
  SGD: ["Singapore Dollars", "Cents"],
};

function amountInWords(n: number, currency = "INR"): string {
  const [unit, sub] = UNIT[currency] ?? ["", ""];
  const whole = Math.floor(Math.abs(n));
  const cents = Math.round((Math.abs(n) - whole) * 100);
  const words = currency === "INR" ? indianWords(whole) : internationalWords(whole);
  return `${unit} ${words}${cents ? ` and ${two(cents)} ${sub}` : ""} Only`.trim();
}

/* ── shared bits ──────────────────────────────────────────── */

const STATUS_TONE: Record<string, string> = {
  draft: "bg-sunken text-ink-2",
  sent: "bg-info-wash text-info",
  paid: "bg-ok-wash text-ok",
  overdue: "bg-bad-wash text-bad",
  cancelled: "bg-sunken text-ink-3",
};

const DOC_LABEL: Record<InvoiceDocumentType, string> = {
  proforma: "Proforma quotation",
  tax_invoice: "Tax invoice",
};

async function readJson(res: Response) {
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(String(body.error ?? `The server answered ${res.status}.`));
  return body;
}

export function Invoices() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [startType, setStartType] = useState<InvoiceDocumentType>("tax_invoice");
  const [selected, setSelected] = useState<Invoice | null>(null);
  const [filter, setFilter] = useState<"all" | InvoiceDocumentType>("all");

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch("/api/organizer/invoices?limit=100");
      const body = await readJson(res);
      setInvoices((body.invoices as Invoice[]) ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read invoices.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const shown = useMemo(() => (filter === "all" ? invoices : invoices.filter((i) => i.documentType === filter)), [invoices, filter]);

  const start = (type: InvoiceDocumentType) => {
    haptic("tap");
    setStartType(type);
    setCreating(true);
  };

  /** A status change from a swipe. Money (paid) is never set this way: that opens the sheet's hold. */
  const mark = async (inv: Invoice, status: string) => {
    try {
      const out = await readJson(
        await fetch(`/api/organizer/invoices/${encodeURIComponent(inv.id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) }),
      );
      toast.success(`Marked ${status}`, { description: inv.number });
      setInvoices((list) => list.map((x) => (x.id === inv.id ? (out.invoice as Invoice) : x)));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "That did not work.");
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <InvoiceFlow invoices={invoices} loading={loading} />

      <div className="flex flex-wrap items-center gap-2">
        <Seg
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: `All ${invoices.length}` },
            { value: "proforma", label: `Proforma ${invoices.filter((i) => i.documentType === "proforma").length}` },
            { value: "tax_invoice", label: `Tax invoices ${invoices.filter((i) => i.documentType === "tax_invoice").length}` },
          ]}
        />
        <div className="ml-auto flex items-center gap-1">
          <Hint label="Read the invoices again">
            <Button size="sm" variant="ghost" onClick={() => void load()} aria-label="Refresh">
              <RefreshCw />
            </Button>
          </Hint>
          <Button size="sm" onClick={() => start("tax_invoice")}>
            <Plus /> New invoice
          </Button>
        </div>
      </div>

      {error ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-bad/30 bg-bad-wash/50 p-3 text-[13px] text-bad">
          <CircleAlert className="mt-0.5 size-4 shrink-0" />
          <div>
            <p className="font-medium">Could not read invoices</p>
            <p className="text-xs text-bad/80">{error}</p>
          </div>
        </div>
      ) : loading ? (
        <div className="grid gap-2" aria-label="Reading invoices" aria-busy>
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-[72px] animate-pulse rounded-2xl border border-line bg-surface" style={{ animationDelay: `${i * 120}ms` }} />
          ))}
        </div>
      ) : invoices.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line-strong bg-surface/60 p-5 sm:p-6">
          <p className="text-[14px] font-semibold text-ink">Raise your first document</p>
          <p className="mt-0.5 text-[12px] text-ink-3">Universities usually ask for the proforma first, to sanction funds, and the tax invoice once they have paid.</p>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {([
              { type: "proforma", code: "PI", title: "Proforma quotation", note: "Before payment. Carries your bank details and a UPI QR." },
              { type: "tax_invoice", code: "INV", title: "Tax invoice", note: "After payment. GST split, SAC code, quotes the UTR." },
            ] as const).map((d) => (
              <button
                key={d.type}
                type="button"
                onClick={() => start(d.type)}
                className="group flex items-center gap-3 rounded-xl border border-line bg-surface p-3 text-left shadow-card transition-[transform,border-color] hover:-translate-y-px hover:border-line-strong active:scale-[0.99]"
              >
                <DocThumb code={d.code} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-medium text-ink">{d.title}</span>
                  <span className="block text-[11px] leading-relaxed text-ink-3">{d.note}</span>
                </span>
                <Plus className="size-4 shrink-0 text-ink-3 transition-transform group-hover:rotate-90" />
              </button>
            ))}
          </div>
        </div>
      ) : shown.length === 0 ? (
        <p className="rounded-2xl border border-line bg-surface p-6 text-center text-[12px] text-ink-3">No {filter === "proforma" ? "proforma quotations" : "tax invoices"} yet.</p>
      ) : (
        <ul className="grid gap-2">
          {shown.map((inv, i) => {
            const open = inv.status === "sent" || inv.status === "overdue" || inv.status === "draft";
            return (
              <li key={inv.id} className="sv-ticket-in" style={{ animationDelay: `${Math.min(i, 8) * 35}ms` }}>
                <SwipeRow
                  className="rounded-2xl"
                  start={inv.status === "draft" ? { label: "Mark sent", icon: <Send />, tone: "bg-info text-white", onRun: () => void mark(inv, "sent") } : undefined}
                  end={open ? { label: "Mark paid", icon: <Check />, tone: "bg-ok text-white", onRun: () => setSelected(inv) } : undefined}
                >
                  <InvoiceRow invoice={inv} onOpen={() => (haptic("tap"), setSelected(inv))} />
                </SwipeRow>
              </li>
            );
          })}
        </ul>
      )}

      <p className="text-[11px] leading-relaxed text-ink-3">
        Numbered per financial year and never reused; proforma and tax invoice keep separate series.
        <span className="pointer-fine:hidden"> Swipe a draft right to mark it sent, an open one left to mark it paid.</span>
      </p>

      <CreateInvoice open={creating} startType={startType} onOpenChange={setCreating} onCreated={(inv) => { setCreating(false); setSelected(inv); void load(); }} />
      <InvoiceSheet invoice={selected} onOpenChange={(o) => !o && setSelected(null)} onChanged={(inv) => { setSelected(inv); void load(); }} />
    </div>
  );
}

/* ── list pieces ──────────────────────────────────────────── */

/** A tiny A4 page with a folded corner: the document's kind at a glance. */
function DocThumb({ code, tone = "ink", className }: { code: string; tone?: "ink" | "ok" | "muted"; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "relative flex h-11 w-[34px] shrink-0 flex-col gap-[3px] overflow-hidden rounded-[3px] border border-line bg-white px-1.5 pt-2 shadow-[0_1px_2px_rgb(0_0_0/0.06)] dark:bg-[#f6f3ec]",
        className,
      )}
    >
      <span className="absolute top-0 right-0 size-2 rounded-bl-[2px] border-b border-l border-line bg-sunken" />
      <span className={cn("text-[7px] font-bold leading-none tracking-wide", tone === "ok" ? "text-ok" : tone === "muted" ? "text-[#8a8880]" : "text-[#1f2430]")}>{code}</span>
      <span className="h-[2px] w-full rounded-full bg-[#1f2430]/15" />
      <span className="h-[2px] w-4/5 rounded-full bg-[#1f2430]/10" />
      <span className="h-[2px] w-3/5 rounded-full bg-[#1f2430]/10" />
    </span>
  );
}

/** "Due in 5 days", "Overdue 2 days", "Valid 9 more days": the date that matters for this document now. */
function dueChip(inv: Invoice): { text: string; tone: string } | null {
  if (inv.status === "paid" || inv.status === "cancelled") return null;
  const iso = inv.documentType === "proforma" ? inv.validUntil : inv.dueAt;
  if (!iso) return inv.documentType === "proforma" ? null : { text: "Due on receipt", tone: "text-ink-3" };
  const daysLeft = Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
  if (inv.documentType === "proforma") return daysLeft < 0 ? { text: "Quotation lapsed", tone: "text-ink-3" } : { text: `Valid ${daysLeft} more day${daysLeft === 1 ? "" : "s"}`, tone: daysLeft <= 3 ? "text-warn" : "text-ink-3" };
  if (daysLeft < 0) return { text: `Overdue ${-daysLeft} day${daysLeft === -1 ? "" : "s"}`, tone: "text-bad" };
  if (daysLeft === 0) return { text: "Due today", tone: "text-warn" };
  return { text: `Due in ${daysLeft} day${daysLeft === 1 ? "" : "s"}`, tone: daysLeft <= 3 ? "text-warn" : "text-ink-3" };
}

const STATUS_DOT: Record<string, string> = { draft: "bg-ink-3", sent: "bg-info", paid: "bg-ok", overdue: "bg-bad", cancelled: "bg-line-strong" };

function InvoiceRow({ invoice: inv, onOpen }: { invoice: Invoice; onOpen: () => void }) {
  const due = dueChip(inv);
  const dim = inv.status === "cancelled";
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "group flex w-full items-center gap-3 rounded-2xl border border-line bg-surface px-3 py-2.5 text-left shadow-card transition-[transform,border-color,box-shadow]",
        "hover:-translate-y-px hover:border-line-strong hover:shadow-md active:scale-[0.995] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
        dim && "opacity-60",
      )}
    >
      <DocThumb code={inv.documentType === "proforma" ? "PI" : "INV"} tone={inv.status === "paid" ? "ok" : dim ? "muted" : "ink"} className="transition-transform group-hover:-rotate-3" />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate text-[13.5px] font-medium text-ink">{inv.payerName}</span>
          <span className="inline-flex shrink-0 items-center gap-1 text-[10.5px] capitalize text-ink-3">
            <span className={cn("size-1.5 rounded-full", STATUS_DOT[inv.status] ?? "bg-ink-3")} />
            {inv.status}
          </span>
        </span>
        <span className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 text-[11px] text-ink-3">
          <span className="font-mono text-ink-2">{inv.number}</span>
          <span className="hidden sm:inline">· {DOC_LABEL[inv.documentType]}</span>
          <span>· {day(inv.issuedAt)}</span>
        </span>
      </span>
      <span className="shrink-0 text-right">
        <span className="num block text-[14px] font-semibold text-ink">{money(inv.total, inv.currency)}</span>
        {due && <span className={cn("block text-[10.5px]", due.tone)}>{due.text}</span>}
      </span>
    </button>
  );
}

/** Where the money in invoices stands: drafted, sent and waiting, paid. One flow, left to right. */
function InvoiceFlow({ invoices, loading }: { invoices: Invoice[]; loading: boolean }) {
  const sum = (list: Invoice[]) => list.reduce((n, i) => n + i.total, 0);
  const draft = invoices.filter((i) => i.status === "draft");
  const waiting = invoices.filter((i) => i.status === "sent" || i.status === "overdue");
  const paid = invoices.filter((i) => i.status === "paid");
  const overdue = invoices.filter((i) => dueChip(i)?.tone === "text-bad").length;
  const stages = [
    { key: "draft", label: "Drafted", n: draft.length, amount: sum(draft), dot: "bg-ink-3" },
    { key: "sent", label: "Sent, awaiting", n: waiting.length, amount: sum(waiting), dot: "bg-info" },
    { key: "paid", label: "Paid", n: paid.length, amount: sum(paid), dot: "bg-ok" },
  ];
  return (
    <section className="rounded-2xl border border-line bg-surface p-4 shadow-card">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-wide text-ink-3">Outstanding</p>
          <p className="mt-1 text-[28px] font-semibold leading-none tracking-tight text-ink">
            {loading ? <span className="num text-ink-3">₹—</span> : <NumberRoll value={Math.round(sum(waiting))} prefix="₹" locales="en-IN" className="num" />}
          </p>
          <p className="mt-1.5 text-[11px] text-ink-3">
            {overdue > 0 ? <span className="text-bad">{overdue} overdue · </span> : null}
            sent and not yet paid
          </p>
        </div>
        <p className="text-[11px] text-ink-3">
          <span className="num font-medium text-ink-2">{invoices.length}</span> documents
        </p>
      </div>
      <ol className="mt-4 grid grid-cols-3 gap-1.5">
        {stages.map((s, i) => (
          <li key={s.key} className="relative min-w-0 rounded-xl bg-sunken/60 px-2.5 py-2">
            <p className="flex items-center gap-1.5 truncate text-[10.5px] text-ink-3">
              <span className={cn("size-1.5 shrink-0 rounded-full", s.dot)} />
              {s.label}
            </p>
            <p className="num mt-0.5 truncate text-[14px] font-semibold text-ink">{money(s.amount)}</p>
            <p className="text-[10px] text-ink-3">{s.n} {s.n === 1 ? "document" : "documents"}</p>
            {i < stages.length - 1 && (
              <span aria-hidden className="absolute top-1/2 -right-[9px] z-10 grid size-4 -translate-y-1/2 place-items-center rounded-full border border-line bg-surface text-ink-3">
                <ChevronRight className="size-2.5" />
              </span>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

/* ── create ───────────────────────────────────────────────── */

function CreateInvoice({ open, startType = "tax_invoice", onOpenChange, onCreated }: { open: boolean; startType?: InvoiceDocumentType; onOpenChange: (o: boolean) => void; onCreated: (i: Invoice) => void }) {
  const conf = useCurrentConference();
  const [settings, setSettings] = useState<InvoiceSettings | null>(null);
  const [docType, setDocType] = useState<InvoiceDocumentType>("tax_invoice");
  const [payer, setPayer] = useState("");
  const [contact, setContact] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [gstin, setGstin] = useState("");
  const [slug, setSlug] = useState("");
  const [currency, setCurrency] = useState("INR");
  const [lines, setLines] = useState<InvoiceLine[]>([{ label: "Registration fee", qty: 1, rate: 0 }]);
  const [tax, setTax] = useState(0);
  const [days, setDays] = useState(14);
  const [validDays, setValidDays] = useState(15);
  const [notes, setNotes] = useState("");
  const [placeOfSupply, setPlaceOfSupply] = useState("");
  const [placeCode, setPlaceCode] = useState("");
  const [sac, setSac] = useState("998596");
  const [reverseCharge, setReverseCharge] = useState(false);
  const [isExport, setIsExport] = useState(false);
  const [status, setStatus] = useState<ActionStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  /** Phones show the form or the live sheet, one at a time. */
  const [pane, setPane] = useState<"form" | "preview">("form");

  useEffect(() => {
    if (open) {
      setDocType(startType);
      setPane("form");
    }
  }, [open, startType]);

  useEffect(() => {
    if (!open) return;
    if (!slug) setSlug((conf?.short ?? "SV").toUpperCase().replace(/[^A-Z0-9]+/g, "-"));
    let cancelled = false;
    void (async () => {
      try {
        const body = await readJson(await fetch("/api/organizer/invoice-settings?conferenceSlug=*"));
        if (cancelled) return;
        const s = body.settings as InvoiceSettings;
        setSettings(s);
        setTax(s.defaultTaxRate ?? 18);
        setSac(s.defaultSac ?? "998596");
        setPlaceOfSupply(s.supplier.state ?? "");
        setPlaceCode(s.supplier.stateCode ?? "");
        setIsExport(Boolean(s.isExport));
      } catch {
        /* defaults are fine */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, conf, slug]);

  const subtotal = lines.reduce((n, l) => n + Number(l.qty || 1) * Number(l.rate || 0), 0);
  const taxAmount = isExport ? 0 : Math.round(subtotal * tax) / 100;
  const total = subtotal + taxAmount;

  const reset = () => {
    setDocType("tax_invoice");
    setPayer("");
    setContact("");
    setPhone("");
    setEmail("");
    setAddress("");
    setGstin("");
    setCurrency("INR");
    setLines([{ label: "Registration fee", qty: 1, rate: 0 }]);
    setTax(settings?.defaultTaxRate ?? 0);
    setDays(14);
    setValidDays(15);
    setNotes("");
    setPlaceOfSupply(settings?.supplier.state ?? "");
    setPlaceCode(settings?.supplier.stateCode ?? "");
    setSac(settings?.defaultSac ?? "998596");
    setReverseCharge(false);
    setIsExport(Boolean(settings?.isExport));
    setStatus("idle");
    setError(null);
  };

  const create = async () => {
    setError(null);
    if (!payer.trim()) return setError("Who is the invoice for?");
    if (!lines.some((l) => l.label.trim() && Number(l.rate) > 0)) return setError("Add a line with a label and a rate.");
    setStatus("pending");
    try {
      const res = await fetch("/api/organizer/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conferenceSlug: slug,
          documentType: docType,
          payerName: payer,
          contactPerson: contact,
          payerPhone: phone,
          payerEmail: email,
          payerAddress: address,
          payerGstin: gstin,
          currency,
          lineItems: lines,
          taxRate: tax,
          dueInDays: days,
          validInDays: validDays,
          notes,
          placeOfSupply,
          placeOfSupplyCode: placeCode,
          sacCode: sac,
          reverseCharge,
          isExport,
          status: "draft",
        }),
      });
      const out = await readJson(res);
      setStatus("success");
      toast.success("Invoice created", { description: (out.invoice as Invoice).number });
      onCreated(out.invoice as Invoice);
      setTimeout(reset, 400);
    } catch (e) {
      setStatus("error");
      setError(e instanceof Error ? e.message : "Could not create the invoice.");
    }
  };

  /* The live sheet: the same A4 page the saved invoice prints, built from what is typed. The number and the
     tax split follow the server's rules; the real number is assigned on create. */
  const supplierCode = String(settings?.supplier.stateCode ?? "").trim();
  const taxMode: InvoiceTaxMode = taxAmount <= 0 ? "none" : supplierCode && placeCode.trim() && supplierCode === placeCode.trim() ? "cgst_sgst" : "igst";
  const prefix = ((docType === "proforma" ? settings?.proformaPrefix : settings?.invoicePrefix) || (docType === "proforma" ? "PI" : "INV")).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
  const series = slug.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4) || "SV";
  const plusDays = (n: number) => (n > 0 ? new Date(Date.now() + n * 86_400_000).toISOString() : null);
  const draft: Invoice = {
    id: "draft",
    number: `${prefix}-${series}-··-···`,
    conferenceSlug: slug,
    documentType: docType,
    payerName: payer || "Billed to",
    payerEmail: email || null,
    payerAddress: address || null,
    payerGstin: gstin || null,
    contactPerson: contact || null,
    payerPhone: phone || null,
    currency,
    lineItems: lines.filter((l) => l.label.trim() || l.rate).map((l) => ({ ...l, qty: Number(l.qty) || 1, rate: Number(l.rate) || 0 })),
    subtotal,
    taxRate: isExport ? 0 : tax,
    taxAmount,
    total,
    notes: notes || null,
    dueAt: docType === "tax_invoice" ? plusDays(days) : null,
    validUntil: docType === "proforma" ? plusDays(validDays) : null,
    status: "draft",
    issuedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    placeOfSupply: placeOfSupply || null,
    placeOfSupplyCode: placeCode || null,
    sacCode: sac || null,
    reverseCharge,
    taxMode,
    cgstAmount: taxMode === "cgst_sgst" ? Math.round(taxAmount * 50) / 100 : 0,
    sgstAmount: taxMode === "cgst_sgst" ? Math.round(taxAmount * 50) / 100 : 0,
    igstAmount: taxMode === "igst" ? taxAmount : 0,
    supplierSnapshot: settings?.supplier ?? null,
    bankSnapshot: settings?.bank ?? null,
    terms: settings?.terms ?? null,
    refundPolicy: settings?.refundPolicy ?? null,
    jurisdiction: settings?.jurisdiction ?? null,
    isExport,
    lutNumber: settings?.lutNumber ?? null,
    signatureSnapshot: settings?.signatureDataUrl ?? null,
    signatoryName: settings?.signatoryName ?? null,
  };
  const splitNote =
    isExport ? "Zero-rated export: no GST on this document." : taxAmount <= 0 ? "No tax on this document." : taxMode === "cgst_sgst" ? `Same state as you: CGST ${tax / 2}% + SGST ${tax / 2}%.` : supplierCode ? `Another state: IGST ${tax}%.` : `IGST ${tax}%. Add your state code in Settings to split same-state bills.`;
  const done = { doc: true, payer: payer.trim().length > 0, items: lines.some((l) => l.label.trim() && Number(l.rate) > 0), tax: true };
  const setLine = (i: number, patch: Partial<InvoiceLine>) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  return (
    <Sheet open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) setTimeout(reset, 300); }}>
      <SheetPopup showCloseButton={false} className="max-w-[1160px] bg-surface">
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold tracking-tight text-ink">{docType === "proforma" ? "New proforma quotation" : "New tax invoice"}</h2>
            <p className="mt-0.5 text-xs text-ink-3"><span className="max-lg:hidden">The page on the right is the document, as it will print. It follows every field.</span><span className="lg:hidden">Fill in the details; Preview shows the document as it will print.</span></p>
          </div>
          <SheetClose render={<button type="button" aria-label="Close" className="tap relative grid size-8 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-sunken" />}>
            <X className="size-4" />
          </SheetClose>
        </div>

        <div className="border-b border-line px-5 py-2 lg:hidden">
          <Seg
            value={pane}
            onChange={(v) => (haptic("select"), setPane(v))}
            options={[
              { value: "form", label: "Details" },
              { value: "preview", label: "Preview" },
            ]}
          />
        </div>

        <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1fr)_460px]">
          {/* Form */}
          <div className={cn("min-h-0 overflow-y-auto", pane === "preview" && "max-lg:hidden")}>
            <div className="flex flex-col gap-6 px-5 py-5">
              <FormStep n={1} title="Document" done={done.doc}>
                <div className="grid gap-2 sm:grid-cols-2">
                  {([
                    { value: "proforma", code: "PI", title: "Proforma quotation", note: "Before payment, so the institution can sanction funds." },
                    { value: "tax_invoice", code: "INV", title: "Tax invoice", note: "The official bill, after payment, quoting the UTR." },
                  ] as const).map((d) => (
                    <button
                      key={d.value}
                      type="button"
                      aria-pressed={docType === d.value}
                      onClick={() => (haptic("select"), setDocType(d.value))}
                      className={cn(
                        "tap relative flex items-center gap-3 rounded-xl border p-3 text-left transition-[border-color,background-color,box-shadow]",
                        docType === d.value ? "border-ink bg-paper shadow-card ring-1 ring-ink" : "border-line hover:bg-sunken/50",
                      )}
                    >
                      <DocThumb code={d.code} />
                      <span className="min-w-0">
                        <span className="block text-[13px] font-medium text-ink">{d.title}</span>
                        <span className="mt-0.5 block text-[11px] leading-relaxed text-ink-3">{d.note}</span>
                      </span>
                    </button>
                  ))}
                </div>
                <div className="grid gap-3 sm:grid-cols-[1fr_140px]">
                  <Select label="Currency" value={currency} onValueChange={setCurrency} options={CURRENCIES} />
                  <Input label="Series code" placeholder="ICDS" value={slug} onValueChange={setSlug} hint="Up to 4 letters" />
                </div>
              </FormStep>

              <FormStep n={2} title="Billed to" done={done.payer}>
                <Input label="Institution or person" placeholder="Anna University" value={payer} onValueChange={setPayer} autoFocus />
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input label="Attention" placeholder="Prof. Rajesh Sharma" value={contact} onValueChange={setContact} hint="Optional" />
                  <Input label="Phone" placeholder="+91 98765 43210" value={phone} onValueChange={setPhone} hint="Optional" />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input label="Email" placeholder="accounts@university.ac.in" value={email} onValueChange={setEmail} />
                  <Input label="GSTIN" placeholder="33AAAAA0000A1Z5" value={gstin} onValueChange={setGstin} hint={gstin && gstin.length !== 15 ? `${gstin.length} of 15 characters` : "Optional, 15 characters"} />
                </div>
                <Textarea label="Address" placeholder="Department of Computer Science, Guindy, Chennai 600025" minRows={2} value={address} onValueChange={setAddress} />
              </FormStep>

              <FormStep n={3} title="What it is for" done={done.items}>
                <div className="flex flex-wrap gap-1.5">
                  {["Registration fee", "Publication fee", "Accommodation", "Workshop", "Membership"].map((label) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => {
                        haptic("tap");
                        setLines((ls) => (ls.length === 1 && !ls[0].rate && (!ls[0].label || ls[0].label === "Registration fee") ? [{ label, qty: 1, rate: 0 }] : [...ls, { label, qty: 1, rate: 0 }]));
                      }}
                      className="tap relative h-7 rounded-full border border-line px-2.5 text-[11px] text-ink-2 transition-colors hover:bg-sunken pointer-coarse:h-9"
                    >
                      <Plus className="mr-1 inline size-3" />
                      {label}
                    </button>
                  ))}
                </div>
                <ul className="flex flex-col gap-2">
                  {lines.map((l, i) => (
                    <li key={i} className="sv-ticket-in rounded-xl border border-line bg-paper p-2.5">
                      <div className="flex items-center gap-2">
                        <Input value={l.label} onValueChange={(v) => setLine(i, { label: v })} placeholder="What is charged" size="sm" className="min-w-0 flex-1" />
                        <Hint label="Remove this line">
                          <Button size="icon-xs" variant="ghost" aria-label="Remove line" disabled={lines.length === 1} onClick={() => (haptic("tap"), setLines((ls) => ls.filter((_, j) => j !== i)))}>
                            <Trash2 />
                          </Button>
                        </Hint>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <StepperInput label={`Quantity for ${l.label || "this line"}`} value={Number(l.qty) || 1} onValueChange={(qty) => setLine(i, { qty })} min={1} max={999} size="sm" />
                        <span className="text-[11px] text-ink-3">×</span>
                        <CurrencyInput value={l.rate} onValueChange={(v) => setLine(i, { rate: v ?? 0 })} currency={currency} locale="en-IN" size="sm" placeholder="0" className="w-32" />
                        <span className="num ml-auto text-[13px] font-semibold text-ink">{money((Number(l.qty) || 1) * (Number(l.rate) || 0), currency)}</span>
                      </div>
                    </li>
                  ))}
                </ul>
                <Button size="sm" variant="outline" className="self-start" onClick={() => (haptic("tap"), setLines((l) => [...l, { label: "", qty: 1, rate: 0 }]))}>
                  <Plus /> Add a line
                </Button>
              </FormStep>

              <FormStep n={4} title="Tax and terms" done={done.tax}>
                <div className="flex flex-col gap-1.5">
                  <span className="text-[13px] font-medium text-ink">GST rate</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[0, 5, 12, 18].map((r) => (
                      <button
                        key={r}
                        type="button"
                        aria-pressed={tax === r}
                        disabled={isExport}
                        onClick={() => (haptic("select"), setTax(r))}
                        className={cn(
                          "tap relative h-8 min-w-12 rounded-full border px-3 text-[12px] font-medium transition-colors disabled:opacity-40 pointer-coarse:h-10",
                          tax === r ? "border-ink bg-ink text-paper" : "border-line text-ink-2 hover:bg-sunken",
                        )}
                      >
                        {r}%
                      </button>
                    ))}
                    <Input value={String(tax)} onValueChange={(v) => setTax(Math.max(0, Math.min(50, Number(v) || 0)))} size="sm" className="w-20" aria-label="Other GST rate" />
                  </div>
                  <p className="text-[11px] text-ink-3">{splitNote}</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <Input label="Place of supply" placeholder="Tamil Nadu" value={placeOfSupply} onValueChange={setPlaceOfSupply} />
                  <Input label="State code" placeholder="33" value={placeCode} onValueChange={setPlaceCode} />
                  <Input label="SAC code" value={sac} onValueChange={setSac} hint="998596 for events" />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {docType === "proforma" ? (
                    <StepperInput label="Valid for (days)" value={validDays} onValueChange={setValidDays} min={0} max={180} step={1} largeStep={15} unit=" days" variant="field" />
                  ) : (
                    <StepperInput label="Due in (days)" value={days} onValueChange={setDays} min={0} max={180} step={1} largeStep={15} unit=" days" variant="field" />
                  )}
                  <div className="flex flex-col justify-end gap-2 pb-1">
                    <label className="tap relative flex items-center gap-2 text-[12px] text-ink">
                      <input type="checkbox" checked={reverseCharge} onChange={(e) => setReverseCharge(e.target.checked)} className="size-4 accent-[var(--color-brand)]" />
                      Tax payable on reverse charge
                    </label>
                    <label className="tap relative flex items-center gap-2 text-[12px] text-ink">
                      <input type="checkbox" checked={isExport} onChange={(e) => setIsExport(e.target.checked)} className="size-4 accent-[var(--color-brand)]" />
                      Zero-rated export (LUT)
                    </label>
                  </div>
                </div>
                <Textarea label="Note on the document" placeholder="Pay by NEFT to the account below, quoting the invoice number." minRows={2} value={notes} onValueChange={setNotes} />
              </FormStep>

              {error && (
                <p className="flex items-start gap-1.5 rounded-lg bg-bad-wash px-2.5 py-2 text-xs text-bad">
                  <CircleAlert className="mt-0.5 size-3.5 shrink-0" /> {error}
                </p>
              )}
            </div>
          </div>

          {/* Live sheet */}
          <div className={cn("min-h-0 overflow-y-auto border-line bg-sunken/50 lg:border-l", pane === "form" && "max-lg:hidden")}>
            <div className="flex flex-col gap-3 p-5">
              <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-ink-3">
                <span className="relative flex size-1.5">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-ok opacity-60 motion-reduce:animate-none" />
                  <span className="relative inline-flex size-1.5 rounded-full bg-ok" />
                </span>
                Live document
              </p>
              <InvoiceSheetPreview invoice={draft} />
              {!settings?.supplier?.gstin && (
                <p className="rounded-lg border border-warn/30 bg-warn-wash/50 px-2.5 py-2 text-[11px] leading-relaxed text-warn">
                  Your legal name, GSTIN and bank details come from Money → Settings. Fill them in once and every document carries them.
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line bg-paper/80 px-5 py-3 backdrop-blur-sm">
          <div className="mr-auto min-w-0">
            <p className="text-[10.5px] text-ink-3">Total{taxAmount > 0 ? ` incl. ${isExport ? 0 : tax}% GST` : ""}</p>
            <p className="num text-[18px] font-semibold leading-tight text-ink">{money(total, currency)}</p>
          </div>
          <SheetClose render={<Button variant="ghost" size="sm" className="max-sm:hidden" />}>Cancel</SheetClose>
          <StatusButton status={status} onClick={() => void create()} labels={{ idle: docType === "proforma" ? "Create proforma" : "Create invoice", pending: "Numbering", success: "Created", error: "Try again" }} />
        </div>
      </SheetPopup>
    </Sheet>
  );
}

/** One numbered part of the builder. The number fills in once its required fields are there. */
function FormStep({ n, title, done, children }: { n: number; title: string; done: boolean; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="flex items-center gap-2 text-[13px] font-semibold text-ink">
        <span
          className={cn(
            "grid size-5 place-items-center rounded-full text-[10.5px] font-semibold transition-colors",
            done ? "bg-ink text-paper" : "border border-line-strong text-ink-3",
          )}
        >
          {done ? <Check className="size-3" /> : n}
        </span>
        {title}
      </h3>
      <div className="flex flex-col gap-3 pl-7">{children}</div>
    </section>
  );
}

/* ── one invoice ──────────────────────────────────────────── */

function InvoiceSheet({ invoice, onOpenChange, onChanged }: { invoice: Invoice | null; onOpenChange: (o: boolean) => void; onChanged: (i: Invoice) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  if (!invoice) return null;

  const setStatus = async (status: string) => {
    setBusy(status);
    try {
      const res = await fetch(`/api/organizer/invoices/${encodeURIComponent(invoice.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const out = await readJson(res);
      onChanged(out.invoice as Invoice);
      toast.success(`Marked ${status}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "That did not work.");
      // Rethrown so a held button shows its error state.
      throw e;
    } finally {
      setBusy(null);
    }
  };

  const download = async () => {
    if (!sheetRef.current) return;
    setPdfBusy(true);
    try {
      await downloadPdf(sheetRef.current, invoice);
    } finally {
      setPdfBusy(false);
    }
  };

  return (
    <Sheet open={Boolean(invoice)} onOpenChange={onOpenChange}>
      <SheetPopup showCloseButton={false} className="max-w-[640px] bg-surface">
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate text-[15px] font-semibold tracking-tight text-ink">{invoice.payerName}</h2>
                <span className={cn("shrink-0 rounded px-1.5 py-px text-[10px] font-medium", STATUS_TONE[invoice.status] ?? "bg-sunken text-ink-2")}>{invoice.status}</span>
                <span className="shrink-0 rounded bg-sunken px-1.5 py-px text-[10px] text-ink-3">{DOC_LABEL[invoice.documentType]}</span>
              </div>
              <p className="mt-0.5 font-mono text-[11px] text-ink-3">{invoice.number}</p>
            </div>
            <SheetClose render={<button type="button" aria-label="Close" className="grid size-8 shrink-0 place-items-center rounded-full text-ink-3 hover:bg-sunken" />}>
              <X className="size-4" />
            </SheetClose>
          </div>

          <div className="flex flex-col gap-4 px-5 py-4">
            <StatusTrack status={dueChip(invoice)?.tone === "text-bad" && invoice.status === "sent" ? "overdue" : invoice.status} />
            <Stamp
              on={invoice.status === "paid"}
              mark="Paid"
              detail={invoice.number}
              tone="success"
              shape="seal"
              position="top-right"
              size={0.5}
              seed={invoice.id}
            >
              <InvoiceSheetPreview invoice={invoice} sheetRef={sheetRef} />
            </Stamp>
            {invoice.status !== "paid" && invoice.status !== "cancelled" && (
              <div className="flex flex-col gap-2 rounded-xl border border-line bg-paper p-3 sm:flex-row sm:items-center">
                <p className="min-w-0 flex-1 text-[12px] leading-relaxed text-ink-2">
                  Money in? Hold to mark <span className="num font-semibold text-ink">{money(invoice.total, invoice.currency)}</span> paid.
                </p>
                <HoldToConfirm
                  duration={900}
                  icon={<Check />}
                  labels={{ idle: "Hold to mark paid", holding: "Keep holding", pending: "Saving", success: "Paid" }}
                  onConfirm={() => setStatus("paid")}
                />
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-line bg-paper/70 px-5 py-3">
          <Button size="sm" variant="outline" onClick={() => void download()} disabled={pdfBusy}>
            {pdfBusy ? <Loader2 className="animate-spin" /> : <Download />} Download PDF
          </Button>
          <Button size="sm" variant="ghost" onClick={() => printInvoice(invoice)}>
            <Printer /> Print
          </Button>
          {invoice.status === "draft" && (
            <Button size="sm" variant="ghost" onClick={() => void setStatus("sent").catch(() => {})} disabled={busy === "sent"}>
              <Send /> Mark sent
            </Button>
          )}
          {invoice.status === "draft" || invoice.status === "sent" || invoice.status === "overdue" ? (
            <HoldToConfirm
              duration={1000}
              icon={<Ban />}
              className="h-9! border-bad/30! bg-transparent! text-bad! hover:bg-bad-wash!"
              labels={{ idle: "Hold to cancel", holding: "Keep holding", pending: "Cancelling", success: "Cancelled" }}
              onConfirm={() => setStatus("cancelled")}
            />
          ) : null}
          <SheetClose render={<Button size="sm" className="ml-auto" />}>Done</SheetClose>
        </div>
      </SheetPopup>
    </Sheet>
  );
}

/** Draft → Sent → Paid, with the current step filled. Cancelled reads as a struck line. */
function StatusTrack({ status }: { status: string }) {
  const steps = ["draft", "sent", "paid"] as const;
  const at = status === "overdue" ? 1 : steps.indexOf(status as (typeof steps)[number]);
  if (status === "cancelled")
    return <p className="flex items-center gap-1.5 rounded-lg bg-sunken px-3 py-2 text-[12px] text-ink-3"><Ban className="size-3.5" /> Cancelled. The number stays used and is never given out again.</p>;
  return (
    <ol className="flex items-center gap-1.5" aria-label="Where this document stands">
      {steps.map((st, i) => (
        <li key={st} className="flex min-w-0 flex-1 items-center gap-1.5">
          <span
            className={cn(
              "grid size-5 shrink-0 place-items-center rounded-full text-[10px] font-semibold transition-colors",
              i < at || (i === at && st === "paid") ? "bg-ok text-white" : i === at ? (status === "overdue" ? "bg-bad text-white" : "bg-ink text-paper") : "border border-line-strong text-ink-3",
            )}
          >
            {i < at || (i === at && st === "paid") ? <Check className="size-3" /> : i + 1}
          </span>
          <span className={cn("truncate text-[11.5px] capitalize", i <= at ? "font-medium text-ink" : "text-ink-3")}>{i === 1 && status === "overdue" ? "Overdue" : st}</span>
          {i < steps.length - 1 && <span className={cn("h-px min-w-3 flex-1", i < at ? "bg-ok" : "bg-line")} />}
        </li>
      ))}
    </ol>
  );
}

/** The A4 sheet, drawn once and reused by the preview, the PDF and the print window. */
function InvoiceSheetPreview({ invoice, sheetRef }: { invoice: Invoice; sheetRef?: React.RefObject<HTMLDivElement | null> }) {
  const title = invoice.documentType === "proforma" ? "Proforma quotation" : "Tax invoice";
  const supplier = invoice.supplierSnapshot;
  const bank = invoice.bankSnapshot;
  const upiUri = bank?.upi
    ? `upi://pay?pa=${encodeURIComponent(bank.upi)}&pn=${encodeURIComponent(supplier?.name ?? "ScholarVault")}&am=${invoice.total.toFixed(2)}&cu=${invoice.currency}&tn=${encodeURIComponent(invoice.number)}`
    : null;
  return (
    <div className="mx-auto aspect-[1/1.414] w-full max-w-[440px] overflow-hidden rounded-md border border-line bg-white shadow-card">
      <div ref={sheetRef} className="flex h-full w-full flex-col bg-white p-5 text-[#1f2430]">
        <div className="flex items-start justify-between">
          <div className="flex items-start gap-1.5">
            <img src="/icons/favicon-180.png" alt="" className="mt-0.5 size-6 shrink-0 rounded-[22%] object-cover" />
            <div>
              <p className="text-[10px] font-bold tracking-[0.18em] text-[#1f2430]">{supplier?.name?.toUpperCase() ?? "SCHOLARVAULT"}</p>
              <p className="mt-0.5 text-[6.5px] uppercase tracking-[0.12em] text-[#6b6a66]">Conference services</p>
              {supplier?.gstin && <p className="text-[6px] text-[#4a4844]">GSTIN {supplier.gstin}{supplier.state ? ` · ${supplier.state} (${supplier.stateCode ?? ""})` : ""}</p>}
              {supplier?.address && <p className="max-w-[190px] whitespace-pre-line text-[6px] leading-snug text-[#4a4844]">{supplier.address}</p>}
              {(supplier?.email || supplier?.phone) && <p className="text-[6px] text-[#4a4844]">{[supplier.email, supplier.phone].filter(Boolean).join(" · ")}</p>}
            </div>
          </div>
          <div className="text-right">
            <p className="text-[8px] uppercase tracking-[0.14em] text-[#6b6a66]">{title}</p>
            <p className="font-mono text-[9px] font-semibold">{invoice.number}</p>
            <p className="mt-0.5 text-[6px] uppercase tracking-[0.1em] text-[#8a8880]">Original for recipient</p>
          </div>
        </div>

        <div className="mt-3 h-px w-full bg-[#1f2430]/20" />

        <div className="mt-2.5 grid grid-cols-2 gap-3 text-[7px] leading-relaxed">
          <div>
            <p className="uppercase tracking-[0.12em] text-[#6b6a66]">Billed to</p>
            <p className="mt-0.5 text-[8px] font-semibold">{invoice.payerName}</p>
            {invoice.contactPerson && <p className="text-[#4a4844]">Attn: {invoice.contactPerson}</p>}
            {invoice.payerAddress && <p className="whitespace-pre-line text-[#4a4844]">{invoice.payerAddress}</p>}
            {invoice.payerGstin && <p className="text-[#4a4844]">GSTIN {invoice.payerGstin}</p>}
            {invoice.payerEmail && <p className="text-[#4a4844]">{invoice.payerEmail}</p>}
            {invoice.payerPhone && <p className="text-[#4a4844]">{invoice.payerPhone}</p>}
          </div>
          <div className="text-right">
            <p className="uppercase tracking-[0.12em] text-[#6b6a66]">Issued</p>
            <p className="text-[8px] font-semibold">{day(invoice.issuedAt)}</p>
            {invoice.documentType === "proforma" ? (
              <>
                <p className="mt-1 uppercase tracking-[0.12em] text-[#6b6a66]">Valid until</p>
                <p className="text-[8px] font-semibold">{day(invoice.validUntil)}</p>
              </>
            ) : (
              <>
                <p className="mt-1 uppercase tracking-[0.12em] text-[#6b6a66]">Due</p>
                <p className="text-[8px] font-semibold">{day(invoice.dueAt)}</p>
              </>
            )}
          </div>
        </div>

        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 text-[6px] text-[#4a4844]">
          {invoice.placeOfSupply && <span>Place of supply: {invoice.placeOfSupply}{invoice.placeOfSupplyCode ? ` (${invoice.placeOfSupplyCode})` : ""}</span>}
          {invoice.sacCode && <span>SAC: {invoice.sacCode}</span>}
          <span>Reverse charge: {invoice.reverseCharge ? "Yes" : "No"}</span>
        </div>

        <table className="mt-2.5 w-full text-[7px]">
          <thead>
            <tr className="border-b border-[#1f2430]/20 text-left uppercase tracking-[0.1em] text-[#6b6a66]">
              <th className="pb-1 font-medium">Item</th>
              <th className="pb-1 text-right font-medium">Qty</th>
              <th className="pb-1 text-right font-medium">Rate</th>
              <th className="pb-1 text-right font-medium">Amount</th>
            </tr>
          </thead>
          <tbody>
            {invoice.lineItems.map((l, i) => (
              <tr key={i} className="border-b border-[#1f2430]/10">
                <td className="py-1">{l.label}</td>
                <td className="py-1 text-right">{l.qty}</td>
                <td className="py-1 text-right">{money(l.rate, invoice.currency)}</td>
                <td className="py-1 text-right font-medium">{money(l.qty * l.rate, invoice.currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-2 ml-auto w-1/2 text-[7px]">
          <div className="flex justify-between py-0.5"><span className="text-[#6b6a66]">Subtotal</span><span>{money(invoice.subtotal, invoice.currency)}</span></div>
          {invoice.taxMode === "cgst_sgst" ? (
            <>
              <div className="flex justify-between py-0.5"><span className="text-[#6b6a66]">CGST {(invoice.taxRate / 2).toFixed(1)}%</span><span>{money(invoice.cgstAmount, invoice.currency)}</span></div>
              <div className="flex justify-between py-0.5"><span className="text-[#6b6a66]">SGST {(invoice.taxRate / 2).toFixed(1)}%</span><span>{money(invoice.sgstAmount, invoice.currency)}</span></div>
            </>
          ) : invoice.taxMode === "igst" ? (
            <div className="flex justify-between py-0.5"><span className="text-[#6b6a66]">IGST {invoice.taxRate}%</span><span>{money(invoice.igstAmount, invoice.currency)}</span></div>
          ) : (
            <div className="flex justify-between py-0.5"><span className="text-[#6b6a66]">Tax</span><span>{money(0, invoice.currency)}</span></div>
          )}
          <div className="mt-1 flex justify-between border-t border-[#1f2430]/30 pt-1 text-[9px] font-semibold"><span>Total</span><span>{money(invoice.total, invoice.currency)}</span></div>
        </div>

        <p className="mt-1.5 text-[6.5px] leading-relaxed text-[#4a4844]">{amountInWords(invoice.total, invoice.currency)}</p>

        {invoice.isExport && (
          <p className="mt-1.5 rounded bg-[#f4f1ea] px-1.5 py-1 text-[6px] leading-relaxed text-[#4a4844]">
            SUPPLY MEANT FOR EXPORT UNDER LETTER OF UNDERTAKING WITHOUT PAYMENT OF INTEGRATED TAX.
            {invoice.lutNumber ? ` LUT No. ${invoice.lutNumber}.` : ""}
          </p>
        )}

        {invoice.documentType === "proforma" && bank && (bank.bankName || bank.upi) && (
          <div className="mt-2 flex items-start gap-2 rounded border border-[#1f2430]/15 p-1.5">
            {upiUri && <LiveQR value={upiUri} size={44} label="Pay by UPI" />}
            <div className="min-w-0 flex-1 text-[6px] leading-relaxed text-[#4a4844]">
              <p className="text-[6.5px] font-semibold uppercase tracking-[0.1em] text-[#6b6a66]">Pay to</p>
              {bank.bankName && <p>{bank.bankName}</p>}
              {bank.accountName && <p>A/c name: {bank.accountName}</p>}
              {bank.accountNumber && <p>A/c no: {bank.accountNumber}</p>}
              {bank.ifsc && <p>IFSC: {bank.ifsc}</p>}
              {bank.upi && <p>UPI: {bank.upi}</p>}
            </div>
          </div>
        )}

        {invoice.notes && <p className="mt-1.5 border-t border-[#1f2430]/10 pt-1.5 text-[6px] leading-relaxed text-[#4a4844]">{invoice.notes}</p>}
        {invoice.terms && <p className="mt-1 text-[6px] leading-relaxed text-[#4a4844]"><span className="font-semibold">Terms:</span> {invoice.terms}</p>}
        {invoice.refundPolicy && <p className="mt-0.5 text-[6px] leading-relaxed text-[#4a4844]"><span className="font-semibold">Refunds:</span> {invoice.refundPolicy}</p>}
        {invoice.jurisdiction && <p className="mt-0.5 text-[6px] leading-relaxed text-[#4a4844]">Subject to {invoice.jurisdiction} jurisdiction.</p>}

        <div className="mt-auto flex items-end justify-between gap-3 pt-2">
          <p className="max-w-[62%] text-[5.5px] leading-relaxed text-[#8a8880]">
            {invoice.documentType === "proforma"
              ? "This is a computer-generated proforma. It is not a tax invoice and creates no GST liability or input tax credit."
              : "This is a computer-generated tax invoice. No signature is required."}
          </p>
          <div className="text-right text-[6px] text-[#4a4844]">
            <p>For {supplier?.name ?? "ScholarVault"}</p>
            {invoice.signatureSnapshot ? (
              <img src={invoice.signatureSnapshot} alt="" className="ml-auto mt-1 h-7 w-auto max-w-[110px] object-contain" />
            ) : (
              <div className="h-7" />
            )}
            <p className="border-t border-[#1f2430]/30 pt-0.5">
              {invoice.signatoryName ? invoice.signatoryName : "Authorised signatory"}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

/** A real one-page PDF, drawn from the same sheet the preview shows. */
async function downloadPdf(node: HTMLElement, invoice: Invoice) {
  try {
    const [{ toJpeg }, { jsPDF }] = await Promise.all([import("html-to-image"), import("jspdf")]);
    const dataUrl = await toJpeg(node, { quality: 0.98, pixelRatio: 3, backgroundColor: "#ffffff", cacheBust: true });
    const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
    pdf.addImage(dataUrl, "JPEG", 0, 0, 210, 297);
    pdf.save(`${invoice.number}.pdf`);
    toast.success("PDF saved", { description: `${invoice.number}.pdf` });
  } catch (e) {
    toast.error(e instanceof Error ? e.message : "Could not build the PDF.");
  }
}

/** A clean window with only the sheet, so the browser prints the invoice and nothing else. */
function printInvoice(invoice: Invoice) {
  const title = invoice.documentType === "proforma" ? "Proforma quotation" : "Tax invoice";
  const supplier = invoice.supplierSnapshot;
  const bank = invoice.bankSnapshot;
  const rows = invoice.lineItems
    .map((l) => `<tr><td>${esc(l.label)}</td><td class="r">${l.qty}</td><td class="r">${money(l.rate, invoice.currency)}</td><td class="r">${money(l.qty * l.rate, invoice.currency)}</td></tr>`)
    .join("");
  const taxRows = invoice.taxMode === "cgst_sgst"
    ? `<div><span style="color:#6b6a66">CGST ${(invoice.taxRate / 2).toFixed(1)}%</span><span>${money(invoice.cgstAmount, invoice.currency)}</span></div>
       <div><span style="color:#6b6a66">SGST ${(invoice.taxRate / 2).toFixed(1)}%</span><span>${money(invoice.sgstAmount, invoice.currency)}</span></div>`
    : invoice.taxMode === "igst"
      ? `<div><span style="color:#6b6a66">IGST ${invoice.taxRate}%</span><span>${money(invoice.igstAmount, invoice.currency)}</span></div>`
      : `<div><span style="color:#6b6a66">Tax</span><span>${money(0, invoice.currency)}</span></div>`;
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(invoice.number)}</title>
<style>
  @page { size: A4; margin: 16mm; }
  * { box-sizing: border-box; }
  body { font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; color: #1f2430; margin: 0; font-size: 10px; }
  .top { display: flex; justify-content: space-between; align-items: flex-start; }
  .mark { font-size: 13px; font-weight: 700; letter-spacing: .18em; }
  .sub { font-size: 7px; letter-spacing: .14em; text-transform: uppercase; color: #6b6a66; margin-top: 3px; }
  .sup { font-size: 7px; color: #4a4844; line-height: 1.5; margin-top: 3px; }
  .num { font-family: ui-monospace, monospace; font-size: 11px; font-weight: 600; }
  .label { font-size: 7px; letter-spacing: .12em; text-transform: uppercase; color: #6b6a66; }
  hr { border: 0; border-top: 1px solid rgba(31,36,48,.2); margin: 10px 0; }
  .parties { display: flex; justify-content: space-between; gap: 24px; }
  .parties .right { text-align: right; }
  .meta { margin-top: 6px; font-size: 7px; color: #4a4844; }
  table { width: 100%; border-collapse: collapse; margin-top: 12px; }
  th { text-align: left; font-size: 7px; letter-spacing: .1em; text-transform: uppercase; color: #6b6a66; font-weight: 500; border-bottom: 1px solid rgba(31,36,48,.2); padding-bottom: 4px; }
  td { padding: 4px 0; border-bottom: 1px solid rgba(31,36,48,.1); }
  .r { text-align: right; }
  .totals { margin-left: auto; width: 45%; margin-top: 10px; }
  .totals div { display: flex; justify-content: space-between; padding: 2px 0; }
  .totals .grand { border-top: 1px solid rgba(31,36,48,.3); margin-top: 4px; padding-top: 5px; font-weight: 600; font-size: 12px; }
  .words { margin-top: 6px; color: #4a4844; font-size: 8px; }
  .bank { margin-top: 10px; border: 1px solid rgba(31,36,48,.15); padding: 6px; font-size: 8px; color: #4a4844; line-height: 1.5; }
  .fine { margin-top: 8px; font-size: 7px; color: #4a4844; line-height: 1.5; }
  .foot { margin-top: 14px; display: flex; justify-content: space-between; align-items: flex-end; gap: 24px; }
  .foot .small { font-size: 6.5px; color: #8a8880; max-width: 60%; line-height: 1.5; }
  .sign { text-align: right; font-size: 8px; color: #4a4844; }
  .sign .line { margin-top: 4px; border-top: 1px solid rgba(31,36,48,.3); padding-top: 2px; }
</style></head><body>
  <div class="top">
    <div style="display:flex;align-items:flex-start;gap:9px">
      <img src="${window.location.origin}/icons/favicon-180.png" alt="" style="width:34px;height:34px;border-radius:8px;object-fit:cover">
      <div>
        <div class="mark">${esc((supplier?.name ?? "ScholarVault").toUpperCase())}</div>
        <div class="sub">Conference services</div>
        <div class="sup">
          ${supplier?.gstin ? `GSTIN ${esc(supplier.gstin)}${supplier.state ? ` · ${esc(supplier.state)} (${esc(supplier.stateCode ?? "")})` : ""}<br>` : ""}
          ${supplier?.address ? `${esc(supplier.address)}<br>` : ""}
          ${[supplier?.email, supplier?.phone].filter(Boolean).map((v) => esc(String(v))).join(" · ")}
        </div>
      </div>
    </div>
    <div style="text-align:right"><div class="label">${esc(title)}</div><div class="num">${esc(invoice.number)}</div><div class="label" style="margin-top:4px">Original for recipient</div></div>
  </div>
  <hr>
  <div class="parties">
    <div>
      <div class="label">Billed to</div>
      <div style="font-weight:600;margin-top:3px">${esc(invoice.payerName)}</div>
      ${invoice.contactPerson ? `<div style="color:#4a4844">Attn: ${esc(invoice.contactPerson)}</div>` : ""}
      ${invoice.payerAddress ? `<div style="white-space:pre-line;color:#4a4844">${esc(invoice.payerAddress)}</div>` : ""}
      ${invoice.payerGstin ? `<div style="color:#4a4844">GSTIN ${esc(invoice.payerGstin)}</div>` : ""}
      ${invoice.payerEmail ? `<div style="color:#4a4844">${esc(invoice.payerEmail)}</div>` : ""}
      ${invoice.payerPhone ? `<div style="color:#4a4844">${esc(invoice.payerPhone)}</div>` : ""}
    </div>
    <div class="right">
      <div class="label">Issued</div><div style="font-weight:600">${day(invoice.issuedAt)}</div>
      ${invoice.documentType === "proforma"
        ? `<div class="label" style="margin-top:8px">Valid until</div><div style="font-weight:600">${day(invoice.validUntil)}</div>`
        : `<div class="label" style="margin-top:8px">Due</div><div style="font-weight:600">${day(invoice.dueAt)}</div>`}
    </div>
  </div>
  <div class="meta">
    ${invoice.placeOfSupply ? `Place of supply: ${esc(invoice.placeOfSupply)}${invoice.placeOfSupplyCode ? ` (${esc(invoice.placeOfSupplyCode)})` : ""} · ` : ""}
    ${invoice.sacCode ? `SAC: ${esc(invoice.sacCode)} · ` : ""}
    Reverse charge: ${invoice.reverseCharge ? "Yes" : "No"}
  </div>
  <table><thead><tr><th>Item</th><th class="r">Qty</th><th class="r">Rate</th><th class="r">Amount</th></tr></thead><tbody>${rows}</tbody></table>
  <div class="totals">
    <div><span style="color:#6b6a66">Subtotal</span><span>${money(invoice.subtotal, invoice.currency)}</span></div>
    ${taxRows}
    <div class="grand"><span>Total</span><span>${money(invoice.total, invoice.currency)}</span></div>
  </div>
  <div class="words">${esc(amountInWords(invoice.total, invoice.currency))}</div>
  ${invoice.isExport ? `<div class="bank">SUPPLY MEANT FOR EXPORT UNDER LETTER OF UNDERTAKING WITHOUT PAYMENT OF INTEGRATED TAX.${invoice.lutNumber ? ` LUT No. ${esc(invoice.lutNumber)}.` : ""}</div>` : ""}
  ${invoice.documentType === "proforma" && bank && (bank.bankName || bank.upi) ? `<div class="bank"><strong>Pay to</strong><br>${[bank.bankName, bank.accountName ? `A/c name: ${bank.accountName}` : "", bank.accountNumber ? `A/c no: ${bank.accountNumber}` : "", bank.ifsc ? `IFSC: ${bank.ifsc}` : "", bank.upi ? `UPI: ${bank.upi}` : ""].filter(Boolean).map((v) => esc(String(v))).join("<br>")}</div>` : ""}
  ${invoice.notes ? `<div class="fine">${esc(invoice.notes)}</div>` : ""}
  ${invoice.terms ? `<div class="fine"><strong>Terms:</strong> ${esc(invoice.terms)}</div>` : ""}
  ${invoice.refundPolicy ? `<div class="fine"><strong>Refunds:</strong> ${esc(invoice.refundPolicy)}</div>` : ""}
  ${invoice.jurisdiction ? `<div class="fine">Subject to ${esc(invoice.jurisdiction)} jurisdiction.</div>` : ""}
  <div class="foot">
    <div class="small">${invoice.documentType === "proforma" ? "This is a computer-generated proforma. It is not a tax invoice and creates no GST liability or input tax credit." : "This is a computer-generated tax invoice. No signature is required."}</div>
    <div class="sign">For ${esc(supplier?.name ?? "ScholarVault")}${invoice.signatureSnapshot ? `<img src="${invoice.signatureSnapshot}" alt="" style="display:block;margin-left:auto;margin-top:4px;height:34px;width:auto;max-width:120px;object-fit:contain">` : `<div style="height:34px"></div>`}<div class="line">${esc(invoice.signatoryName || "Authorised signatory")}</div></div>
  </div>
</body></html>`;
  const w = window.open("", "_blank", "width=900,height=1200");
  if (!w) return toast.error("The browser blocked the print window.");
  w.document.write(html);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 350);
}

function esc(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
}
