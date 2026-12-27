// Only plain public reads. Existing verification links and private guest sessions
// keep their original protected actions until their workflow is migrated.
export function publicLink(request: Request) {
  if (!["GET","HEAD"].includes(request.method)) return;
  const url = new URL(request.url);
  const paper = url.pathname.match(/^\/conference\/[\w-]+\/submission\/([A-Za-z0-9-]{6,60})\/?$/);
  if (paper && !url.search && !/(?:^|;\s*)sv_guest_session_/.test(request.headers.get("Cookie") || "")) {
    url.pathname = "/p/" + paper[1];
  } else if (/^\/conference\/svrias-2026\/replay\/?$/.test(url.pathname)) {
    url.pathname = "/conference/research-integrity-responsible-ai-summit-2026/replay";
  } else return;
  return new Response(null,{status:302,headers:{Location:url.href,"Cache-Control":"private, no-store",Vary:"Cookie"}});
}
