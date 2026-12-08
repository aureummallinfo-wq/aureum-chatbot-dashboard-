import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jwtVerify } from "jose";

const publicPaths = ["/login", "/register", "/invite/", "/api/widget", "/api/webhooks", "/api/health"];
const publicAssets = new Set([
  "/widget.js",
  "/brand/aureum-mark-512.webp",
  "/brand/aureum-mark-4096.webp",
]);
const encodedKey = new TextEncoder().encode(process.env.AUTH_SECRET);
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function verifyCsrfOrigin(request: NextRequest): boolean {
  if (SAFE_METHODS.has(request.method)) return true;
  const { pathname } = request.nextUrl;
  if (pathname.startsWith("/api/widget") || pathname.startsWith("/api/webhooks")) return true;

  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite === "same-origin" || fetchSite === "none") return true;
  if (origin && host) {
    try { return new URL(origin).host === host; } catch { return false; }
  }
  return !origin;
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (!verifyCsrfOrigin(request)) {
    return new NextResponse("Forbidden", { status: 403 });
  }

  if (publicAssets.has(pathname) || publicPaths.some((p) => pathname.startsWith(p))) {
    return NextResponse.next();
  }

  const session = request.cookies.get("session")?.value;
  if (!session) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  try {
    await jwtVerify(session, encodedKey, { algorithms: ["HS256"] });
    return NextResponse.next();
  } catch {
    const response = NextResponse.redirect(new URL("/login", request.url));
    response.cookies.delete("session");
    return response;
  }
}

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt).*)",
  ],
};


