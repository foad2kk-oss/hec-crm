import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth/token";

const PUBLIC_PATHS = ["/login", "/api/auth/login", "/api/auth/logout"];

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isPublic = PUBLIC_PATHS.some((p) => pathname.startsWith(p));

  // Scheduled jobs (GitHub Actions) call the discovery route with a shared secret instead of a
  // user session. The route re-checks the secret itself; this only lets the request reach it.
  const cronSecret = process.env.CRON_SECRET;
  if (
    cronSecret &&
    pathname.startsWith("/api/leads/discover") &&
    request.headers.get("authorization") === `Bearer ${cronSecret}`
  ) {
    return NextResponse.next();
  }

  const user = await verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value);

  if (!user && !isPublic) {
    // API calls get a JSON 401 instead of an HTML redirect, so fetch() callers can handle it.
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  if (user && pathname === "/login") {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    // api/cron/* authenticates with CRON_SECRET inside the route instead of a user session.
    "/((?!_next/static|_next/image|favicon.ico|api/cron|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
