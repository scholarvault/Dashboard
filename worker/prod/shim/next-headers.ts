import { scope } from "./context";

/** Cookies of this request (read), and cookies to set on the response (collected in scope). */
export async function cookies() {
  const s = scope();
  const jar = new Map<string, string>();
  for (const part of (s.request.headers.get("cookie") ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) jar.set(part.slice(0, i).trim(), decodeURIComponent(part.slice(i + 1).trim()));
  }
  return {
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => void s.cookies.set(name, value),
    delete: (name: string) => void s.cookies.set(name, ""),
  };
}
export async function headers() {
  return scope().request.headers;
}
