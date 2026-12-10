/**
 * Clerk, when a publishable key is set (.env.local: NEXT_PUBLIC_ or
 * VITE_CLERK_PUBLISHABLE_KEY). Without one, the app runs in preview mode:
 * sign-in is simulated and the sidebar says so.
 *
 * Local testing without sign-in: put VITE_SIGN_IN=off in
 * .env.development.local. It works only under `vite dev` (import.meta.env.DEV
 * is false in every build, so a deployed app always signs in).
 */
import type { ReactNode } from "react";
import { ClerkProvider } from "@clerk/react";
import { ClerkAuthDriver } from "@/auth/driver";

const KEY: string | undefined = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY ?? import.meta.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
/** Sign-in switched off on this computer (dev server only). */
export const LOCAL_NO_SIGN_IN = import.meta.env.DEV && import.meta.env.VITE_SIGN_IN === "off";
export const CLERK_ON = Boolean(KEY) && !LOCAL_NO_SIGN_IN;

export function AuthProvider({ children }: { children: ReactNode }) {
  if (!KEY || !CLERK_ON) return <>{children}</>;
  return (
    <ClerkProvider publishableKey={KEY} afterSignOutUrl="/sign-in" signInUrl="/sign-in" signUpUrl="/sign-in">
      <ClerkAuthDriver>{children}</ClerkAuthDriver>
    </ClerkProvider>
  );
}
