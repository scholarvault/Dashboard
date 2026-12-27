import { SAVED_QUICKPAY_CHANNEL, savedMatchReady } from "./quickpay-saved";
/**
 * QuickPay, the organizer's money desk: payment links, their status, the
 * ledger that collects them next to the conference gateway payments, and the
 * invoices raised against them.
 *
 * `quickpay_links`, `quickpay_transactions` and `conference_payments` already
 * exist in the live database. `conference_invoices` is the one table this
 * module creates, and only if it is missing; see `ensureInvoiceTable`.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

export type QuickPayEnv = {
  /** Where a link points. Defaults to the live QuickPay host. */
  QUICKPAY_BASE_URL?: string;
  /** Shown on the public pay page as the account a payer transfers to. */
  QUICKPAY_UPI_ID?: string;
  QUICKPAY_BANK_NAME?: string;
  QUICKPAY_ACCOUNT_NAME?: string;
  QUICKPAY_ACCOUNT_NUMBER?: string;
  QUICKPAY_IFSC?: string;
};

export type LinkStatus = "active" | "paid" | "deactivated" | "expired" | "cancelled";
export type QuickPayInvoicePolicy = { mode: "receipt_only" | "tax_invoice_inclusive"; conferenceSlug?: string };
export type BankState = "processing" | "cancelled" | "failed" | "verification" | "confirmed";
function objectValue(v: unknown): Record<string, unknown> { return v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {}; }
export function invoicePolicy(v: unknown): QuickPayInvoicePolicy {
  const p = objectValue(v);
  const mode = p.mode === "tax_invoice_inclusive" ? "tax_invoice_inclusive" : "receipt_only";
  const slug = String(p.conferenceSlug ?? "").trim();
  return { mode, ...(/^[a-z0-9-]{1,80}$/.test(slug) ? { conferenceSlug: slug } : {}) };
}
export function effectiveLinkStatus(row: Record<string, unknown>, now = Date.now()): LinkStatus {
  const status = String(row.status ?? "active") as LinkStatus;
  if (status === "active" && row.expires_at && (!Number.isFinite(Date.parse(String(row.expires_at))) || Date.parse(String(row.expires_at)) <= now)) return "expired";
  return status;
}
function bankState(row: Record<string, unknown> | undefined): BankState | undefined {
  if (!row) return;
  const state = objectValue(row.bank_result).state;
  if (row.status === "confirmed") return "confirmed";
  if (state === "cancelled" || state === "failed" || state === "verification" || state === "processing") return state;
  if (row.status === "failed" || row.status === "cancelled") return row.status;
  return "processing";
}
type DocumentDetail = { kind: string; status: string; receiptNumber: string | null; invoiceId: string | null };


export type QuickPayLink = {
  id: string;
  title: string;
  description: string | null;
  amount: number;
  amountLocked: boolean;
  purpose: string | null;
  recipientName: string | null;
  recipientEmail: string | null;
  recipientPhone: string | null;
  status: LinkStatus;
  orderId: string | null;
  utr: string | null;
  expiresAt: string | null;
  paidAt: string | null;
  createdAt: string;
  createdBy: string | null;
  url: string;
  invoicePolicy: QuickPayInvoicePolicy;
  bankState?: BankState;
  checkoutStarted?: boolean;
  billingDetails?: Record<string, unknown>;
  documents?: DocumentDetail[];
  emailDelivery?: string;
};

export type LedgerEntry = {
  id: string;
  kind: "quickpay" | "conference";
  title: string;
  payer: string | null;
  amount: number;
  currency: string;
  status: string;
  channel: string | null;
  reference: string | null;
  utr: string | null;
  at: string;
  bankState?: BankState;
  matched?: boolean;
};

const DEFAULT_BASE = "https://pay.scholarvault.in";
const ID_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I: read aloud over a phone
const PURPOSES = new Set(["registration", "publication", "membership", "research", "other"]);

export function linkUrl(id: string, base?: string) {
  return `${(base || DEFAULT_BASE).replace(/\/+$/, "")}/q/${encodeURIComponent(id)}`;
}

/** SVL-XXXXXX, the shape the live QuickPay already uses. */
export function newLinkId() {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const b of bytes) out += ID_ALPHABET[b % ID_ALPHABET.length];
  return `SVL-${out}`;
}

/** SV-QP-123456-ABCD, the order reference the gateway echoes back. */
export function newOrderId() {
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  const digits = Array.from(bytes.slice(0, 6), (b) => String(b % 10)).join("");
  const letters = Array.from(bytes.slice(6), (b) => ID_ALPHABET[b % ID_ALPHABET.length]).join("");
  return `SV-QP-${digits}-${letters}`;
}

function toLink(row: Record<string, unknown>, base?: string): QuickPayLink {
  const id = String(row.id ?? "");
  return {
    id,
    title: String(row.title ?? "Untitled link"),
    description: (row.description as string | null) ?? null,
    amount: Number(row.amount ?? 0),
    amountLocked: Boolean(row.amount_locked),
    purpose: (row.purpose_category as string | null) ?? null,
    recipientName: (row.recipient_name as string | null) || null,
    recipientEmail: (row.recipient_email as string | null) || null,
    recipientPhone: (row.recipient_phone as string | null) || null,
    status: effectiveLinkStatus(row),
    orderId: (row.order_id as string | null) ?? null,
    utr: (row.utr as string | null) ?? null,
    expiresAt: (row.expires_at as string | null) ?? null,
    paidAt: (row.paid_at as string | null) ?? null,
    createdAt: String(row.created_at ?? new Date().toISOString()),
    createdBy: (row.created_by as string | null) ?? null,
    url: linkUrl(id, base),
    invoicePolicy: invoicePolicy(row.invoice_policy),
    emailDelivery: String(objectValue(row.email_delivery).status ?? objectValue(row.email_delivery).state ?? "") || undefined,
  };
}

export async function listQuickPayLinks(
  db: SupabaseClient,
  opts: { status?: string; limit?: number; base?: string } = {},
): Promise<{ ok: boolean; links: QuickPayLink[]; error?: string }> {
  const limit = Math.min(Math.max(Number(opts.limit ?? 100) || 100, 1), 500);
  let q = db.from("quickpay_links").select("*").order("created_at", { ascending: false }).limit(limit);
  // Expiry is computed from the date, not a historical status write.
  const { data, error } = await q;
  if (error) return { ok: false, links: [], error: error.message };
  const rows=(data??[]) as Record<string,unknown>[];
  const orders=rows.map(r=>String(r.order_id??"")).filter(Boolean);
  const attempts = orders.length ? await db.from("quickpay_transactions").select("id,order_id,link_id,status,bank_result,billing_details").in("order_id",orders).eq("channel",SAVED_QUICKPAY_CHANNEL) : null;
  if(attempts?.error) return {ok:false,links:[],error:"Payment attempt details unavailable."};
  const ids=(attempts?.data??[]).map(r=>r.id);
  const docs=ids.length ? await db.from("quickpay_documents").select("transaction_id,invoice_id,kind,receipt_number,delivery_status").in("transaction_id",ids):null;
  if(docs?.error) return {ok:false,links:[],error:"Document details unavailable."};
  const links=rows.map(r=>{
    const link=toLink(r,opts.base), attempt=(attempts?.data??[]).find(a=>a.link_id===link.id&&a.order_id===link.orderId);
    const documents=(docs?.data??[]).filter(d=>d.transaction_id===attempt?.id).map(d=>({kind:String(d.kind),status:String(d.delivery_status),receiptNumber:d.receipt_number as string|null,invoiceId:d.invoice_id as string|null}));
    return {...link,bankState:bankState(attempt),checkoutStarted:!!attempt,billingDetails:attempt?objectValue(attempt.billing_details):undefined,documents};
  });
  return {ok:true,links:opts.status&&opts.status!=="all"?links.filter(l=>l.status===opts.status):links};
}

