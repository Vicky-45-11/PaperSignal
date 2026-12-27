import { NextResponse, type NextRequest } from "next/server";

/** Route protection: authenticated areas require a session cookie. The API re-checks every request server-side. */
export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if ((pathname.startsWith("/app") || pathname.startsWith("/admin")) && !req.cookies.get("ps_session")) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/app/:path*", "/admin/:path*"] };
