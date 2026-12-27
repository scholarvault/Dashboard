/** Resend over fetch, with the same send() shape and idempotency key the production code passes. */
type Send = { from: string; to: string[]; subject: string; html?: string; text?: string; replyTo?: string; reply_to?: string; attachments?: Array<{ filename: string; content: string }> };
export class Resend {
  constructor(private key?: string) {}
  emails = {
    send: async (msg: Send, opts?: { idempotencyKey?: string }) => {
      const key = this.key || (process.env.RESEND_API_KEY as string | undefined);
      if (!key) return { data: null, error: { message: "RESEND_API_KEY is not configured" } };
      // Only the new verified-document channel may send attachments here; legacy callers may supply
      // raw Buffer objects or obsolete tax documents, and retain their previous no-attachment behavior.
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(opts?.idempotencyKey ? { "Idempotency-Key": opts.idempotencyKey } : {}) },
        body: JSON.stringify({ from: msg.from, to: msg.to, subject: msg.subject, html: msg.html, text: msg.text, reply_to: msg.replyTo ?? msg.reply_to, attachments: opts?.idempotencyKey?.startsWith("quickpay-document-") ? msg.attachments : undefined }),
      });
      const json = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
      return res.ok ? { data: { id: json.id ?? null }, error: null } : { data: null, error: { message: json.message ?? `Resend ${res.status}` } };
    },
  };
}