export type CreateLinkInput = {
  title?: string;
  description?: string;
  amount?: number | string;
  amountLocked?: boolean;
  purpose?: string;
  recipientName?: string;
  recipientEmail?: string;
  recipientPhone?: string;
  expiresInDays?: number | null;
  invoicePolicy?: QuickPayInvoicePolicy;
};

export async function createQuickPayLink(
  db: SupabaseClient,
  input: CreateLinkInput,
  createdBy: string,
  base?: string,
): Promise<{ ok: boolean; link?: QuickPayLink; error?: string }> {
  const title = String(input.title ?? "").trim();
  if (!title) return { ok: false, error: "Give the link a title, so the payer knows what it is for." };
  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount < 10) return { ok: false, error: "Enter at least ₹10 for a payment link." };
  if (amount > 10_000_000) return { ok: false, error: "That amount is above the gateway limit." };

  const purpose = PURPOSES.has(String(input.purpose)) ? String(input.purpose) : "other";
  const days = input.expiresInDays === null || input.expiresInDays === undefined ? null : Number(input.expiresInDays);
  const expiresAt = days && days > 0 ? new Date(Date.now() + days * 86_400_000).toISOString() : null;

  const policy=invoicePolicy(input.invoicePolicy);
  if(policy.mode==="tax_invoice_inclusive"){
    const configured=await taxSettings(db,policy.conferenceSlug);
    if(!configured.ok) return {ok:false,error:configured.error};
  }
  const row = {
    invoice_policy: policy,
    id: newLinkId(),
    title,
    description: String(input.description ?? "").trim() || null,
    amount: Math.round(amount * 100) / 100,
    amount_locked: input.amountLocked !== false,
    purpose_category: purpose,
    recipient_name: String(input.recipientName ?? "").trim(),
    recipient_email: String(input.recipientEmail ?? "").trim() || null,
    recipient_phone: String(input.recipientPhone ?? "").trim() || null,
    status: "active",
    order_id: newOrderId(),
    expires_at: expiresAt,
    created_at: new Date().toISOString(),
    created_by: createdBy,
  };

  const { data, error } = await db.from("quickpay_links").insert(row).select().single();
  if (error) return { ok: false, error: error.message };
  return { ok: true, link: toLink(data as Record<string, unknown>, base) };
}

export type UpdateLinkInput = {
  status?: LinkStatus;
  utr?: string;
  paidAt?: string | null;
  expiresAt?: string | null;
  title?: string;
  amount?: number;
};

export async function updateQuickPayLink(
  db: SupabaseClient,
  id: string,
  input: UpdateLinkInput,
  base?: string,
): Promise<{ ok: boolean; link?: QuickPayLink; error?: string }> {
  if (!id) return { ok: false, error: "Missing link id." };
  const patch: Record<string, unknown> = {};
  if (input.status) {
    if (!["active", "paid", "deactivated"].includes(input.status)) return { ok: false, error: "Unknown status." };
    patch.status = input.status;
    if (input.status === "paid") patch.paid_at = input.paidAt ?? new Date().toISOString();
    if (input.status !== "paid") patch.paid_at = null;
  }
  if (input.utr !== undefined) patch.utr = String(input.utr).trim() || null;
  if (input.expiresAt !== undefined) patch.expires_at = input.expiresAt;
  if (input.title !== undefined) patch.title = String(input.title).trim();
  if (input.amount !== undefined) {
    const n = Number(input.amount);
    if (!Number.isFinite(n) || n < 10) return { ok: false, error: "Enter at least ₹10 for a payment link." };
    if (n > 10_000_000) return { ok: false, error: "That amount is above the gateway limit." };
    patch.amount = Math.round(n * 100) / 100;
  }
  if (!Object.keys(patch).length) return { ok: false, error: "Nothing to change." };
  // A bank-initiated saved link can only become paid through its verified signed order.
  // Keep existing manual Direct Pay behavior for links that did not start the new checkout.
  const bankAttempt=await db.from("quickpay_transactions").select("status").eq("link_id",id).eq("channel",SAVED_QUICKPAY_CHANNEL).limit(1).maybeSingle();
  if(bankAttempt.error) return {ok:false,error:"Payment status could not be checked."};
  if(bankAttempt.data && !(input.status==="deactivated" && bankAttempt.data.status==="pending" && Object.keys(patch).every(k=>["status","paid_at"].includes(k))))
    return {ok:false,error:"This link has a bank checkout. Wait for verified payment status or issue a replacement after reconciliation."};

  const { data, error } = await db.from("quickpay_links").update(patch).eq("id", id).select().single();
  if (error) return { ok: false, error: error.message };
  return { ok: true, link: toLink(data as Record<string, unknown>, base) };
}

/** Everything that moved money, newest first: QuickPay transactions and conference gateway payments. */
export async function quickPayLedger(
  db: SupabaseClient,
  opts: { limit?: number } = {},
): Promise<{ ok: boolean; entries: LedgerEntry[]; error?: string }> {
  const limit = Math.min(Math.max(Number(opts.limit ?? 60) || 60, 1), 300);
  const [tx, pay] = await Promise.all([
    db
      .from("quickpay_transactions")
      .select("id,order_id,link_id,amount,payer_name,payer_email,purpose,channel,status,utr,gateway_reference,created_at,bank_result")
      .order("created_at", { ascending: false })
      .limit(limit),
    db
      .from("conference_payments")
      .select("id,registration_id,provider,provider_payment_id,amount,currency,status,paid_at,created_at,metadata")
      .order("created_at", { ascending: false })
      .limit(limit),
  ]);
  if (tx.error || pay.error) return { ok: false, entries: [], error: tx.error?.message ?? pay.error?.message };

  // A conference payment only carries a registration id; the number and the person make the row readable.
  const regIds = Array.from(new Set((pay.data ?? []).map((r) => (r as Record<string, unknown>).registration_id).filter(Boolean) as string[]));
  const regs = new Map<string, { number: string; name: string | null }>();
  if (regIds.length) {
    const { data } = await db.from("conference_registrations").select("id,registration_number,attendee_snapshot").in("id", regIds);
    for (const r of data ?? []) {
      const row = r as Record<string, unknown>;
      const snap = (row.attendee_snapshot ?? {}) as Record<string, unknown>;
      regs.set(String(row.id), {
        number: String(row.registration_number ?? ""),
        name: (snap.name as string | null) || null,
      });
    }
  }

  const entries: LedgerEntry[] = [];
  const txOrders = new Map((tx.data??[]).filter(r=>r.status==="confirmed").map(r=>[String(r.order_id),Math.round(Number(r.amount)*100)]));
  const matchedOrders = new Set((pay.data??[]).filter(r=>r.provider==="quickpay" && String(r.currency??"INR").toUpperCase()==="INR" && txOrders.get(String(r.provider_payment_id))===Math.round(Number(r.amount)*100)).map(r=>String(r.provider_payment_id)));
  for (const r of tx.data ?? []) {
    const row = r as Record<string, unknown>;
    entries.push({
      id: String(row.id ?? row.order_id ?? ""),
      kind: "quickpay",
      title: (row.purpose as string | null) || "QuickPay link",
      payer: (row.payer_name as string | null) || (row.payer_email as string | null) || null,
      amount: Number(row.amount ?? 0),
      currency: "INR",
      status: String(row.status ?? "pending"),
      channel: (row.channel as string | null) ?? null,
      reference: (row.order_id as string | null) ?? (row.gateway_reference as string | null) ?? null,
      utr: (row.utr as string | null) ?? null,
      at: String(row.created_at ?? ""),
      bankState: row.channel===SAVED_QUICKPAY_CHANNEL ? bankState(row) : undefined,
      matched: matchedOrders.has(String(row.order_id)),
    });
  }
  for (const r of pay.data ?? []) {
    const row = r as Record<string, unknown>;
    if(row.provider==="quickpay" && String(row.currency??"INR").toUpperCase()==="INR" && txOrders.get(String(row.provider_payment_id))===Math.round(Number(row.amount)*100)) continue;
    const meta = (row.metadata ?? {}) as Record<string, unknown>;
    const reg = regs.get(String(row.registration_id ?? ""));
    entries.push({
      id: String(row.id ?? ""),
      kind: "conference",
      title: reg?.number ? `Registration ${reg.number}` : (meta.purpose as string | null) || "Conference payment",
      payer: reg?.name || (meta.payer_name as string | null) || (meta.payer_email as string | null) || null,
      amount: Number(row.amount ?? 0),
      currency: String(row.currency ?? "INR"),
      status: String(row.status ?? "pending"),
      channel: (row.provider as string | null) ?? null,
      reference: (row.provider_payment_id as string | null) ?? null,
      utr: (meta.utr as string | null) ?? null,
      at: String(row.paid_at ?? row.created_at ?? ""),
    });
  }
  entries.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  return { ok: true, entries: entries.slice(0, limit) };
}

