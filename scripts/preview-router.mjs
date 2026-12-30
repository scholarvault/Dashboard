const host = "preview.app.scholarvault.in";
const alias = "preview-dashboard.thescholarvault.workers.dev";

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.hostname !== host) return new Response("Not found", {status: 404});
    if (url.protocol !== "https:") {
      url.protocol = "https:";
      return Response.redirect(url.href, 308);
    }
    url.host = alias;
    const upstream = new Request(url, request);
    upstream.headers.delete("host");
    upstream.headers.set("X-ScholarVault-Preview", host);
    const result = await fetch(upstream, {redirect: "manual"});
    if (result.status === 101) return result;
    const response = new Response(result.body, result);
    const location = response.headers.get("location");
    if (location) {
      const target = new URL(location, url);
      if (target.hostname === alias) {
        target.hostname = host;
        response.headers.set("location", target.href);
      }
    }
    if (response.headers.get("content-type")?.includes("text/html")) {
      response.headers.set("Cache-Control", "private, no-store");
    }
    return response;
  }
};
