import { useCallback, useMemo } from "react";
import { useMutation, useMutationState, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/components/hairline/toast-stack";
import { useOrgApi, useRefreshOrg } from "./organizer";
import type { ScreenItem, ScreenVerdict } from "@/app/conference/ScreeningQueue";
import type { ProdSub } from "./abstracts";

type ScreeningWrite = { slug: string; item: ScreenItem; verdict: ScreenVerdict; reason: string };

/** Live writes belong to the query client, not the mounted screening row. The
 * explicit confirmation submits immediately; navigating away must never cancel a
 * timer or lose a confirmed editorial result. */
export function useScreeningDecision(slug: string | null) {
  const api = useOrgApi();
  const qc = useQueryClient();
  const refresh = useRefreshOrg();
  const key = useMemo(() => ["org-screening", slug] as const, [slug]);
  const pending = useMutationState<string | undefined>({
    filters: { mutationKey: key, exact: true, status: "pending" },
    select: (mutation) => (mutation.state.variables as ScreeningWrite | undefined)?.item.subId,
  });
  const saving = useMemo(() => new Set(pending.filter((id): id is string => Boolean(id))), [pending]);
  const { mutateAsync } = useMutation({
    mutationKey: key,
    retry: false,
    mutationFn: async ({ slug, item, verdict, reason }: ScreeningWrite) => {
      if (!slug || !item.subId) throw new Error("Open the conference and select a saved paper.");
      const result = await api<{ success?: boolean; screening_status?: string }>(
        `/conferences/organizer/${slug}/submissions`,
        { method: "PATCH", body: JSON.stringify({ submission_id: item.subId, action: "screening", status: verdict, reason }) },
      );
      if (result.success !== true || result.screening_status !== verdict) {
        throw new Error("The server did not confirm this screening result. Refresh the queue before retrying.");
      }
    },
    onSuccess: async (_result, { slug, item, verdict }) => {
      const submissionsKey = ["org-submissions", slug] as const;
      // Cancel a stale in-flight GET before updating the acknowledged state in
      // the cache. Do not change a record already moved by a newer server read.
      await qc.cancelQueries({ queryKey: submissionsKey, exact: true });
      qc.setQueryData<{ submissions: ProdSub[] }>(submissionsKey, (old) => old && ({
        ...old,
        submissions: old.submissions.map((s) => s.id === item.subId && s.screening_status === "pending"
          ? { ...s, screening_status: verdict }
          : s),
      }));
      refresh("org-submissions", "org-abstracts-extra", "org-reviewers");
      toast.success("Screening saved", { description: item.reference + " · Check email delivery in Screened." });
    },
    onError: (_error, { item }) => {
      // A write may have reached the server even if the network response was
      // lost. Refresh the authoritative status; never invent a successful row.
      refresh("org-submissions", "org-abstracts-extra");
      toast.error("Screening not confirmed", { description: item.reference + " · Check the queue before retrying." });
    },
  });
  const decide = useCallback(async (item: ScreenItem, verdict: ScreenVerdict, reason: string) => {
    // Synchronous cache guard also covers rapid clicks and route remounts
    // before React renders the disabled state.
    if (qc.getMutationCache().findAll({ mutationKey: key, exact: true, status: "pending" })
      .some((m) => (m.state.variables as ScreeningWrite | undefined)?.item.subId === item.subId)) {
      throw new Error("This paper is already being saved.");
    }
    if (!slug || !item.subId) throw new Error("Open the conference and select a saved paper.");
    await mutateAsync({ slug, item, verdict, reason });
  }, [key, mutateAsync, qc, slug]);
  return { decide, saving };
}