export type QuickPaySummary = {
  links: number;
  active: number;
  paid: number;
  awaiting: number;
  collected: number;
  pending: number;
  currency: string;
};

export async function quickPaySummary(db: SupabaseClient): Promise<{ ok: boolean; summary: QuickPaySummary; error?: string }> {
  const [links, tx] = await Promise.all([
    db.from("quickpay_links").select("status,amount,expires_at"),
    db.from("quickpay_transactions").select("status,amount"),
  ]);
  if (links.error || tx.error) return { ok: false, summary: emptySummary(), error: links.error?.message ?? tx.error?.message };
  const rows = (links.data ?? []) as { status: string; amount: number }[];
  const txs = (tx.data ?? []) as { status: string; amount: number }[];
  const paidLinks = rows.filter((r) => r.status === "paid");
  const activeLinks = rows.filter((r) => effectiveLinkStatus(r) === "active");
  const confirmed = txs.filter((t) => t.status === "confirmed");
  const pending = txs.filter((t) => t.status === "pending");
  return {
    ok: true,
    summary: {
      links: rows.length,
      active: activeLinks.length,
      paid: paidLinks.length,
      awaiting: activeLinks.reduce((n, r) => n + Number(r.amount ?? 0), 0),
      collected: confirmed.reduce((n, t) => n + Number(t.amount ?? 0), 0),
      pending: pending.reduce((n, t) => n + Number(t.amount ?? 0), 0),
      currency: "INR",
    },
  };
}

function emptySummary(): QuickPaySummary {
  return { links: 0, active: 0, paid: 0, awaiting: 0, collected: 0, pending: 0, currency: "INR" };
}

/* ── the public pay page ──────────────────────────────────── */

export type PublicLink = {
  id: string;
  title: string;
  description: string | null;
  amount: number;
  amountLocked: boolean;
  purpose: string | null;
  status: LinkStatus;
  expired: boolean;
  recipientName: string | null;
  expiresAt: string | null;
  paidAt: string | null;
  utr: string | null;
  orderId: string | null;
  createdAt: string;
  bankState?: BankState;
  checkoutStarted?: boolean;
  invoicePolicy?: QuickPayInvoicePolicy;
};

/** What a payer may see: no emails, no phone numbers, no organizer ids. */
export async function publicLinkByCode(db: SupabaseClient, code: string): Promise<{ ok: boolean; link?: PublicLink; error?: string }> {
  const id = String(code ?? "").trim();
  if (!/^SVL-[A-Z0-9]{6}$/.test(id)) return { ok: false, error: "That payment link does not exist." };
  const { data, error } = await db.from("quickpay_links").select("*").eq("id", id).maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!data) return { ok: false, error: "That payment link does not exist." };
  const row = data as Record<string, unknown>;
  const expiresAt = (row.expires_at as string | null) ?? null;
  const attempt = row.order_id ? await db.from("quickpay_transactions").select("status,bank_result").eq("link_id",id).eq("order_id",row.order_id).eq("channel",SAVED_QUICKPAY_CHANNEL).maybeSingle() : null;
  if(attempt?.error) return {ok:false,error:"Payment status is temporarily unavailable."};
  return {
    ok: true,
    link: {
      id: String(row.id),
      title: String(row.title ?? "Payment"),
      description: (row.description as string | null) || null,
      amount: Number(row.amount ?? 0),
      amountLocked: Boolean(row.amount_locked),
      purpose: (row.purpose_category as string | null) ?? null,
      status: effectiveLinkStatus(row),
      bankState: bankState(attempt?.data ?? undefined),
      checkoutStarted: Boolean(attempt?.data),
      invoicePolicy: {mode:invoicePolicy(row.invoice_policy).mode},
      expired: Boolean(expiresAt) && (!Number.isFinite(Date.parse(expiresAt!)) || Date.parse(expiresAt!) <= Date.now()),
      recipientName: (row.recipient_name as string | null) || null,
      expiresAt,
      paidAt: (row.paid_at as string | null) ?? null,
      utr: (row.utr as string | null) ?? null,
      orderId: (row.order_id as string | null) ?? null,
      createdAt: String(row.created_at ?? ""),
    },
  };
}

export type ClaimInput = { utr?: string; payerName?: string; payerEmail?: string; payerPhone?: string; amount?: number | string };

/**
 * The payer says "I have paid, here is the reference". It writes a pending
 * transaction, which the organizer then matches to a registration. Nothing is
 * marked paid here: only the organizer's ledger does that.
 */
