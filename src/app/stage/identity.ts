/**
 * Who is opening the stage, and how the page talks to the Worker.
 *
 * Signed in with Clerk: the name and photo shown here are the account's; the
 * Worker reads the same account to mint the token, so the page cannot claim
 * another name. Requests carry the Clerk session token.
 *
 * Local dev with sign-in off (VITE_SIGN_IN=off) has no account. A URL
 * parameter stands in for the person, on the dev server only:
 *   ?as=audience    someone who opened a shared link (Sample Attendee)
 *   ?as=speaker     an organizer who chose to join as a speaker
 *   ?as=guest-2     a different person who opened the link (not an organizer: waits to be let in)
 *   ?as=signed-out  shows the sign-in screen (its card is the preview: nothing is sent)
 *   (none)          an organizer, Shyam R, who joins as host
 */
import { useAuth, useUser } from "@clerk/react";
import { CLERK_ON } from "@/app/clerk";
import { useMe } from "@/app/api";
import { useDemo } from "@/app/demo";

export type StageIdentity = {
  loaded: boolean;
  signedIn: boolean;
  name: string;
  picture?: string;
  /** Dev only: the role to ask for, from ?as=. Signed in, the Worker decides. */
  devRole?: "speaker" | "audience";
  /** Dev only: another person's id, from ?as=guest-…; the Worker treats them as not an organizer. */
  devGuest?: string;
  post: <T>(path: string, body: unknown) => Promise<T>;
};

async function send<T>(path: string, body: unknown, token: string | null): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(json.error ?? `The server answered ${res.status}`);
  return json;
}

function useDevIdentity(): StageIdentity {
  const as = new URLSearchParams(location.search).get("as");
  const audience = as === "audience";
  const guest = as?.startsWith("guest") ? as : audience ? "guest-audience" : as === "speaker" ? "guest-speaker" : undefined;
  // Sign-in off on this machine: the account's real name with Demo data off, the sample one with it on.
  const [demo] = useDemo();
  const me = useMe();
  const own = demo ? "Shyam R" : me.data?.name || me.data?.email?.split("@")[0] || "You";
  return {
    loaded: true,
    signedIn: as !== "signed-out",
    name: audience ? "Sample Attendee" : guest ? `Sample Guest ${guest.replace(/\D/g, "") || 1}` : own,
    devGuest: guest,
    devRole: audience ? "audience" : as === "speaker" ? "speaker" : undefined,
    post: (path, body) => send(path, guest && body && typeof body === "object" ? {...body,devGuest:guest} : body, null),
  };
}

function useClerkIdentity(): StageIdentity {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const { user } = useUser();
  return {
    loaded: isLoaded,
    signedIn: Boolean(isSignedIn),
    name: user?.fullName || user?.username || "",
    picture: user?.hasImage ? user.imageUrl : undefined,
    post: async (path, body) => send(path, body, await getToken()),
  };
}

/** CLERK_ON never changes while the app runs, so which hook runs is fixed. */
export const useStageIdentity: () => StageIdentity = CLERK_ON ? useClerkIdentity : useDevIdentity;
