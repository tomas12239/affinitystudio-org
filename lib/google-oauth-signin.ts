"use client";

import { signIn } from "@/lib/draft-sign-in";

let googleOAuthStartInFlight = false;

/**
 * Starts at most one Google OAuth authorization request per page lifecycle.
 * Auth.js stores one PKCE verifier cookie, so concurrent starts can overwrite
 * the verifier needed by the callback that is already in progress.
 */
export function startGoogleOAuthSignIn(callbackUrl = "/") {
  if (googleOAuthStartInFlight) return null;

  googleOAuthStartInFlight = true;
  return signIn("google", { callbackUrl }).catch((error) => {
    // Navigation did not begin, so allow a deliberate retry on this page.
    googleOAuthStartInFlight = false;
    throw error;
  });
}