export async function claimLink(db: SupabaseClient, code: string, input: ClaimInput): Promise<{ ok: boolean; transactionId?: string; error?: string }> {
  const found = await publicLinkByCode(db, code);
  if (!found.ok || !found.link) return { ok: false, error: found.error ?? "That payment link does not exist." };
  const link = found.link;
  if (link.status === "paid") return { ok: false, error: "This link is already paid." };
  if (link.status !== "active") return { ok: false, error: "This link is no longer active." };
  if (link.expired) return { ok: false, error: "This link has expired. Ask the organizer for a new one." };

  const utr = String(input.utr ?? "").trim();
  if (utr.length < 6) return { ok: false, error: "Enter the UTR or reference from your bank, at least 6 characters." };

  const amount = link.amountLocked ? link.amount : Number(input.amount ?? link.amount);
  if (!Number.isFinite(amount) || amount < 10 || amount > 100000 || Math.abs(Math.round(amount*100)/100-amount)>0.000001) return { ok: false, error: "Enter an amount from ₹10 to ₹1,00,000." };
  if (link.amountLocked && input.amount!=null && Math.round(Number(input.amount)*100)!==Math.round(amount*100)) return {ok:false,error:"The amount does not match this link."};

  const { data, error } = await db
    .from("quickpay_transactions")
    .insert({
      order_id: link.orderId ?? `SV-QP-${Date.now()}`,
      link_id: link.id,
      amount: Math.round(amount * 100) / 100,
      payer_name: String(input.payerName ?? "").trim() || null,
      payer_email: String(input.payerEmail ?? "").trim() || null,
      payer_phone: String(input.payerPhone ?? "").trim() || null,
      purpose: link.title,
      channel: "UPI / bank transfer",
      status: "pending",
      utr,
      created_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (error) return { ok: false, error: error.message };
  return { ok: true, transactionId: String((data as { id: string }).id) };
}

/* ── matching a payment to a registration ─────────────────── */

export type UnpaidRegistration = {
  id: string;
  number: string;
  name: string | null;
  email: string | null;
  amountDue: number;
  currency: string;
  paymentStatus: string;
  createdAt: string;
};

export async function unpaidRegistrations(db: SupabaseClient, limit = 50): Promise<{ ok: boolean; rows: UnpaidRegistration[]; error?: string }> {
  const { data, error } = await db
    .from("conference_registrations")
    .select("id,registration_number,attendee_snapshot,amount_due,currency,payment_status,created_at")
    .not("payment_status", "in", "(paid,waived)")
    .gt("amount_due", 0)
    .order("created_at", { ascending: false })
    .limit(Math.min(Math.max(limit, 1), 200));
  if (error) return { ok: false, rows: [], error: error.message };
  return {
    ok: true,
    rows: (data ?? []).map((r) => {
      const row = r as Record<string, unknown>;
      const snap = (row.attendee_snapshot ?? {}) as Record<string, unknown>;
      return {
        id: String(row.id),
        number: String(row.registration_number ?? ""),
        name: (snap.name as string | null) || (snap.email as string | null) || null,
        email: (snap.email as string | null) || null,
        amountDue: Number(row.amount_due ?? 0),
        currency: String(row.currency ?? "INR"),
        paymentStatus: String(row.payment_status ?? "pending"),
        createdAt: String(row.created_at ?? ""),
      };
    }),
  };
}

/**
 * Tie one QuickPay transaction to one registration: a paid row in
 * `conference_payments`, the registration marked paid, the transaction
 * confirmed. All three or none.
 */
export async function matchTransaction(
  db: SupabaseClient,
  input: { transactionId?: string; registrationId?: string; utr?: string; matchedBy?: string },
): Promise<{ ok: boolean; error?: string; registrationNumber?: string }> {
  const transactionId = String(input.transactionId ?? "").trim();
  const registrationId = String(input.registrationId ?? "").trim();
  if (!transactionId || !registrationId) return { ok: false, error: "Pick a payment and a registration." };

  const { data: txData, error: txError } = await db.from("quickpay_transactions").select("*").eq("id", transactionId).maybeSingle();
  if (txError) return { ok: false, error: txError.message };
  if (!txData) return { ok: false, error: "That payment does not exist." };
  const tx = txData as Record<string, unknown>;

  const { data: regData, error: regError } = await db
    .from("conference_registrations")
    .select("id,registration_number,payment_status,amount_due,currency,registration_status")
    .eq("id", registrationId)
    .maybeSingle();
  if (regError) return { ok: false, error: regError.message };
  if (!regData) return { ok: false, error: "That registration does not exist." };
  const reg = regData as Record<string, unknown>;
  if (reg.payment_status === "paid") return { ok: false, error: "That registration is already paid." };
  if(tx.channel===SAVED_QUICKPAY_CHANNEL) {
    const link=await db.from("quickpay_links").select("id,status,order_id,amount,utr").eq("id",String(tx.link_id??"")).maybeSingle();
    if(link.error || !savedMatchReady(tx,reg,link.data as Record<string,unknown>|null))
      return {ok:false,error:"This bank payment is not confirmed for the exact INR registration amount."};
    if(input.utr && input.utr.trim()!==tx.gateway_reference) return {ok:false,error:"The bank reference cannot be changed."};
    const matched=await db.from("conference_payments").select("id").eq("provider","quickpay").eq("provider_payment_id",String(tx.order_id)).limit(1);
    if(matched.error || matched.data?.length) return {ok:false,error:"This bank order is already matched or could not be verified."};
  }

  const utr = String(input.utr ?? tx.utr ?? "").trim() || null;
  const now = new Date().toISOString();

  const { error: payError } = await db.from("conference_payments").insert({
    registration_id: registrationId,
    provider: "quickpay",
    provider_payment_id: (tx.order_id as string | null) ?? null,
    amount: Number(tx.amount ?? 0),
    currency: "INR",
    status: "paid",
    paid_at: now,
    metadata: { utr, quickpay_transaction_id: transactionId, matched_by: input.matchedBy ?? null },
  });
  if (payError) return { ok: false, error: payError.message };

  const { error: regUpdateError } = await db
    .from("conference_registrations")
    .update({ payment_status: "paid", confirmed_at: now })
    .eq("id", registrationId);
  if (regUpdateError) return { ok: false, error: regUpdateError.message };

  const { error: txUpdateError } = await db.from("quickpay_transactions").update({ status: "confirmed", utr }).eq("id", transactionId);
  if (txUpdateError) return { ok: false, error: txUpdateError.message };

  return { ok: true, registrationNumber: String(reg.registration_number ?? "") };
}

/* ── CSV ──────────────────────────────────────────────────── */

function csvCell(v: unknown) {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

export async function ledgerCsv(db: SupabaseClient): Promise<{ ok: boolean; csv: string; error?: string }> {
  const out = await quickPayLedger(db, { limit: 300 });
  if (!out.ok) return { ok: false, csv: "", error: out.error };
  const head = ["Date", "Kind", "What", "Payer", "Amount", "Currency", "Status", "Channel", "Reference", "UTR"];
  const lines = [head.join(",")];
  for (const e of out.entries) {
    lines.push([e.at, e.kind, e.title, e.payer ?? "", e.amount, e.currency, e.status, e.channel ?? "", e.reference ?? "", e.utr ?? ""].map(csvCell).join(","));
  }
  return { ok: true, csv: lines.join("\r\n") };
}

/* ── invoices ─────────────────────────────────────────────── */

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

export type InvoiceSettings = {
  conferenceSlug: string | null;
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

export type InvoiceTaxMode = "cgst_sgst" | "igst" | "none";

export type Invoice = {
  id: string;
  number: string;
  quickpayTransactionId?: string | null;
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

const INVOICE_TABLE = "conference_invoices";
const SETTINGS_TABLE = "conference_invoice_settings";

const DEFAULT_SUPPLIER: InvoiceSupplier = {
  name: "ScholarVault",
  address: null,
  gstin: null,
  state: null,
  stateCode: null,
  pan: null,
  cin: null,
  email: null,
  phone: null,
};

const DEFAULT_BANK: InvoiceBank = { bankName: null, accountName: null, accountNumber: null, ifsc: null, upi: null };

const DEFAULT_SETTINGS: InvoiceSettings = {
  conferenceSlug: null,
  supplier: DEFAULT_SUPPLIER,
  bank: DEFAULT_BANK,
  defaultSac: "998596",
  defaultTaxRate: 18,
  terms: null,
  refundPolicy: null,
  jurisdiction: null,
  invoicePrefix: "INV",
  proformaPrefix: "PI",
  isExport: false,
  lutNumber: null,
  signatureDataUrl: null,
  signatoryName: null,
};

function toSupplier(value: unknown): InvoiceSupplier {
  const v = (value ?? {}) as Record<string, unknown>;
  return {
    name: String(v.name ?? DEFAULT_SUPPLIER.name),
    address: (v.address as string | null) ?? null,
    gstin: (v.gstin as string | null) ?? null,
    state: (v.state as string | null) ?? null,
    stateCode: (v.stateCode as string | null) ?? null,
    pan: (v.pan as string | null) ?? null,
    cin: (v.cin as string | null) ?? null,
    email: (v.email as string | null) ?? null,
    phone: (v.phone as string | null) ?? null,
  };
}

function toBank(value: unknown): InvoiceBank {
  const v = (value ?? {}) as Record<string, unknown>;
  return {
    bankName: (v.bankName as string | null) ?? null,
    accountName: (v.accountName as string | null) ?? null,
    accountNumber: (v.accountNumber as string | null) ?? null,
    ifsc: (v.ifsc as string | null) ?? null,
    upi: (v.upi as string | null) ?? null,
  };
}

function toSettings(row: Record<string, unknown>): InvoiceSettings {
  return {
    conferenceSlug: (row.conference_slug as string | null) ?? null,
    supplier: toSupplier({
      name: row.supplier_name,
      address: row.supplier_address,
      gstin: row.supplier_gstin,
      state: row.supplier_state,
      stateCode: row.supplier_state_code,
      pan: row.supplier_pan,
      cin: row.supplier_cin,
      email: row.supplier_email,
      phone: row.supplier_phone,
    }),
    bank: toBank({
      bankName: row.bank_name,
      accountName: row.bank_account_name,
      accountNumber: row.bank_account_number,
      ifsc: row.bank_ifsc,
      upi: row.bank_upi,
    }),
    defaultSac: String(row.default_sac ?? "998596"),
    defaultTaxRate: Number(row.default_tax_rate ?? 18),
    terms: (row.terms as string | null) ?? null,
    refundPolicy: (row.refund_policy as string | null) ?? null,
    jurisdiction: (row.jurisdiction as string | null) ?? null,
    invoicePrefix: String(row.invoice_prefix ?? "INV"),
    proformaPrefix: String(row.proforma_prefix ?? "PI"),
    isExport: Boolean(row.is_export),
    lutNumber: (row.lut_number as string | null) ?? null,
    signatureDataUrl: (row.signature_data_url as string | null) ?? null,
    signatoryName: (row.signatory_name as string | null) ?? null,
  };
}

function toInvoice(row: Record<string, unknown>): Invoice {
  const items = Array.isArray(row.line_items) ? (row.line_items as InvoiceLine[]) : [];
  return {
    id: String(row.id),
    number: String(row.number ?? ""),
    quickpayTransactionId: (row.quickpay_transaction_id as string|null) ?? null,
    conferenceSlug: (row.conference_slug as string | null) ?? null,
    documentType: row.document_type === "proforma" ? "proforma" : "tax_invoice",
    payerName: String(row.payer_name ?? ""),
    payerEmail: (row.payer_email as string | null) ?? null,
    payerAddress: (row.payer_address as string | null) ?? null,
    payerGstin: (row.payer_gstin as string | null) ?? null,
    contactPerson: (row.contact_person as string | null) ?? null,
    payerPhone: (row.payer_phone as string | null) ?? null,
    currency: String(row.currency ?? "INR"),
    lineItems: items,
    subtotal: Number(row.subtotal ?? 0),
    taxRate: Number(row.tax_rate ?? 0),
    taxAmount: Number(row.tax_amount ?? 0),
    total: Number(row.total ?? 0),
    notes: (row.notes as string | null) ?? null,
    dueAt: (row.due_at as string | null) ?? null,
    validUntil: (row.valid_until as string | null) ?? null,
    status: String(row.status ?? "draft"),
    issuedAt: String(row.issued_at ?? ""),
    createdAt: String(row.created_at ?? ""),
    placeOfSupply: (row.place_of_supply as string | null) ?? null,
    placeOfSupplyCode: (row.place_of_supply_code as string | null) ?? null,
    sacCode: (row.sac_code as string | null) ?? null,
    reverseCharge: Boolean(row.reverse_charge),
    taxMode: row.tax_mode === "cgst_sgst" || row.tax_mode === "igst" ? row.tax_mode : "none",
    cgstAmount: Number(row.cgst_amount ?? 0),
    sgstAmount: Number(row.sgst_amount ?? 0),
    igstAmount: Number(row.igst_amount ?? 0),
    supplierSnapshot: row.supplier_snapshot ? toSupplier(row.supplier_snapshot) : null,
    bankSnapshot: row.bank_snapshot ? toBank(row.bank_snapshot) : null,
    terms: (row.terms as string | null) ?? null,
    refundPolicy: (row.refund_policy as string | null) ?? null,
    jurisdiction: (row.jurisdiction as string | null) ?? null,
    isExport: Boolean(row.is_export),
    lutNumber: (row.lut_number as string | null) ?? null,
    signatureSnapshot: (row.signature_snapshot as string | null) ?? null,
    signatoryName: (row.signatory_name as string | null) ?? null,
  };
}

/** The settings for one conference, falling back to the global row, then to defaults. */
export async function getInvoiceSettings(db: SupabaseClient, conferenceSlug?: string | null): Promise<{ ok: boolean; settings: InvoiceSettings; error?: string }> {
  const slug = String(conferenceSlug ?? "").trim();
  const rows: Record<string, unknown>[] = [];
  if (slug) {
    const { data, error } = await db.from(SETTINGS_TABLE).select("*").eq("conference_slug", slug).maybeSingle();
    if (error) return { ok: false, settings: DEFAULT_SETTINGS, error: error.message };
    if (data) rows.push(data as Record<string, unknown>);
  }
  if (!rows.length) {
    const { data, error } = await db.from(SETTINGS_TABLE).select("*").eq("conference_slug", "*").maybeSingle();
    if (error) return { ok: false, settings: DEFAULT_SETTINGS, error: error.message };
    if (data) rows.push(data as Record<string, unknown>);
  }
  return { ok: true, settings: rows.length ? toSettings(rows[0]) : DEFAULT_SETTINGS };
}

export type SaveInvoiceSettingsInput = {
  conferenceSlug?: string;
  supplier?: Partial<InvoiceSupplier>;
  bank?: Partial<InvoiceBank>;
  defaultSac?: string;
  defaultTaxRate?: number;
  terms?: string;
  refundPolicy?: string;
  jurisdiction?: string;
  invoicePrefix?: string;
  proformaPrefix?: string;
  isExport?: boolean;
  lutNumber?: string;
  signatureDataUrl?: string;
  signatoryName?: string;
};

/** Only a small inline image is accepted, so the settings row stays light. */
function toSignature(value: unknown): string | null {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(raw)) return null;
  if (raw.length > 400_000) return null;
  return raw;
}

export async function saveInvoiceSettings(db: SupabaseClient, input: SaveInvoiceSettingsInput): Promise<{ ok: boolean; settings?: InvoiceSettings; error?: string }> {
  const slug = String(input.conferenceSlug ?? "*").trim() || "*";
  const supplier = { ...DEFAULT_SUPPLIER, ...input.supplier };
  const bank = { ...DEFAULT_BANK, ...input.bank };
  const row = {
    conference_slug: slug,
    supplier_name: String(supplier.name ?? "ScholarVault").trim() || "ScholarVault",
    supplier_address: String(supplier.address ?? "").trim() || null,
    supplier_gstin: String(supplier.gstin ?? "").trim().toUpperCase() || null,
    supplier_state: String(supplier.state ?? "").trim() || null,
    supplier_state_code: String(supplier.stateCode ?? "").trim() || null,
    supplier_pan: String(supplier.pan ?? "").trim().toUpperCase() || null,
    supplier_cin: String(supplier.cin ?? "").trim().toUpperCase() || null,
    supplier_email: String(supplier.email ?? "").trim() || null,
    supplier_phone: String(supplier.phone ?? "").trim() || null,
    bank_name: String(bank.bankName ?? "").trim() || null,
    bank_account_name: String(bank.accountName ?? "").trim() || null,
    bank_account_number: String(bank.accountNumber ?? "").trim() || null,
    bank_ifsc: String(bank.ifsc ?? "").trim().toUpperCase() || null,
    bank_upi: String(bank.upi ?? "").trim() || null,
    default_sac: String(input.defaultSac ?? "998596").trim() || "998596",
    default_tax_rate: Math.max(0, Math.min(50, Number(input.defaultTaxRate ?? 18))),
    terms: String(input.terms ?? "").trim() || null,
    refund_policy: String(input.refundPolicy ?? "").trim() || null,
    jurisdiction: String(input.jurisdiction ?? "").trim() || null,
    invoice_prefix: String(input.invoicePrefix ?? "INV").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4) || "INV",
    proforma_prefix: String(input.proformaPrefix ?? "PI").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4) || "PI",
    is_export: Boolean(input.isExport),
    lut_number: String(input.lutNumber ?? "").trim() || null,
    signature_data_url: toSignature(input.signatureDataUrl),
    signatory_name: String(input.signatoryName ?? "").trim() || null,
    updated_at: new Date().toISOString(),
  };
  const { data, error } = await db.from(SETTINGS_TABLE).upsert(row, { onConflict: "conference_slug" }).select().single();
  if (error) return { ok: false, error: error.message };
  return { ok: true, settings: toSettings(data as Record<string, unknown>) };
}

/** April to March, as GST numbers run. */
function financialYearShort(date = new Date()): string {
  const year = date.getFullYear();
  const start = date.getMonth() >= 3 ? year : year - 1;
  return String(start).slice(-2);
}

/** A serial number that fits Rule 46's sixteen characters. */
function invoiceNumber(prefix: string, slug: string, sequence: number): string {
  const cleanPrefix = prefix.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4) || "INV";
  const cleanSlug = slug.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4) || "SV";
  return `${cleanPrefix}-${cleanSlug}-${financialYearShort()}-${String(sequence).padStart(3, "0")}`.slice(0, 16);
}

