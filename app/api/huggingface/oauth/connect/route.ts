import { NextRequest, NextResponse } from "next/server";
import {
  createPkceChallenge,
  getHfClientId,
  getHfRedirectUri,
  isHfOAuthConfigured,
  randomBase64Url,
  setOAuthStateCookie,
} from "@/lib/huggingface-oauth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!isHfOAuthConfigured()) {
    return NextResponse.json(
      { error: "hf_oauth_not_configured" },
      { status: 503 },
    );
  }

  const state = randomBase64Url();
  const codeVerifier = randomBase64Url(64);
  const authorizationUrl = new URL("https://huggingface.co/oauth/authorize");
  authorizationUrl.searchParams.set("client_id", getHfClientId(request));
  authorizationUrl.searchParams.set("redirect_uri", getHfRedirectUri(request));
  authorizationUrl.searchParams.set("response_type", "code");
  authorizationUrl.searchParams.set("scope", "openid profile");
  authorizationUrl.searchParams.set("state", state);
  authorizationUrl.searchParams.set(
    "code_challenge",
    await createPkceChallenge(codeVerifier),
  );
  authorizationUrl.searchParams.set("code_challenge_method", "S256");

  const response = NextResponse.redirect(authorizationUrl);
  await setOAuthStateCookie(request, response, {
    state,
    codeVerifier,
    createdAt: Date.now(),
  });
  return response;
}
