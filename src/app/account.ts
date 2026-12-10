/**
 * Account actions that go to Clerk. Clerk's browser object (window.Clerk) exists only when
 * sign-in is on, so these work without a hook and say so plainly in preview mode.
 */
import { toast } from "@/components/hairline/toast-stack";
import { CLERK_ON } from "./clerk";

type ClerkLike = { signOut: (o?: { redirectUrl?: string }) => Promise<void>; openUserProfile: () => void; loaded?: boolean };
const clerk = () => (CLERK_ON ? ((window as unknown as { Clerk?: ClerkLike }).Clerk ?? null) : null);

/** Whether sign-in is on here (false in preview mode and with VITE_SIGN_IN=off). */
export const accountsOn = () => Boolean(clerk());

export function signOut() {
  const c = clerk();
  if (!c) return void toast("Preview mode", { description: "Sign-in is off here, so there's no account to sign out of." });
  void c.signOut({ redirectUrl: "/sign-in" });
}

/** Clerk's own window for email, password, connected sign-ins, sessions and deleting the account. */
export function openAccount() {
  const c = clerk();
  if (!c) return void toast("Preview mode", { description: "Sign-in is off here. With an account, this opens your email, password and sessions." });
  c.openUserProfile();
}