export async function listInvoices(db: SupabaseClient, limit = 100): Promise<{ ok: boolean; invoices: Invoice[]; error?: string }> {
  const { data, error } = await db.from(INVOICE_TABLE).select("*").order("created_at", { ascending: false }).limit(Math.min(Math.max(limit, 1), 300));
  if (error) return { ok: false, invoices: [], error: error.message };
  return { ok: true, invoices: (data ?? []).map((r) => toInvoice(r as Record<string, unknown>)) };
}

export type CreateInvoiceInput = {
  quickpayTransactionId?: string;
  conferenceSlug?: string;
  documentType?: string;
  payerName?: string;
  payerEmail?: string;
  payerAddress?: string;
  payerGstin?: string;
  contactPerson?: string;
  payerPhone?: string;
  currency?: string;
  lineItems?: InvoiceLine[];
  taxRate?: number;
  notes?: string;
  dueInDays?: number | null;
  validInDays?: number | null;
  status?: string;
  placeOfSupply?: string;
  placeOfSupplyCode?: string;
  sacCode?: string;
  reverseCharge?: boolean;
  isExport?: boolean;
  lutNumber?: string;
  terms?: string;
  refundPolicy?: string;
  jurisdiction?: string;
};

const CURRENCIES = new Set(["INR", "USD", "EUR", "GBP", "AED", "SGD", "MYR"]);

