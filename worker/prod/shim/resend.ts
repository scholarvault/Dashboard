/** Resend over fetch, with the same send() shape and idempotency key the production code passes. */
type Send = { from: string; to: string[]; subject: string; html?: string; text?: string; replyTo?: string; reply_to?: string; attachments?: Array<{ filename: string; content: string }> };
export class Resend {
  constructor(private key?: string) {}
  emails = {
    send: async (msg: Send, opts?: { idempotencyKey?: string; verifiedAcceptanceAttachment?: boolean }) => {
      const key = this.key || (process.env.RESEND_API_KEY as string | undefined);
      if (!key) return { data: null, error: { message: "RESEND_API_KEY is not configured" } };
      // Only verified document channels may send attachments; legacy callers retain no-attachment behavior.
      const allowed = opts?.idempotencyKey?.startsWith("quickpay-document-") ||
        (opts?.verifiedAcceptanceAttachment === true && opts.idempotencyKey?.startsWith("conference-outbox/") &&
          msg.attachments?.length === 1 && /^Acceptance_Letter_[A-Za-z0-9-]+\.pdf$/.test(msg.attachments[0].filename) &&
          msg.attachments[0].content.startsWith("JVBERi0"));
      if (opts?.verifiedAcceptanceAttachment && !allowed) return {data:null,error:{message:"Verified acceptance attachment unavailable"}};
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(opts?.idempotencyKey ? { "Idempotency-Key": opts.idempotencyKey } : {}) },
        body: JSON.stringify({ from: msg.from, to: msg.to, subject: msg.subject, html: msg.html, text: msg.text, reply_to: msg.replyTo ?? msg.reply_to, attachments: allowed ? msg.attachments : undefined }),
      });
      const json = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
      return res.ok ? { data: { id: json.id ?? null }, error: null } : { data: null, error: { message: json.message ?? `Resend ${res.status}` } };
    },
  };
}
