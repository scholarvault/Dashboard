/**
 * An invite waiting to be applied (16 Dec 2026). The invite link (/i/SV-XXXX) keeps the code on this device; once
 * the person is signed in, it's applied for them (POST /api/referral/apply) and forgotten, so they never type it.
 * The server decides whether it counts: within 14 days of creating the account, once, never your own code.
 */
import { useEffect, useRef } from "react";
import { toast } from "@/components/hairline/toast-stack";
import { useTokenGetter } from "@/app/api";

const KEY = "sv:invite:v1";
/** A code picked up from a link is kept for 30 days at most. */
const KEEP = 30 * 86_400_000;
export const INVITE_RE = /^SV-[A-Z0-9]{4,16}$/;

export function savePendingInvite(code: string, inviter: string | null) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ code: code.toUpperCase(), inviter, at: Date.now() }));
  } catch {
    /* private mode: the code box on the Invite page still works */
  }
}

export function readPendingInvite(): { code: string; inviter: string | null } | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as { code?: string; inviter?: string | null; at?: number } | null;
    if (!v?.code || !INVITE_RE.test(v.code) || !v.at || Date.now() - v.at > KEEP) return null;
    return { code: v.code, inviter: v.inviter ?? null };
  } catch {
    return null;
  }
}

export function clearPendingInvite() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* nothing to clear */
  }
}

/** Signed in with a pending invite: apply it once, say what happened, forget it. */
export function useApplyPendingInvite(signedIn: boolean) {
  const token = useTokenGetter();
  const done = useRef(false);
  useEffect(() => {
    if (!signedIn || done.current) return;
    const p = readPendingInvite();
    if (!p) return;
    done.current = true;
    void (async () => {
      const t = await token();
      const r = await fetch("/api/referral/apply", { method: "POST", headers: { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) }, body: JSON.stringify({ code: p.code }) }).catch(() => null);
      const j = (await r?.json().catch(() => ({}))) as { error?: string; code?: string };
      if (!r) return; // offline: try again next time
      clearPendingInvite();
      const who = p.inviter ? `${p.inviter}'s invite` : "Your invite";
      if (r.ok) toast.success(`${who} is applied`, { description: "You both get 50 credits once you've verified your email and sent your first conference paper." });
      else if (j.code === "window_closed") toast(`${who} couldn't be applied`, { description: "Invites are for new accounts: they work within 14 days of joining." });
      else toast(`${who} couldn't be applied`, { description: j.error ?? "The code didn't work." });
    })();
  }, [signedIn]); // eslint-disable-line react-hooks/exhaustive-deps
}