async function taxSettings(db: SupabaseClient, slug?: string): Promise<{ok:true; settings:InvoiceSettings}|{ok:false;error:string;receiptOnly?:true}> {
  const fetchRow=async(slug:string)=>await db.from(SETTINGS_TABLE).select("*").eq("conference_slug",slug).maybeSingle();
  let out=await fetchRow(slug||"*");
  if(!out.error&&!out.data&&slug&&slug!=="*") out=await fetchRow("*");
  const row=out.data;
  const rate=Number(row?.default_tax_rate);
  if(out.error) return {ok:false,error:"Invoice settings unavailable."};
  if(!row||!String(row.supplier_name??"").trim()||!String(row.supplier_address??"").trim()||!/^[0-9]{2}[A-Z0-9]{13}$/.test(String(row.supplier_gstin??""))||!/^[0-9]{2}$/.test(String(row.supplier_state_code??""))||!String(row.supplier_gstin).startsWith(String(row.supplier_state_code))||!String(row.supplier_state??"").trim()||!/^\d{4,8}$/.test(String(row.default_sac??""))||row.default_tax_rate==null||!Number.isFinite(rate)||rate<=0||rate>50||row.is_export)
    return {ok:false,receiptOnly:true,error:"Complete the domestic GST supplier, SAC and tax rate in Money invoice settings before issuing a tax invoice."};
  return {ok:true,settings:toSettings(row)};
}
export function inclusiveAmounts(gross: number, rate: number) {
  const paise=Math.round(gross*100);
  const base=Math.round(paise*100/(100+rate));
  return {subtotal:base/100,taxAmount:(paise-base)/100,total:paise/100};
}
async function verifiedQuickPayInvoice(db: SupabaseClient, id:string):Promise<{ok:true;input:CreateInvoiceInput;settings:InvoiceSettings;gross:number}|{ok:false;error:string;receiptOnly?:true}> {
  const tx=await db.from("quickpay_transactions").select("*").eq("id",id).maybeSingle();
  if(tx.error||!tx.data) return {ok:false,error:"Verified QuickPay transaction not found."};
  const t=tx.data;
  const link=await db.from("quickpay_links").select("*").eq("id",t.link_id).maybeSingle();
  const l=link.data;
  if(link.error||!l||t.status!=="confirmed"||t.channel!==SAVED_QUICKPAY_CHANNEL||l.status!=="paid"||l.order_id!==t.order_id||!t.gateway_reference||!t.utr||t.utr!==t.gateway_reference||t.utr!==l.utr||!Number.isFinite(Number(t.amount))||Number(t.amount)<10||Math.round(Number(t.amount)*100)!==Math.round(Number(l.amount)*100))
    return {ok:false,error:"Payment has not been verified against its exact bank order."};
  const policy=invoicePolicy(l.invoice_policy);
  const billing=objectValue(t.billing_details);
  const place=String(billing.placeOfSupplyCode??"").trim(), gstin=String(billing.gstin??"").trim().toUpperCase();
  if(policy.mode!=="tax_invoice_inclusive"||billing.requestedInvoice!==true)
    return {ok:false,receiptOnly:true,error:"This payment does not request a tax invoice."};
  if(!String(billing.billingName??"").trim()||!String(billing.billingAddress??"").trim()||!/^\d{2}$/.test(place)||gstin&&(!/^[0-9]{2}[A-Z0-9]{13}$/.test(gstin)||!gstin.startsWith(place)))
    return {ok:false,receiptOnly:true,error:"Complete billing name, address and valid place of supply are required."};
  const configured=await taxSettings(db,policy.conferenceSlug);
  if(!configured.ok) return configured;
  const gross=Number(t.amount), amounts=inclusiveAmounts(gross,configured.settings.defaultTaxRate);
  return {ok:true,settings:configured.settings,gross,input:{
    conferenceSlug:policy.conferenceSlug,documentType:"tax_invoice",payerName:String(billing.billingName),payerAddress:String(billing.billingAddress),payerGstin:gstin,payerEmail:String(t.payer_email??""),payerPhone:String(t.payer_phone??""),currency:"INR",lineItems:[{label:String(l.title??t.purpose??"QuickPay payment"),qty:1,rate:amounts.subtotal}],taxRate:configured.settings.defaultTaxRate,placeOfSupplyCode:place,status:"paid",dueInDays:0,isExport:false,sacCode:configured.settings.defaultSac,notes:"Payment already received through QuickPay."
  }};
}

