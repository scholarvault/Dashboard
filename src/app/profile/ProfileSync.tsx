/**
 * Connects the profile store to the account (GET/PUT /api/me/profile) when real data is on, so the Profile page,
 * certificates, CV and submission forms read and write the real profile. Mounted once in the workspace.
 */
import { useEffect } from "react";
import { useDemo } from "@/app/demo";
import { useMe, useTokenGetter } from "@/app/api";
import { connectProfile, type Profile } from "./profile";

export function useProfileSync() {
  const [demo] = useDemo();
  const me = useMe();
  const token = useTokenGetter();
  const live = me.live && Boolean(me.data) && !demo;
  useEffect(() => {
    if (!live) return;
    let alive = true;
    const auth = async () => {
      const t = await token();
      return t ? { Authorization: `Bearer ${t}` } : ({} as Record<string, string>);
    };
    void (async () => {
      const r = await fetch("/api/me/profile", { headers: await auth() });
      const j = (await r.json().catch(() => ({}))) as { profile?: Profile | null };
      if (!alive) return;
      connectProfile(j.profile ?? null, async (p) => {
        const res = await fetch("/api/me/profile", { method: "PUT", headers: { "Content-Type": "application/json", ...(await auth()) }, body: JSON.stringify({ profile: p }) });
        if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Your profile wasn't saved");
      });
    })();
    return () => {
      alive = false;
      connectProfile(null, null);
    };
  }, [live]); // eslint-disable-line react-hooks/exhaustive-deps
}
