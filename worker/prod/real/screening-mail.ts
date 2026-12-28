export type MailDelivery = "queued" | "sent" | "delivered" | "bounced" | "failed" | "complained" | "unknown";
export type ScreeningStatus = "passed" | "revision_required" | "failed";
export type MailSummary = { template: string; to: string; delivery: MailDelivery; at: string; failureStage?: "before-provider" | "provider" };

type Outbox = {
  template_key: string;
  recipient_email: string;
  status: string;
  template_data?: unknown;
  provider_message_id?: string | null;
  created_at: string;
  sent_at?: string | null;
};

/** An outbox failure is not a bounce. Only provider events establish a bounce
 * or complaint; a failure before obtaining a provider ID never proves either. */
export function summarizeMail(row: Outbox, events: readonly string[]): MailSummary {
  const delivery: MailDelivery = events.includes("email.bounced") ? "bounced"
    : events.includes("email.complained") ? "complained"
    : events.includes("email.delivered") ? "delivered"
    : row.status === "failed" ? "failed"
    : row.status === "sent" ? "sent"
    : ["pending", "queued", "processing", "retry"].includes(row.status) ? "queued"
    : "unknown";
  return {
    template: row.template_key,
    to: row.recipient_email,
    delivery,
    at: row.sent_at ?? row.created_at,
    ...(delivery === "failed" ? { failureStage: row.provider_message_id ? "provider" as const : "before-provider" as const } : {}),
  };
}

/** The same revision_requested template is also used for editorial decisions.
 * Match the screening state in the payload, not the latest email for the paper. */
export function screeningStatusForMail(row: Outbox): ScreeningStatus | undefined {
  const status = (row.template_data as { status?: unknown } | null)?.status;
  if (row.template_key === "submission_screening" && (status === "passed" || status === "failed")) return status;
  if (row.template_key === "revision_requested" && status === "revision_required") return status;
  return undefined;
}
