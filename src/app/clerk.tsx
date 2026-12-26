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
import { ClerkProvider, useUser } from "@clerk/react";
import { setProfilePhoto, useProfilePhoto } from "@/app/profile/profile";
import { ClerkAuthDriver } from "@/auth/driver";

import { APP_HOST, APP_CLERK_PUBLIC } from "../production-host";
const KEY: string | undefined = typeof window !== "undefined" && window.location.hostname === APP_HOST
  ? APP_CLERK_PUBLIC
  : import.meta.env.VITE_CLERK_PUBLISHABLE_KEY ?? import.meta.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
/** The page is served from this computer, so the Worker's localhost trust applies. */
const HOST = typeof window === "undefined" ? "" : window.location.hostname;
const LOCAL_HOST = HOST === "localhost" || HOST === "127.0.0.1" || HOST === "::1" || HOST === "[::1]";
/** Sign-in switched off on this computer (dev server or a local preview). */
export const LOCAL_NO_SIGN_IN = LOCAL_HOST && import.meta.env.VITE_SIGN_IN === "off";
export const CLERK_ON = Boolean(KEY) && !LOCAL_NO_SIGN_IN;

export function AuthProvider({ children }: { children: ReactNode }) {
  if (!KEY || !CLERK_ON) return <>{children}</>;
  return (
    <ClerkProvider publishableKey={KEY} afterSignOutUrl="/sign-in" signInUrl="/sign-in" signUpUrl="/sign-in">
      <ClerkAuthDriver>{children}</ClerkAuthDriver>
    </ClerkProvider>
  );
}

/**
 * The profile photo (16 Dec 2026). With sign-in on, it lives on the account (Clerk): what you upload in Profile, or
 * the photo your sign-in provider gave (Google), so it follows you to every device. This device keeps a copy, which
 * is all there is with sign-in off. Shown: the account's photo, else this device's, else initials.
 */
export function usePhoto(): { url: string | null; save: (blob: Blob | null, dataUrl: string | null) => Promise<void> } {
  const device = useProfilePhoto();
  if (!CLERK_ON) return { url: device, save: async (_b, url) => setProfilePhoto(url) };
  // CLERK_ON never changes while the app runs, so the hook order is stable.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const { user } = useUser();
  return {
    url: (user?.hasImage ? user.imageUrl : null) ?? device,
    save: async (blob, url) => {
      setProfilePhoto(url);
      if (user) await user.setProfileImage({ file: blob });
    },
  };
}
