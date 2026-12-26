/**
 * What the sign-in card calls to actually sign someone in.
 *
 * The card (AuthCard.tsx) is our design; Clerk does the work underneath
 * through its custom-flow API (`useSignIn`, `useSignUp`, Core 3 signals):
 *  - email code: try sign-in first; if Clerk has no such account, the same
 *    code creates one (sign-up), and the card says so;
 *  - Google, ORCID, LinkedIn: Clerk's SSO redirect, back through /sso-callback.
 * Without a Clerk key the preview driver runs instead: nothing is sent, and
 * the card says "Preview".
 */
import { trackCompleted } from "@/lib/analytics";
import { createContext, useContext, useMemo, useRef, type ReactNode } from "react";
import { useSignIn, useSignUp } from "@clerk/react";

export type Provider = "google" | "orcid" | "linkedin";

export type AuthDriver = {
  live: boolean;
  sendCode: (email: string) => Promise<{ isNew?: boolean; error?: string }>;
  verifyCode: (code: string) => Promise<{ error?: string }>;
  oauth: (p: Provider, after: string) => Promise<{ error?: string }>;
};

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const PREVIEW: AuthDriver = {
  live: false,
  sendCode: async (email) => (await wait(500), { isNew: /new|first/i.test(email) }),
  verifyCode: async () => (await wait(600), {}),
  oauth: async () => (await wait(900), {}),
};

const Ctx = createContext<AuthDriver>(PREVIEW);
export const useAuthDriver = () => useContext(Ctx);

/** After signing in, where the card goes. Set by the route that shows it. */
const DoneCtx = createContext<(() => void) | null>(null);
export const SignedInHandler = DoneCtx.Provider;
export const useSignedInHandler = () => useContext(DoneCtx);

const STRATEGY = { google: "oauth_google", linkedin: "oauth_linkedin_oidc", orcid: "oauth_custom_orcid" } as const;

function message(e: unknown): string {
  const err = e as { errors?: { longMessage?: string; message?: string }[]; longMessage?: string; message?: string } | null;
  return err?.errors?.[0]?.longMessage ?? err?.errors?.[0]?.message ?? err?.longMessage ?? err?.message ?? "Something went wrong. Try again.";
}
function code(e: unknown): string | undefined {
  const err = e as { errors?: { code?: string }[]; code?: string } | null;
  return err?.errors?.[0]?.code ?? err?.code;
}

export function ClerkAuthDriver({ children }: { children: ReactNode }) {
  const { signIn } = useSignIn();
  const { signUp } = useSignUp();
  const mode = useRef<"in" | "up">("in");

  const driver = useMemo<AuthDriver>(
    () => ({
      live: true,
      async sendCode(email) {
        try { sessionStorage.removeItem("sv:google-start"); } catch {}
        const r = await signIn.emailCode.sendCode({ emailAddress: email });
        if (!r.error) {
          mode.current = "in";
          return { isNew: false };
        }
        if (code(r.error) !== "form_identifier_not_found") return { error: message(r.error) };
        const c = await signUp.create({ emailAddress: email });
        if (c.error) return { error: message(c.error) };
        const s = await signUp.verifications.sendEmailCode();
        if (s.error) return { error: message(s.error) };
        mode.current = "up";
        return { isNew: true };
      },
      async verifyCode(value) {
        if (mode.current === "in") {
          const v = await signIn.emailCode.verifyCode({ code: value });
          if (v.error) return { error: message(v.error) };
          const f = await signIn.finalize();
          return f.error ? { error: message(f.error) } : {};
        }
        const v = await signUp.verifications.verifyEmailCode({ code: value });
        if (v.error) return { error: message(v.error) };
        const signupId=signUp.id;
        const f = await signUp.finalize();
        if(!f.error&&signupId)void trackCompleted("sign_up",signupId,"email");
        return f.error ? { error: message(f.error) } : {};
      },
      async oauth(p, after) {
        sessionStorage.setItem("sv:after", after);
        try {
          if(p==="google")sessionStorage.setItem("sv:google-start",String(Date.now()));
          else sessionStorage.removeItem("sv:google-start");
        } catch {}
        const r = await signIn.sso({ strategy: STRATEGY[p], redirectUrl: after, redirectCallbackUrl: "/sso-callback" }).catch(()=>({error:true}));
        if(r.error){try{sessionStorage.removeItem("sv:google-start")}catch{} return {error:"Sign-in unavailable. Try another method or use an email code."}}
        return {};
      },
    }),
    [signIn, signUp],
  );
  return <Ctx.Provider value={driver}>{children}</Ctx.Provider>;
}
