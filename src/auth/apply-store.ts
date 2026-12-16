/**
 * Applications made on a sign-in page (12 Dec 2026). Applying needs an account, so the answers wait here (this tab
 * only) while the person signs in or creates one; the workspace then files them with POST /api/access/apply and
 * says so. Nothing is shown as "sent" before it is.
 */
import { useEffect, useRef } from "react";
import { toast } from "@/components/hairline/toast-stack";
import { usePost } from "@/app/api";

export type PendingApplication = { role: "reviewer" | "organizer"; fullName?: string; affiliation?: string; details: Record<string, unknown>; at: number };

const KEY = "sv:apply";

export function keepApplication(a: Omit<PendingApplication, "at">) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ ...a, at: Date.now() }));
  } catch {
    /* private mode: the person can apply again once signed in */
  }
}

function takeApplication(): PendingApplication | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const a = JSON.parse(raw) as PendingApplication;
    // A day is plenty to sign in; older answers are dropped rather than filed by surprise.
    if (Date.now() - a.at > 86_400_000) {
      sessionStorage.removeItem(KEY);
      return null;
    }
    return a;
  } catch {
    return null;
  }
}

/** Mounted in the signed-in workspace: files a waiting application once, then forgets it. */
export function useFilePendingApplication(signedIn: boolean) {
  const post = usePost();
  const done = useRef(false);
  useEffect(() => {
    if (!signedIn || done.current) return;
    const a = takeApplication();
    if (!a) return;
    done.current = true;
    void post<{ ok?: boolean; already?: boolean }>("/access/apply", { role: a.role, fullName: a.fullName, affiliation: a.affiliation, details: a.details })
      .then((r) => {
        sessionStorage.removeItem(KEY);
        const what = a.role === "reviewer" ? "reviewer" : "organizer";
        toast.success(r?.already ? `Your ${what} application is already with the editors` : `Your ${what} application is with the editors`, { description: "You'll get an email either way. Your researcher workspace works as usual meanwhile." });
      })
      .catch((e: unknown) => {
        done.current = false;
        toast.error(e instanceof Error ? e.message : "Your application couldn't be sent. It's kept; reload to try again.");
      });
  }, [signedIn, post]);
}
