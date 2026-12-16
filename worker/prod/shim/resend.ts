/** Resend over fetch, with the same send() shape and idempotency key the production code passes. */
type Send = { from: string; to: string[]; subject: string; html?: string; text?: string; replyTo?: string; reply_to?: string };
export class Resend {
  constructor(private key?: string) {}
  emails = {
    send: async (msg: Send, opts?: { idempotencyKey?: string }) => {
      const key = this.key || (process.env.RESEND_API_KEY as string | undefined);
      if (!key) return { data: null, error: { message: "RESEND_API_KEY is not configured" } };
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(opts?.idempotencyKey ? { "Idempotency-Key": opts.idempotencyKey } : {}) },
        body: JSON.stringify({ from: msg.from, to: msg.to, subject: msg.subject, html: msg.html, text: msg.text, reply_to: msg.replyTo ?? msg.reply_to }),
      });
      const json = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
      return res.ok ? { data: { id: json.id ?? null }, error: null } : { data: null, error: { message: json.message ?? `Resend ${res.status}` } };
    },
  };
}
