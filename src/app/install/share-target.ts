/** Browser shares may arrive as a URL field or as a link embedded in prose. */
export function shareTarget(params: URLSearchParams) {
  const direct = params.get("url")?.trim();
  const text = [params.get("title"), params.get("text")].filter(Boolean).join("\n");
  const links = text.match(/https?:\/\/[^\s<>"“”]+/gi) ?? [];
  for (const raw of [direct, ...links]) {
    if (!raw) continue;
    let link = raw;
    if (raw !== direct) {
      link = link.replace(/[.,;:!?'"’\]}]+$/, "");
      const opens = link.split("(").length;
      let extra = link.split(")").length - opens;
      while (extra-- > 0 && link.endsWith(")")) link = link.slice(0, -1);
    }
    try {
      const url = new URL(link);
      if (!/^https?:$/.test(url.protocol) || url.username || url.password) continue;
      return "/research/venue?shared=1&url=" + encodeURIComponent(url.href);
    } catch { /* Try the next candidate. */ }
  }
  return "/research/ask?shared=" + encodeURIComponent(text);
}
