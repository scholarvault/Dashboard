/**
 * Certificate corrections on real data, in the designed queue's own shape (CorrectionsQueue's `real` feed).
 *   GET/PATCH /api/conferences/organizer/:slug/credential-corrections   the queue; decline with a note
 *   POST      /api/conferences/organizer/:slug/credentials/:id/reissue  approve: the corrected PDF replaces the old one,
 *                                                                       the request closes, the holder is emailed
 */
import { useMemo } from "react";
import { useTokenGetter } from "@/app/api";
import type { RealCorrectionsFeed } from "@/app/flow/CorrectionsQueue";
import type { Correction } from "@/app/flow/store";
import type { Credential } from "@/app/public/records";
import { dateRange, MODE_LABEL, useCurrentConference } from "@/app/organizer/conferences";
import { useOrgApi, useOrgQuery, useRefreshOrg } from "./organizer";

type Req = { id: string; request_type: string; message: string; status: string; resolution_note: string | null; created_at: string; updated_at: string | null; resolved_at: string | null; credential: { id: string; credential_number: string; title: string; recipient_name: string; status: string } | null };

const TYPE: Record<string, string> = { correction: "Printed wrong", download_problem: "Won't download", certificate_problem: "Other problem" };

export function useRealCorrections(): RealCorrectionsFeed & { live: boolean } {
  const c = useCurrentConference();
  const q = useOrgQuery<{ requests: Req[] }>("org-corrections", (slug) => `/conferences/organizer/${slug}/credential-corrections`);
  const api = useOrgApi();
  const token = useTokenGetter();
  const refresh = useRefreshOrg();
  return useMemo(() => {
    const reqs = q.data?.requests ?? [];
    const byNumber = new Map(reqs.filter((r) => r.credential).map((r) => [r.credential!.credential_number, r]));
    const toCorrection = (r: Req): Correction => ({
      id: r.id,
      number: r.credential?.credential_number ?? "",
      recipient: r.credential?.recipient_name ?? "Recipient",
      at: r.created_at,
      items: [{ field: "other", now: "", should: r.message || TYPE[r.request_type] || "Something is wrong", label: TYPE[r.request_type] ?? "Other problem" }],
      why: TYPE[r.request_type] ?? "",
      status: r.status === "resolved" ? "approved" : r.status === "rejected" ? "declined" : "open",
      decidedAt: r.resolved_at ?? undefined,
      answer: r.resolution_note ?? undefined,
    });
    const credentialOf = (number: string): Credential | null => {
      const r = byNumber.get(number);
      if (!r?.credential) return null;
      return {
        number,
        status: r.credential.status === "revoked" ? "revoked" : r.credential.status === "superseded" ? "superseded" : "issued",
        kind: r.credential.title,
        recipient: r.credential.recipient_name,
        for: r.credential.title,
        edition: { name: c?.short ?? "", series: c?.seriesName ?? "", dates: c ? dateRange(c) : "", mode: c ? MODE_LABEL[c.mode] : "", organizer: c?.name ?? "" },
        issuedAt: "",
      } as Credential;
    };
    const slug = q.slug;
    return {
      live: Boolean(slug),
      loading: q.isLoading,
      open: reqs.filter((r) => r.credential && !["resolved", "rejected"].includes(r.status)).map(toCorrection),
      done: reqs.filter((r) => r.credential && ["resolved", "rejected"].includes(r.status)).map(toCorrection),
      credentialOf,
      approve: async (req, file) => {
        const r = reqs.find((x) => x.id === req.id);
        if (!slug || !r?.credential) throw new Error("That request has no certificate.");
        const form = new FormData();
        form.set("reason", (r.message || "Correction requested by the holder").slice(0, 1000).padEnd(5, "."));
        form.set("title", r.credential.title);
        form.set("certificate", file);
        const t = await token();
        const res = await fetch(`/api/conferences/organizer/${slug}/credentials/${r.credential.id}/reissue`, { method: "POST", body: form, headers: t ? { Authorization: `Bearer ${t}` } : {} });
        const out = (await res.json().catch(() => ({}))) as { error?: string; credential?: { credential_number: string } };
        if (!res.ok) throw new Error(out.error ?? `The server answered ${res.status}`);
        refresh("org-corrections", "org-credentials");
        return out.credential?.credential_number ?? "a new number";
      },
      decline: async (req, answer) => {
        if (!slug) throw new Error("Open a saved conference first.");
        await api(`/conferences/organizer/${slug}/credential-corrections`, { method: "PATCH", body: JSON.stringify({ request_id: req.id, status: "rejected", resolution_note: answer }) });
        refresh("org-corrections");
      },
    };
  }, [q.data, q.isLoading, q.slug, c, api, token, refresh]);
}
