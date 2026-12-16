/**
 * Who is looking at a public conference page. Signed in through Clerk, we know
 * their name and email, so forms fill themselves and the email is locked to
 * the account. With sign-in off (local testing) a sample viewer stands in.
 */
import { useUser } from "@clerk/react";
import { Link, useLocation } from "@tanstack/react-router";
import { LogIn } from "lucide-react";
import { CLERK_ON } from "@/app/clerk";
import { usePreview } from "@/app/public/preview";
import { useDemo } from "@/app/demo";
import { useMe } from "@/app/api";

export type Viewer = { signedIn: boolean; name: string; first: string; email: string; sample: boolean };

const SAMPLE: Viewer = { signedIn: true, name: "Shyam R", first: "Shyam", email: "shyam@example.edu", sample: true };
const NOBODY: Viewer = { signedIn: false, name: "", first: "", email: "", sample: false };

export function useViewer(): Viewer {
  // CLERK_ON never changes while the app runs, so the hook order is stable.
  /* eslint-disable react-hooks/rules-of-hooks */
  if (!CLERK_ON) {
    // No sign-in (the creator's dev server): the sample person only with Demo data on; otherwise the real account
    // this computer reads (LOCAL_USER_ID through /api/me), or nobody.
    const preview = usePreview();
    const [demo] = useDemo();
    const me = useMe();
    if (preview.as === "guest") return NOBODY;
    if (demo) return SAMPLE;
    const name = me.data?.name ?? "";
    return name || me.data?.email ? { signedIn: true, name, first: name.split(" ")[0] ?? "", email: me.data?.email ?? "", sample: false } : NOBODY;
  }
  const { isSignedIn, user } = useUser();
  /* eslint-enable react-hooks/rules-of-hooks */
  if (!isSignedIn || !user) return NOBODY;
  const name = user.fullName || [user.firstName, user.lastName].filter(Boolean).join(" ") || user.username || "";
  return { signedIn: true, name, first: user.firstName ?? name.split(" ")[0] ?? "", email: user.primaryEmailAddress?.emailAddress ?? "", sample: false };
}

export function ViewerChip() {
  const v = useViewer();
  const here = useLocation().href;
  if (!v.signedIn)
    return (
      <Link to="/sign-in" onClick={() => sessionStorage.setItem("sv:after", here)} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line px-2.5 text-xs font-medium text-ink-2 hover:bg-sunken">
        <LogIn className="size-3.5" /> Sign in
      </Link>
    );
  const initials = v.name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return (
    <span className="inline-flex items-center gap-2 text-xs text-ink-2" title={v.sample ? "Sample viewer: sign-in is off locally" : v.email}>
      <span className="grid size-7 place-items-center rounded-full bg-brand-wash text-[11px] font-semibold text-brand-ink">{initials}</span>
      <span className="hidden max-w-[10rem] truncate sm:inline">{v.name}</span>
    </span>
  );
}

/** A paper in this edition that already lists the viewer's email as an author. */
export type AuthorMatch = { submission: string; title: string; role: string; addedBy: string };

export function useAuthorMatch(demo: boolean): AuthorMatch | null {
  const v = useViewer();
  if (!v.signedIn || !demo) return null;
  return { submission: "SV-ICDS-261128-4C2", title: "Edge caching for research data portals", role: "Co-author", addedBy: "the corresponding author" };
}
