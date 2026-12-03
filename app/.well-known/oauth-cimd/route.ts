import { NextRequest, NextResponse } from "next/server";
import {
  getHfCimdClientId,
  getHfPublicOrigin,
  getHfRedirectUri,
} from "@/lib/huggingface-oauth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const origin = getHfPublicOrigin(request);
  return NextResponse.json(
    {
      // This must exactly match the URL passed to Hugging Face as client_id.
      // The application canonicalizes route URLs with a trailing slash.
      client_id: getHfCimdClientId(request),
      client_name: "AffinityStudio",
      redirect_uris: [getHfRedirectUri(request)],
      token_endpoint_auth_method: "none",
      logo_uri: `${origin}/android-chrome-512x512.png`,
      client_uri: origin,
      scope: "openid profile",
    },
    {
      headers: {
        "Cache-Control": "public, max-age=3600, s-maxage=3600",
      },
    },
  );
}
