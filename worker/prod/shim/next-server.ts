/** The parts of next/server the ported routes use: NextResponse.json/redirect, new NextResponse, NextRequest. */
export class NextResponse extends Response {
  static json(body: unknown, init?: ResponseInit) {
    const headers = new Headers(init?.headers);
    if (!headers.has("content-type")) headers.set("content-type", "application/json");
    return new NextResponse(JSON.stringify(body), { ...init, headers });
  }
  static redirect(url: string | URL, status = 307) {
    return new NextResponse(null, { status, headers: { location: String(url) } });
  }
  static next() {
    return new NextResponse(null, { status: 200 });
  }
}
export type NextRequest = Request & { nextUrl: URL };
/** Production imports NextRequest alongside values; this bundler needs a value under the name too. */
export const NextRequest = Request;
