/**
 * Your public page (17 Dec 2026): pick the address (app.scholarvault.in/<handle>), switch the page on or off, copy or
 * open it. Off by default: nobody sees anything until you switch it on. The page itself is src/app/public/PublicProfile.
 * Pieces: coss Switch and Button, Hairline CopyButton and toast, Lucide icons.
 */
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ExternalLink, Globe, Loader2 } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/hairline/copy-button";
import { toast } from "@/components/hairline/toast-stack";
import { usePost, useTokenGetter } from "@/app/api";
import { cn } from "@/lib/utils";

type Handle = { handle: string | null; published: boolean; suggested: string | null };

export function usePublicHandle() {
  const token = useTokenGetter();
  return useQuery({
    queryKey: ["public-handle"],
    queryFn: async (): Promise<Handle> => {
      const t = await token();
      const r = await fetch("/api/real/profile/handle", { headers: t ? { Authorization: `Bearer ${t}` } : {} });
      if (!r.ok) throw new Error(`The server answered ${r.status}`);
      return (await r.json()) as Handle;
    },
    staleTime: 5 * 60_000,
  });
}

export const publicUrl = (handle: string) => `${typeof location === "undefined" ? "" : location.origin}/${handle}`;

export function PublicPageCard() {
  const q = usePublicHandle();
  const post = usePost();
  const qc = useQueryClient();
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => setDraft(q.data?.handle ?? q.data?.suggested ?? ""), [q.data?.handle, q.data?.suggested]);
  const clean = draft.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+/, "").slice(0, 30);
  const changed = clean !== (q.data?.handle ?? "");
  const host = typeof location === "undefined" ? "" : location.host;

  const send = async (body: { handle?: string; published?: boolean }, done: string) => {
    setBusy(true);
    setErr(null);
    try {
      const r = await post<{ handle: string | null; published: boolean }>("/real/profile/handle", body);
      qc.setQueryData(["public-handle"], (old: Handle | undefined) => ({ suggested: old?.suggested ?? null, ...r }));
      toast.success(done);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "That didn't save.");
    } finally {
      setBusy(false);
    }
  };

  if (q.isLoading) return <div className="h-36 animate-pulse rounded-2xl border border-line bg-surface" aria-busy="true" />;
  if (q.error) return null; // Sign-in off without an account, or the server is away: nothing to set here.
  const live = Boolean(q.data?.published && q.data.handle);

  return (
    <section id="profile-public" className="rounded-2xl border border-line bg-surface p-4 shadow-card sm:p-5">
      <div className="flex items-start gap-3">
        <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl", live ? "bg-ok-wash text-ok" : "bg-sunken text-ink-3")}>
          <Globe className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold text-ink">Your public page</p>
          <p className="text-[12.5px] leading-relaxed text-ink-2">{live ? "On. Anyone with the link sees your profile: only the fields set to Everyone, your certificates and accepted papers." : "Off. Switch it on to share your profile, certificates and accepted papers at your own address."}</p>
        </div>
        <Switch checked={live} disabled={busy || (!q.data?.handle && !clean)} onCheckedChange={(on) => void send(on && changed ? { handle: clean, published: true } : { published: on }, on ? "Your public page is on" : "Your public page is off")} aria-label="Public page on" className="mt-1 shrink-0" />
      </div>

      <label className="mt-3 block text-[11.5px] font-medium text-ink-2" htmlFor="profile-handle">
        Your address
      </label>
      <div className={cn("mt-1 flex min-w-0 items-center rounded-xl border bg-paper focus-within:ring-2 focus-within:ring-ring/40", err ? "border-bad" : "border-line-strong")}>
        <span className="shrink-0 pl-3 text-[13px] text-ink-3">{host}/</span>
        <input
          id="profile-handle"
          value={draft}
          onChange={(e) => (setDraft(e.target.value), setErr(null))}
          onKeyDown={(e) => e.key === "Enter" && changed && clean.length >= 3 && void send({ handle: clean }, "Address saved")}
          placeholder="your-name"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className="min-w-0 flex-1 bg-transparent py-2.5 pr-2 text-[14px] text-ink outline-none pointer-coarse:text-base"
        />
        {changed && clean.length >= 3 && (
          <Button size="sm" className="mr-1.5" disabled={busy} onClick={() => void send({ handle: clean }, "Address saved")}>
            {busy ? <Loader2 className="animate-spin" /> : <Check />} Save
          </Button>
        )}
      </div>
      {err ? <p className="mt-1.5 text-[12px] text-bad">{err}</p> : <p className="mt-1.5 text-[11.5px] text-ink-3">Letters, numbers and dashes. You can change it later; the old link then stops working.</p>}

      {live && q.data?.handle && (
        <div className="mt-3 flex flex-wrap gap-2">
          <CopyButton text={publicUrl(q.data.handle)} label="Copy link" copiedLabel="Link copied" showLabel variant="outline" />
          <Button size="sm" variant="ghost" render={<a href={`/${q.data.handle}`} target="_blank" rel="noopener" />}>
            <ExternalLink /> Open
          </Button>
        </div>
      )}
    </section>
  );
}
