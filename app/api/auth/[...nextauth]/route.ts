
import { handlers } from "@/auth";
import type { NextRequest } from "next/server";

function getOrigin(value: string | null) {
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

function logGoogleCallbackDiagnostics(request: NextRequest) {
  const cookieNames = request.cookies.getAll().map(({ name }) => name);
  const hasPkceCookie = cookieNames.some((name) =>
    name.includes("pkce.code_verifier"),
  );
  const hasStateCookie = cookieNames.some((name) => name.includes("state"));
  const requestOrigin = new URL(request.url).origin;
  const refererOrigin = getOrigin(request.headers.get("referer"));
  const configuredOrigin = getOrigin(
    process.env.AUTH_URL || process.env.NEXTAUTH_URL || null,
  );

  // Do not log cookie values, OAuth codes, state values, email addresses, or
  // full referrers. These booleans are enough to distinguish an expired flow,
  // a missing browser cookie, and a cross-origin callback.
  console.info("[AuthDiagnostic] google_callback_received", {
    cookieCount: cookieNames.length,
    hasPkceCookie,
    hasStateCookie,
    host: request.headers.get("host"),
    configuredOrigin,
    refererOrigin,
    requestOrigin,
    requestOriginMismatch: Boolean(
      configuredOrigin && configuredOrigin !== requestOrigin,
    ),
    userAgentFamily: /Mobile|Android|iPhone|iPad/i.test(
      request.headers.get("user-agent") || "",
    )
      ? "mobile"
      : "desktop",
  });
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  if (url.pathname.endsWith("/api/auth/callback/google")) {
    logGoogleCallbackDiagnostics(request);
  }

  if (
    url.pathname.endsWith("/api/auth/callback/google") &&
    url.searchParams.get("error") === "access_denied"
  ) {
    return Response.redirect(new URL("/auth/error?error=AccessDenied", url));
  }

  return handlers.GET(request);
}

export const { POST } = handlers;