export async function createInvoice(
  db: SupabaseClient,
  input: CreateInvoiceInput,
  createdBy: string,
): Promise<{ ok: boolean; invoice?: Invoice; error?: string; receiptOnly?:true }> {
  const quickpayId=input.quickpayTransactionId;
  let verified:Awaited<ReturnType<typeof verifiedQuickPayInvoice>>|undefined;
  if(quickpayId) {
    const existing=await db.from(INVOICE_TABLE).select("*").eq("quickpay_transaction_id",quickpayId).maybeSingle();
    if(existing.error) return {ok:false,error:existing.error.message};
    if(existing.data) return {ok:true,invoice:toInvoice(existing.data)};
    verified=await verifiedQuickPayInvoice(db,quickpayId);
    if(!verified.ok) return verified;
    input=verified.input;
  }
  const payerName = String(input.payerName ?? "").trim();
  if (!payerName) return { ok: false, error: "Who is the invoice for?" };

  const items = (input.lineItems ?? []).filter((l) => String(l.label ?? "").trim() && Number(l.rate) > 0);
  if (!items.length) return { ok: false, error: "Add at least one line with a label and a rate." };

  const settingsOut = verified?.ok ? verified : await getInvoiceSettings(db, input.conferenceSlug);
  if (!settingsOut.ok) return { ok: false, error: settingsOut.error };
  const settings = settingsOut.settings;

  const documentType: InvoiceDocumentType = input.documentType === "proforma" ? "proforma" : "tax_invoice";
  const isExport = Boolean(input.isExport ?? settings.isExport);
  const subtotal = items.reduce((n, l) => n + Number(l.qty || 1) * Number(l.rate || 0), 0);
  const taxRate = isExport ? 0 : Math.max(0, Math.min(50, Number(input.taxRate ?? settings.defaultTaxRate)));
  const inclusive = verified?.ok ? inclusiveAmounts(verified.gross,taxRate) : null;
  const taxAmount = inclusive?.taxAmount ?? Math.round(subtotal * taxRate) / 100;
  const total = inclusive?.total ?? Math.round((subtotal + taxAmount) * 100) / 100;

  const supplierStateCode = String(settings.supplier.stateCode ?? "").trim();
  const placeCode = String(input.placeOfSupplyCode ?? supplierStateCode).trim();
  let taxMode: InvoiceTaxMode = "none";
  let cgstAmount = 0;
  let sgstAmount = 0;
  let igstAmount = 0;
  if (taxAmount > 0) {
    if (supplierStateCode && placeCode && supplierStateCode === placeCode) {
      taxMode = "cgst_sgst";
      cgstAmount = Math.round(taxAmount * 50) / 100;
      sgstAmount = Math.round((taxAmount-cgstAmount)*100)/100;
    } else {
      taxMode = "igst";
      igstAmount = taxAmount;
    }
  }

  const prefix = documentType === "proforma" ? settings.proformaPrefix : settings.invoicePrefix;
  const base = `${prefix.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4) || (documentType === "proforma" ? "PI" : "INV")}-${String(input.conferenceSlug ?? "SV").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4) || "SV"}-${financialYearShort()}-`;
  const { data: existing, error: numberError } = await db.from(INVOICE_TABLE).select("number").like("number", `${base}%`);
  if (numberError) return { ok: false, error: numberError.message };
  const maxSequence = (existing ?? []).reduce((max, row) => {
    const value = Number(String((row as { number: string }).number).slice(base.length));
    return Number.isFinite(value) ? Math.max(max, value) : max;
  }, 0);
  const number = invoiceNumber(prefix, String(input.conferenceSlug ?? "SV"), maxSequence + 1);

  const days = input.dueInDays === null || input.dueInDays === undefined ? 14 : Number(input.dueInDays);
  const dueAt = days > 0 ? new Date(Date.now() + days * 86_400_000).toISOString() : null;
  const validDays = input.validInDays === null || input.validInDays === undefined ? 15 : Number(input.validInDays);
  const validUntil = documentType === "proforma" && validDays > 0 ? new Date(Date.now() + validDays * 86_400_000).toISOString() : null;
  const currency = CURRENCIES.has(String(input.currency ?? "").toUpperCase()) ? String(input.currency).toUpperCase() : "INR";

  const { data, error } = await db
    .from(INVOICE_TABLE)
    .insert({
      number,
      ...(quickpayId ? {quickpay_transaction_id:quickpayId} : {}),
      conference_slug: String(input.conferenceSlug ?? "").trim() || null,
      document_type: documentType,
      payer_name: payerName,
      payer_email: String(input.payerEmail ?? "").trim() || null,
      payer_address: String(input.payerAddress ?? "").trim() || null,
      payer_gstin: String(input.payerGstin ?? "").trim().toUpperCase() || null,
      contact_person: String(input.contactPerson ?? "").trim() || null,
      payer_phone: String(input.payerPhone ?? "").trim() || null,
      currency,
      line_items: items.map((l) => ({ label: String(l.label).trim(), qty: Number(l.qty || 1), rate: Number(l.rate || 0) })),
      subtotal: Math.round(subtotal * 100) / 100,
      tax_rate: taxRate,
      tax_amount: taxAmount,
      total,
      notes: String(input.notes ?? "").trim() || null,
      due_at: dueAt,
      valid_until: validUntil,
      status: ["draft", "sent", "paid", "overdue"].includes(String(input.status)) ? String(input.status) : "draft",
      issued_at: new Date().toISOString(),
      created_by: createdBy,
      created_at: new Date().toISOString(),
      place_of_supply: String(input.placeOfSupply ?? "").trim() || null,
      place_of_supply_code: placeCode || null,
      sac_code: String(input.sacCode ?? settings.defaultSac ?? "").trim() || null,
      reverse_charge: Boolean(input.reverseCharge),
      tax_mode: taxMode,
      cgst_amount: cgstAmount,
      sgst_amount: sgstAmount,
      igst_amount: igstAmount,
      supplier_snapshot: settings.supplier,
      bank_snapshot: settings.bank,
      terms: String(input.terms ?? settings.terms ?? "").trim() || null,
      refund_policy: String(input.refundPolicy ?? settings.refundPolicy ?? "").trim() || null,
      jurisdiction: String(input.jurisdiction ?? settings.jurisdiction ?? "").trim() || null,
      is_export: isExport,
      lut_number: String(input.lutNumber ?? settings.lutNumber ?? "").trim() || null,
      signature_snapshot: settings.signatureDataUrl,
      signatory_name: settings.signatoryName,
    })
    .select()
    .single();
  if (error) {
    if(quickpayId && error.code==="23505") {
      const existing=await db.from(INVOICE_TABLE).select("*").eq("quickpay_transaction_id",quickpayId).maybeSingle();
      if(existing.data) return {ok:true,invoice:toInvoice(existing.data)};
      return {ok:false,error:"Invoice numbering conflict; retry after reconciliation."};
    }
    return {ok:false,error:error.message};
  }
  return { ok: true, invoice: toInvoice(data as Record<string, unknown>) };
}

