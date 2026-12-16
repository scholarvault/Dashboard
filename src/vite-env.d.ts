/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_CLERK_PUBLISHABLE_KEY?: string;
  /** "off" skips sign-in, under `vite dev` only. */
  readonly VITE_SIGN_IN?: string;
  /** "on" reads real records through the Worker; off by default. */
  readonly VITE_REAL_DATA?: string;
  /** "on" answers the research chat from the Worker even when real data is off. */
  readonly VITE_CHAT_LIVE?: string;
  readonly NEXT_PUBLIC_APP_URL?: string;
  readonly NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?: string;
  readonly NEXT_PUBLIC_SUPABASE_URL?: string;
  readonly NEXT_PUBLIC_SUPABASE_ANON_KEY?: string;
}
