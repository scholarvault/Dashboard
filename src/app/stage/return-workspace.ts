// Navigation context only: never a role or authorization grant.
const targets = {
  organize: { path: "/organize/stage", label: "Back to Organizer" },
  review: { path: "/review", label: "Back to Review" },
  research: { path: "/research", label: "Back to Research" },
} as const;
type Space = keyof typeof targets;
const known = (v: string|null|undefined): v is Space => v === "research" || v === "review" || v === "organize";
export function stageWorkspace(pathname: string): Space | null {
  const space=pathname.split("/")[1];
  return known(space)?space:null;
}
export function stageReturn(search: string, referrer: string, origin: string) {
  const from=new URLSearchParams(search).get("from");
  if(known(from))return targets[from];
  try {
    const url=new URL(referrer);
    const space=url.origin===origin?stageWorkspace(url.pathname):null;
    if(space)return targets[space];
  }catch{}
  return targets.research;
}
export function withStageWorkspace(path: string, pathname=location.pathname) {
  const from=stageWorkspace(pathname);
  if(!from)return path;
  const url=new URL(path,location.origin);
  if(url.origin!==location.origin||!/^\/meet\/[a-z0-9-]+$/i.test(url.pathname))return path;
  url.searchParams.set("from",from);
  return url.pathname+url.search;
}
