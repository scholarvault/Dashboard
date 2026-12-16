/**
 * Your profile: the one place the name on your certificates, your
 * affiliation, ORCID iD, research areas, positions and degrees live.
 * Academic CV, Showcase and the submission forms read from here.
 *
 * Sample, saved on this device. With real data on: production's
 * user_profiles table (and Clerk for the account email).
 */
import { useSyncExternalStore } from "react";

export type Entry = { id: string; role: string; place: string; from: string; to?: string };
export type Profile = {
  /** Exactly as it prints on certificates. */
  printName: string;
  title: string;
  institution: string;
  department: string;
  country: string;
  orcid: string;
  areas: string[];
  phone: string;
  positions: Entry[];
  education: Entry[];
};

export const SAMPLE_PROFILE: Profile = {
  printName: "Shyam R",
  title: "Assistant Professor",
  institution: "Sample Institute of Technology",
  department: "Computer Science",
  country: "India",
  orcid: "0000-0000-0000-0001",
  areas: ["Research data systems", "Digital libraries", "Scholarly communication"],
  phone: "",
  positions: [
    { id: "p1", role: "Assistant Professor, Computer Science", place: "Sample Institute of Technology", from: "2023" },
    { id: "p2", role: "Research Associate, Data Systems Lab", place: "Sample Institute of Technology", from: "2021", to: "2023" },
  ],
  education: [
    { id: "e1", role: "PhD, Computer Science", place: "Sample University", from: "2021" },
    { id: "e2", role: "MTech, Information Systems", place: "Sample University", from: "2016" },
  ],
};

const KEY = "sv:profile:v1";
const listeners = new Set<() => void>();
let current: Profile = read();
function read(): Profile {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...SAMPLE_PROFILE, ...JSON.parse(raw) } : SAMPLE_PROFILE;
  } catch {
    return SAMPLE_PROFILE;
  }
}

/**
 * With a real account (Demo data off) the profile lives in user_profiles: ProfileSync loads it and registers a saver,
 * so saveProfile writes to the account instead of this device (12 Dec 2026).
 */
let remoteSave: ((p: Profile) => Promise<void>) | null = null;
export function connectProfile(p: Profile | null, save: ((p: Profile) => Promise<void>) | null) {
  remoteSave = save;
  current = save ? (p ?? EMPTY_PROFILE) : read();
  listeners.forEach((l) => l());
}
export const EMPTY_PROFILE: Profile = { printName: "", title: "", institution: "", department: "", country: "", orcid: "", areas: [], phone: "", positions: [], education: [] };

export function saveProfile(p: Profile) {
  if (remoteSave) {
    current = p;
    listeners.forEach((l) => l());
    return remoteSave(p);
  }
  current = p;
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* private mode */
  }
  listeners.forEach((l) => l());
}
export function resetProfile() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* private mode */
  }
  current = SAMPLE_PROFILE;
  listeners.forEach((l) => l());
  setProfilePhoto(null);
}

/** True until someone saves a profile of their own: the fields show the sample person. */
export const isSampleProfile = (p: Profile) => p === SAMPLE_PROFILE;

export function useProfile(): Profile {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => current,
    () => SAMPLE_PROFILE,
  );
}

/* ── Photo: the cropped square, kept on this device (sample). With real data on it goes to Clerk. ── */

const PHOTO_KEY = "sv:profile-photo:v1";
const photoListeners = new Set<() => void>();
let photo: string | null = readPhoto();
function readPhoto() {
  try {
    return localStorage.getItem(PHOTO_KEY);
  } catch {
    return null;
  }
}
export function setProfilePhoto(url: string | null) {
  photo = url;
  try {
    if (url) localStorage.setItem(PHOTO_KEY, url);
    else localStorage.removeItem(PHOTO_KEY);
  } catch {
    /* private mode, or too big for this device's storage: it still shows until a reload */
  }
  photoListeners.forEach((l) => l());
}
export function useProfilePhoto(): string | null {
  return useSyncExternalStore(
    (l) => (photoListeners.add(l), () => photoListeners.delete(l)),
    () => photo,
    () => null,
  );
}
/** A cropped photo as a data URL, so it survives a reload on this device. */
export const blobToDataUrl = (b: Blob) =>
  new Promise<string>((ok, fail) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => fail(r.error);
    r.readAsDataURL(b);
  });

export const years = (e: Entry) => (e.to ? `${e.from}–${e.to}` : /PhD|MTech|MSc|BTech|BE|MA|BA|MPhil/.test(e.role) ? e.from : `${e.from}–`);

/** ORCID's own checksum (ISO 7064 11,2), so a typo is caught before it's saved. */
export function orcidOk(id: string) {
  const d = id.replace(/-/g, "");
  if (!/^\d{15}[\dX]$/.test(d)) return false;
  let total = 0;
  for (let i = 0; i < 15; i++) total = (total + Number(d[i])) * 2;
  const r = (12 - (total % 11)) % 11;
  return (r === 10 ? "X" : String(r)) === d[15];
}
