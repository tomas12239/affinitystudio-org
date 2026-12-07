import { NextRequest, NextResponse } from "next/server";
import {
  extractSupportedLocale,
  isGoneLegacyPath,
  isPhaseOnePublicPath,
} from "./lib/phase-one-routes";

function applyNoIndex(response: NextResponse, value = "noindex, nofollow") {
  response.headers.set("X-Robots-Tag", value);
  return response;
}

export default function middleware(request: NextRequest) {
  // Never re-process an internally rewritten request
  if (request.headers.get("x-affinity-rewritten") === "1") {
    return NextResponse.next();
  }

  const host = (
    request.headers.get("x-forwarded-host") ||
    request.headers.get("host") ||
    request.nextUrl.hostname ||
    ""
  )
    .toLowerCase()
    .split(":")[0];

  // Canonical apex -> www 301 permanent redirect
  if (host === "affinitystudio.org") {
    const target = new URL(request.url);
    target.protocol = "https:";
    target.hostname = "www.affinitystudio.org";
    target.port = "";
    return NextResponse.redirect(target, 301);
  }

  const pathname = request.nextUrl.pathname;
  const isPreviewWorkersHost = host.endsWith(".workers.dev");

  // Hard 410 Gone for removed legacy routes and unpublished locale prefixes
  if (isGoneLegacyPath(pathname)) {
    return new NextResponse("Gone", {
      status: 410,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "X-Robots-Tag": "noindex, nofollow",
        "Cache-Control": "public, max-age=3600",
      },
    });
  }

  // Canonicalize explicit /en or /en/... to clean unprefixed English URLs
  if (pathname === "/en" || pathname === "/en/" || pathname.startsWith("/en/")) {
    const target = new URL(request.url);
    const stripped = pathname.replace(/^\/en(?=\/|$)/, "") || "/";
    target.pathname = stripped.endsWith("/") ? stripped : `${stripped}/`;
    return NextResponse.redirect(target, 301);
  }

  // Published non-English locale prefix (e.g. /fr/..., /de/..., /ar/...)
  // NEVER auto-redirect root "/" based on Accept-Language or cookies!
  const matchedLocale = extractSupportedLocale(pathname);
  if (matchedLocale && matchedLocale !== "en") {
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("x-next-intl-locale", matchedLocale);

    const response = NextResponse.next({
      request: { headers: requestHeaders },
    });
    response.cookies.set("NEXT_LOCALE", matchedLocale, {
      path: "/",
      sameSite: "lax",
    });

    if (isPreviewWorkersHost) {
      return applyNoIndex(response, "noindex, nofollow");
    }

    return isPhaseOnePublicPath(pathname)
      ? response
      : applyNoIndex(response, "noindex, follow");
  }

  // Rewrite clean English URLs to internal /en/... segment with trailingSlash preserved
  const rewriteUrl = request.nextUrl.clone();
  const normalized = pathname.endsWith("/") ? pathname : `${pathname}/`;
  rewriteUrl.pathname = `/en${normalized}`;

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-next-intl-locale", "en");
  requestHeaders.set("x-affinity-rewritten", "1");

  const response = NextResponse.rewrite(rewriteUrl, {
    request: { headers: requestHeaders },
  });
  response.cookies.set("NEXT_LOCALE", "en", { path: "/", sameSite: "lax" });

  if (isPreviewWorkersHost) {
    return applyNoIndex(response, "noindex, nofollow");
  }

  return isPhaseOnePublicPath(pathname)
    ? response
    : applyNoIndex(response, "noindex, follow");
}

export const config = {
  matcher: [
    "/",
    "/(en|fr|de|es|pt|it|nl|pl|sv|da|tr|ru|ja|ko|ar)/:path*",
    "/((?!llms\\.txt|llms-full\\.txt|robots\\.txt|sitemap\\.xml|api/|_i18n/|_next|_vercel|.*\\..*).*)",
  ],
};
