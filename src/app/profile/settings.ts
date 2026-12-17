/**
 * Profile choices kept on the account (17 Dec 2026; profile_settings, GET/POST /api/real/profile/settings):
 *   visibility  who sees each field: "everyone", "organizers" (the organizers you submit to) or "you"
 *   cover       the profile card's cover
 * Demo data on, or no sign-in: kept on this device instead, so the sample viewer works the same.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useDemo } from "@/app/demo";
import { usePost, useTokenGetter } from "@/app/api";

export type Seen = "everyone" | "organizers" | "you";
export type VisField = "title" | "department" | "institution" | "country" | "orcid" | "areas";
export type Cover = { kind: "contours" | "dots" | "waves" | "plain" | "photo"; tone?: string; image?: string };
export type ProfileSettings = { visibility: Partial<Record<VisField, Seen>>; cover: Cover | null };

/** What each field shows to before anyone changes it. */
export const DEFAULT_SEEN: Record<VisField, Seen> = { title: "everyone", department: "everyone", institution: "everyone", country: "organizers", orcid: "everyone", areas: "everyone" };
const LOCAL = "sv:profile-settings:v1";
const readLocal = (): ProfileSettings => {
  try {
    return JSON.parse(localStorage.getItem(LOCAL) ?? "null") ?? { visibility: {}, cover: null };
  } catch {
    return { visibility: {}, cover: null };
  }
};

export function useProfileSettings() {
  const [demo] = useDemo();
  const token = useTokenGetter();
  const post = usePost();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["profile-settings", demo],
    queryFn: async (): Promise<ProfileSettings> => {
      if (demo) return readLocal();
      const t = await token();
      const r = await fetch("/api/real/profile/settings", { headers: t ? { Authorization: `Bearer ${t}` } : {} });
      if (!r.ok) return readLocal();
      return (await r.json()) as ProfileSettings;
    },
    staleTime: 5 * 60_000,
  });
  const data = q.data ?? { visibility: {}, cover: null };
  const seen = (f: VisField): Seen => data.visibility[f] ?? DEFAULT_SEEN[f];
  const save = async (patch: { visibility?: Partial<Record<VisField, Seen>>; cover?: Cover | null }) => {
    const next: ProfileSettings = { visibility: { ...data.visibility, ...patch.visibility }, cover: patch.cover === undefined ? data.cover : patch.cover };
    qc.setQueryData(["profile-settings", demo], next); // shows at once
    if (demo) {
      try {
        localStorage.setItem(LOCAL, JSON.stringify(next));
      } catch {
        /* private mode */
      }
      return;
    }
    try {
      const saved = await post<ProfileSettings>("/real/profile/settings", patch);
      qc.setQueryData(["profile-settings", demo], saved);
    } catch (e) {
      qc.setQueryData(["profile-settings", demo], data); // put it back
      throw e;
    }
  };
  return { settings: data, seen, save, loading: q.isLoading };
}

/** The profile as the public sees it (Showcase, CV): fields set to organizers-only or only-you are left out. */
export function publicProfile<T extends Partial<Record<VisField, unknown>>>(p: T, seen: (f: VisField) => Seen): T {
  const out = { ...p } as Record<string, unknown>;
  for (const f of Object.keys(DEFAULT_SEEN) as VisField[]) if (seen(f) !== "everyone" && f in out) out[f] = Array.isArray(out[f]) ? [] : "";
  return out as T;
}
