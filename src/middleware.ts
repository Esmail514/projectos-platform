import { NextRequest, NextResponse } from "next/server";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const MAX_URL_LENGTH = 4096;
const MAX_API_BODY_BYTES = 2 * 1024 * 1024; // 2 MB default JSON/API guard
const MAX_UPLOAD_BODY_BYTES = 10 * 1024 * 1024; // 10 MB for file/image uploads

function isUploadPath(pathname: string) {
  return pathname.endsWith("/db-images") || pathname.endsWith("/file");
}

function requestHosts(req: NextRequest): Set<string> {
  const hosts = new Set<string>();
  const add = (raw: string | null) => {
    if (!raw) return;
    const first = raw.split(",")[0]?.trim().toLowerCase();
    if (first) hosts.add(first);
  };
  add(req.headers.get("host"));
  add(req.headers.get("x-forwarded-host"));
  add(req.nextUrl.host);
  const publicUrl = process.env.PROJECTOS_PUBLIC_URL?.trim();
  if (publicUrl) {
    try {
      hosts.add(new URL(publicUrl).host.toLowerCase());
    } catch {
      // Ignore invalid configured URL
    }
  }
  return hosts;
}

export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;

  if (pathname.length + search.length > MAX_URL_LENGTH) {
    return NextResponse.json({ error: "Request URI too long" }, { status: 414 });
  }

  if (pathname.startsWith("/api/")) {
    const method = req.method.toUpperCase();
    if (MUTATING_METHODS.has(method)) {
      const contentLength = Number(req.headers.get("content-length") ?? "0");
      const maxBytes = isUploadPath(pathname) ? MAX_UPLOAD_BODY_BYTES : MAX_API_BODY_BYTES;
      if (Number.isFinite(contentLength) && contentLength > maxBytes) {
        return NextResponse.json(
          { error: "Request payload too large" },
          { status: 413, headers: { "Cache-Control": "private, no-store" } },
        );
      }

      // CSRF protection for cookie-authenticated browser mutations.
      // Explicit API-key / Bearer callers (server-to-server) are exempt.
      const hasApiAuth =
        req.headers.has("x-api-key") ||
        req.headers.has("apikey") ||
        /^Bearer\s+\S+/i.test(req.headers.get("authorization") ?? "");
      const hasSessionCookie = req.cookies.has("projectos_session");

      if (hasSessionCookie && !hasApiAuth) {
        const fetchSite = req.headers.get("sec-fetch-site");
        if (fetchSite === "cross-site") {
          return NextResponse.json(
            { error: "Cross-site request blocked" },
            { status: 403, headers: { "Cache-Control": "private, no-store" } },
          );
        }
        const origin = req.headers.get("origin");
        if (origin) {
          let originHost = "";
          try {
            originHost = new URL(origin).host.toLowerCase();
          } catch {
            return NextResponse.json(
              { error: "Invalid request origin" },
              { status: 403, headers: { "Cache-Control": "private, no-store" } },
            );
          }
          if (!requestHosts(req).has(originHost)) {
            return NextResponse.json(
              { error: "Cross-origin request blocked" },
              { status: 403, headers: { "Cache-Control": "private, no-store" } },
            );
          }
        }
      }
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/api/:path*"],
};
