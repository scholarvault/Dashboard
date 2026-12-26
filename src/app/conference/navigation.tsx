import { Link, useLocation } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { useViewer } from "./viewer";
import { useMe } from "@/app/api";
const destinations = {
  papers: { to: "/research/papers", label: "Papers and submissions" },
  conferences: { to: "/research/conferences", label: "My conferences" },
  home: { to: "/research", label: "Home" },
  review: { to: "/review", label: "Review workspace" },
  organizer: { to: "/organize", label: "Organizer workspace" },
} as const;
export type ConferenceOrigin = keyof typeof destinations;
export function readConferenceOrigin(search: string): ConferenceOrigin | undefined {
  const from = new URLSearchParams(search).get("from");
  return from && Object.hasOwn(destinations, from) ? from as ConferenceOrigin : undefined;
}
export function useConferenceOrigin() {
  const location = useLocation();
  // A saved/stale signed-in paper-registration URL may predate the new token.
  return readConferenceOrigin(location.searchStr) ?? (/^\/p\/[^/]+\/register\/?$/.test(location.pathname) ? "papers" : undefined);
}
export function conferenceSearch(from?: ConferenceOrigin) { return from ? { from } : {}; }
export function withConferenceOrigin(href: string, from?: ConferenceOrigin) {
  if (!from || !Object.hasOwn(destinations, from) || !/^\/(?:c|p)\/[a-z0-9_-]+(?:\/(?:submit|register))?(?:[?#]|$)/i.test(href)) return href;
  const url = new URL(href, "https://conference.invalid");
  if (url.origin !== "https://conference.invalid") return href;
  url.searchParams.set("from", from);
  return url.pathname + url.search + url.hash;
}
/** TanStack's route preloader needs pathname and search separated. */
export function conferenceLinkProps(href: string, from: ConferenceOrigin) {
  const tagged = withConferenceOrigin(href, from);
  if (!/^\/(?:c|p)\/[a-z0-9_-]+(?:\/(?:submit|register))?(?:[?#]|$)/i.test(tagged)) return { to: href };
  const url = new URL(tagged, "https://conference.invalid");
  return { to: url.pathname, search: Object.fromEntries(url.searchParams) as never, ...(url.hash ? { hash: url.hash.slice(1) } : {}) };
}
export function WorkspaceReturn() {
  const viewer = useViewer();
  const me = useMe();
  const from = useConferenceOrigin();
  if (!viewer.signedIn) return null;
  const origin = from === "review" && !me.data?.workspaces.reviewer || from === "organizer" && !me.data?.workspaces.organizer ? "home" : from ?? "home";
  const target = destinations[origin];
  return <nav aria-label="Back to workspace" className="border-t border-line/60"><div className="mx-auto flex max-w-6xl px-4 sm:px-6"><Link to={target.to as string} className="inline-flex min-h-10 items-center gap-2 text-xs font-medium text-ink-2 hover:text-ink"><ArrowLeft aria-hidden className="size-4 shrink-0"/>Back to {target.label}</Link></div></nav>;
}
