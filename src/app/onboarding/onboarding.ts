/**
 * First run, for a new researcher: the welcome (set up your profile), the tour of the
 * workspace, and the "Finish your profile" nudge for anyone who skipped or left gaps.
 *
 *   welcome   opens on the first visit to the Research workspace; done or skipped is kept
 *   tour      offered at the end of the welcome, and from Settings → Help any time
 *   nudge     on Home while the profile has gaps; "Later" hides it for three days
 *
 * Kept on this device (sample). With real data on: a column on production's user_profiles,
 * so it follows the account rather than the browser.
 */
import { useSyncExternalStore } from "react";
import { orcidOk, type Profile } from "@/app/profile/profile";

export type Onboarding = {
  welcome?: "done" | "skipped";
  tour?: "done" | "skipped";
  /** ISO time the nudge stays hidden until. */
  nudgeUntil?: string;
};

const KEY = "sv:onboarding:v1";
const listeners = new Set<() => void>();
let current: Onboarding = read();

function read(): Onboarding {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Onboarding) : {};
  } catch {
    return {};
  }
}

function write(next: Onboarding) {
  current = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* private mode: still works for this visit */
  }
  listeners.forEach((l) => l());
}

export const setOnboarding = (patch: Partial<Onboarding>) => write({ ...current, ...patch });

/** Back to a brand-new account: the welcome opens again on the next visit to Research. */
export function resetOnboarding() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* private mode */
  }
  current = {};
  listeners.forEach((l) => l());
}

export function useOnboarding(): Onboarding {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => current,
    () => current,
  );
}

/** Hides the nudge for three days. */
export const snoozeNudge = () => setOnboarding({ nudgeUntil: new Date(Date.now() + 3 * 86_400_000).toISOString() });

/* ── Opening the welcome and the tour from anywhere (menu, Settings, the nudge) ── */

type Opener = "welcome" | "tour";
const openers = new Set<(o: Opener) => void>();
export const onOpen = (fn: (o: Opener) => void) => (openers.add(fn), () => void openers.delete(fn));
export const openWelcome = () => openers.forEach((fn) => fn("welcome"));
export const startTour = () => openers.forEach((fn) => fn("tour"));

/* ── What a complete profile has: Profile strength and the nudge both read this ── */

export type ProfileTask = { id: string; title: string; description: string; done: boolean; field: string; action: string };

export function profileTasks(p: Profile, photo: string | null): ProfileTask[] {
  return [
    { id: "photo", title: "Add a photo", description: "People find you faster with a face beside your name.", done: Boolean(photo), field: "profile-photo", action: "Add photo" },
    { id: "role", title: "Your title and institution", description: "On your Showcase, CV and author line.", done: Boolean(p.title.trim() && p.institution.trim()), field: "profile-title", action: "Add" },
    { id: "orcid", title: "Your ORCID iD", description: "How OpenAlex and Crossref know your works.", done: orcidOk(p.orcid.trim()), field: "profile-orcid", action: "Add iD" },
    { id: "areas", title: "Research areas", description: "Three or more help organizers find you as a reviewer.", done: p.areas.length >= 3, field: "profile-areas", action: "Add areas" },
    { id: "positions", title: "Where you work", description: "At least one position.", done: p.positions.some((e) => e.role.trim()), field: "profile-positions", action: "Add" },
    { id: "degrees", title: "Your degrees", description: "At least one degree.", done: p.education.some((e) => e.role.trim()), field: "profile-degrees", action: "Add" },
  ];
}
