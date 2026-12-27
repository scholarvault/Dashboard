/**
 * Real papers into the designed pages (12 Dec 2026): GET /api/me/papers fills records.ts (the Paper list) and the
 * flow store (files, the committee's asks), so My papers, the paper page and the inbox show real data in their
 * designed UI. Sending a revision posts the file to POST /api/conferences/submissions/:id/revision.
 * GET /api/research/certificates fills records.ts's certificate list the same way.
 */
import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useDemo } from "@/app/demo";
import { useMe, useMyCertificates, useTokenGetter } from "@/app/api";
import { setRealCredentialList, setRealPaperList, type Paper } from "@/app/public/records";
import { setRealPapers, type PaperFlow } from "@/app/flow/store";

/** The committee's feedback as the designed checklist: one note per numbered point, or the whole text as one. */
function notesFrom(text: string | undefined) {
  const t = (text ?? "").trim();
  if (!t) return [{ id: "n1", text: "Make the changes the committee asked for in their email.", done: false, reply: "" }];
  const numbered = t.split(/\n\s*(?=\d+[.)]\s)/).map((x) => x.replace(/^\d+[.)]\s*/, "").trim()).filter(Boolean);
  // The screening form says "one change per line becomes their checklist": unnumbered lines are notes too.
  const lines = t.split(/\n+/).map((x) => x.replace(/^[-•*]\s*/, "").trim()).filter(Boolean);
  const parts = numbered.length > 1 ? numbered : lines;
  return (parts.length > 1 ? parts : [t]).map((x, i) => ({ id: `n${i + 1}`, text: x, done: false, reply: "" }));
}

export function usePapersSync() {
  const [demo] = useDemo();
  const me = useMe();
  const token = useTokenGetter();
  const qc = useQueryClient();
  const live = !demo && me.live && Boolean(me.data);
  const q = useQuery({
    queryKey: ["me-papers"],
    enabled: live,
    refetchInterval: 60_000,
    queryFn: async () => {
      const t = await token();
      const r = await fetch("/api/me/papers", { headers: t ? { Authorization: `Bearer ${t}` } : {} });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? String(r.status));
      return j as { papers: Paper[]; flows: Record<string, PaperFlow>; ids: Record<string, string> };
    },
  });
  useEffect(() => {
    if (!live || !q.data) return;
    const flows: Record<string, PaperFlow> = {};
    for (const p of q.data.papers) {
      const f = q.data.flows[p.reference];
      if (!f) continue;
      const changes = f.status === "changes";
      const asked = [...p.events].reverse().find((e) => e.kind === "screening" || e.kind === "decision");
      flows[p.reference] = {
        ...f,
        ...(changes ? { ask: { round: 1, at: asked?.at ?? p.submittedAt, due: (p.revisionDue ?? "").slice(0, 10) /* empty: no deadline was set; never invent one */, from: "The committee", notes: notesFrom(p.feedback) } } : {}),
        events: [],
      };
    }
    setRealPaperList(q.data.papers);
    setRealPapers(flows, q.data.ids, async (id, file, response, abstract) => {
      const f = new FormData();
      f.set("paper", file);
      f.set("response", response);
      if(abstract) f.set("abstract",abstract);
      const t = await token();
      const r = await fetch(`/api/conferences/submissions/${id}/revision`, { method: "POST", body: f, headers: t ? { Authorization: `Bearer ${t}` } : {} });
      const j = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) throw new Error(j.error ?? `The server answered ${r.status}`);
      void qc.invalidateQueries({queryKey:["real-researcher","overview"]});
      setTimeout(() => void qc.invalidateQueries({ queryKey: ["me-papers"] }), 1500);
      void qc.invalidateQueries({ queryKey: ["me-notifications"] });
    });
  }, [live, q.data]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (live) return;
    setRealPaperList(null);
    setRealPapers(null);
  }, [live]);
  // Real certificates too, so every page that lists them (CV, My conferences, Showcase, Numbers) reads the same list.
  const certs = useMyCertificates();
  useEffect(() => {
    setRealCredentialList(demo ? null : (certs.data?.items ?? null));
  }, [demo, certs.data]);
  return { loading: live && q.isLoading, papers: live ? q.data?.papers ?? [] : [] };
}