export async function updateInvoiceStatus(db: SupabaseClient, id: string, status: string): Promise<{ ok: boolean; invoice?: Invoice; error?: string }> {
  if (!["draft", "sent", "paid", "overdue", "cancelled"].includes(status)) return { ok: false, error: "Unknown status." };
  const { data, error } = await db.from(INVOICE_TABLE).update({ status }).eq("id", id).select().single();
  if (error) return { ok: false, error: error.message };
  return { ok: true, invoice: toInvoice(data as Record<string, unknown>) };
}

/* ── Federal Bank Omniware: QuickPay checked against the bank (16 Dec 2026) ─────────────────────────────────────────
 * The bank is the source of truth for what was paid. Its payment-status service answers a date range (date_from,
 * date_to as YYYY-MM-DD, signed: SHA-512 of salt|values sorted by key, upper-case). For every QuickPay order
 * (SV-QP-…) the bank knows: a success we have as pending becomes confirmed; a failure we have as pending becomes
 * failed; a success we never recorded (paid straight through the bank) is added as confirmed. Nothing else changes. */
export type OmniwareEnv = { FEDERAL_OMNIWARE_API_KEY?: string; FEDERAL_OMNIWARE_SALT?: string; FEDERAL_OMNIWARE_STATUS_URL?: string };

type BankRow = { order_id?: string; amount?: string; response_code?: number; response_message?: string; payment_mode?: string; payment_datetime?: string; transaction_id?: string; customer_name?: string; customer_email?: string; customer_phone?: string };

async function omniwareSigned(params: Record<string, string>, salt: string) {
  let data = salt;
  for (const k of Object.keys(params).sort()) {
    const v = String(params[k]).trim();
    if (v) data += `|${v}`;
  }
  const digest = await crypto.subtle.digest("SHA-512", new TextEncoder().encode(data));
  return { ...params, hash: [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase() };
}

/** The bank's payments between two dates (YYYY-MM-DD), oldest included. */
export async function omniwarePayments(env: OmniwareEnv, from: string, to: string): Promise<{ ok: boolean; rows: BankRow[]; error?: string }> {
  const key = env.FEDERAL_OMNIWARE_API_KEY?.trim();
  const salt = env.FEDERAL_OMNIWARE_SALT?.trim();
  if (!key || !salt) return { ok: false, rows: [], error: "Federal Bank keys aren't set on this server." };
  const body = new URLSearchParams(await omniwareSigned({ api_key: key, date_from: from, date_to: to }, salt));
  const res = await fetch(env.FEDERAL_OMNIWARE_STATUS_URL || "https://pgbiz.omniware.in/v2/paymentstatus", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body,
  }).catch(() => null);
  const j = (await res?.json().catch(() => null)) as { data?: BankRow | BankRow[]; error?: { message?: string } } | null;
  if (!j) return { ok: false, rows: [], error: "Federal Bank didn't answer." };
  const rows = Array.isArray(j.data) ? j.data : j.data ? [j.data] : [];
  if (!rows.length && j.error?.message && !/no record|not found/i.test(j.error.message)) return { ok: false, rows: [], error: j.error.message };
  return { ok: true, rows };
}

/** IST "2026-11-03 17:41:32" → ISO. */
const istIso = (s?: string) => (s && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s) ? new Date(`${s.replace(" ", "T")}+05:30`).toISOString() : new Date().toISOString());

/** dry: report what would change, write nothing. */
export async function syncQuickPayWithBank(db: SupabaseClient, env: OmniwareEnv, dry = false): Promise<{ ok: boolean; added: number; confirmed: number; failed: number; checked: number; dry?: boolean; changes?: string[]; error?: string }> {
  const to = new Date();
  const from = new Date(to.getTime() - 365 * 86_400_000);
  const day = (d: Date) => d.toISOString().slice(0, 10);
  const bank = await omniwarePayments(env, day(from), day(to));
  if (!bank.ok) return { ok: false, added: 0, confirmed: 0, failed: 0, checked: 0, error: bank.error };
  const ours = bank.rows.filter((r) => String(r.order_id ?? "").startsWith("SV-QP-"));
  if (!ours.length) return { ok: true, added: 0, confirmed: 0, failed: 0, checked: 0 };
  // One order can appear more than once (a retry); a success wins.
  const byOrder = new Map<string, BankRow>();
  for (const r of ours) {
    const prev = byOrder.get(r.order_id!);
    if (!prev || r.response_code === 0) byOrder.set(r.order_id!, r);
  }
  const ids = [...byOrder.keys()];
  const have = await db.from("quickpay_transactions").select("order_id,status,channel").in("order_id", ids);
  if (have.error) return { ok: false, added: 0, confirmed: 0, failed: 0, checked: ids.length, error: have.error.message };
  const status = new Map((have.data ?? []).map((x) => [String(x.order_id), String(x.status)]));
  const savedOrders = new Set((have.data??[]).filter(x=>x.channel===SAVED_QUICKPAY_CHANNEL).map(x=>String(x.order_id)));
  let added = 0, confirmed = 0, failed = 0;
  const changes: string[] = [];
  const now = new Date().toISOString();
  for (const [orderId, r] of byOrder) {
    // The generic bank list does not validate saved-link amount, reference and callback identity.
    // Only the exact signed saved-link callback may transition these orders.
    if(savedOrders.has(orderId)) continue;
    const success = r.response_code === 0 || /^success$/i.test(String(r.response_message ?? ""));
    const fail = /^failed$/i.test(String(r.response_message ?? ""));
    const mine = status.get(orderId);
    if (mine === undefined) {
      if (!success || !(Number(r.amount) > 0)) continue;
      changes.push(`add ${orderId} ₹${r.amount} (${r.payment_datetime})`);
      if (dry) { added++; continue; }
      const ins = await db.from("quickpay_transactions").insert({
        order_id: orderId,
        amount: Number(r.amount),
        payer_name: (r.customer_name ?? "").trim() || "Scholar / Contributor",
        payer_email: r.customer_email ?? "",
        payer_phone: r.customer_phone ?? "",
        purpose: "QuickPay payment (from Federal Bank records)",
        channel: `${r.payment_mode ?? "Payment"} (Federal Bank Omniware)`,
        status: "confirmed",
        gateway_reference: r.transaction_id ?? "",
        created_at: istIso(r.payment_datetime),
        updated_at: now,
      });
      if (!ins.error) added++;
    } else if (mine === "pending" && success) {
      changes.push(`confirm ${orderId} ₹${r.amount}`);
      if (dry) { confirmed++; continue; }
      const up = await db.from("quickpay_transactions").update({ status: "confirmed", gateway_reference: r.transaction_id ?? "", updated_at: now }).eq("order_id", orderId).eq("status", "pending");
      if (!up.error) confirmed++;
    } else if (mine === "pending" && fail) {
      changes.push(`fail ${orderId} ₹${r.amount}`);
      if (dry) { failed++; continue; }
      const up = await db.from("quickpay_transactions").update({ status: "failed", failure_reason: `Federal Bank: ${r.response_message}`, updated_at: now }).eq("order_id", orderId).eq("status", "pending");
      if (!up.error) failed++;
    }
  }
  return { ok: true, added, confirmed, failed, checked: byOrder.size, dry, changes };
}
