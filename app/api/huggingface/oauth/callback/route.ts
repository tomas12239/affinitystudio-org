import { NextRequest, NextResponse } from "next/server";
import {
  clearOAuthStateCookie,
  createHfSession,
  exchangeHfAuthorizationCode,
  readOAuthState,
  setHfSessionCookie,
} from "@/lib/huggingface-oauth";

export const dynamic = "force-dynamic";

function callbackPage(status: "connected" | "cancelled" | "error") {
  const successful = status === "connected";
  const title = successful ? "Hugging Face connected" : "Connection not completed";
  const description = successful
    ? "You can close this window and continue generating your video."
    : "Close this window and try connecting again when you are ready.";
  const eventStatus = JSON.stringify(status);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${title}</title>
  <style>
    :root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#030806;color:#f4fff8;font-family:ui-sans-serif,system-ui,sans-serif;padding:24px}.card{width:min(420px,100%);border:1px solid rgba(110,231,183,.22);border-radius:20px;background:#0b1511;padding:30px;text-align:center;box-shadow:0 28px 80px rgba(0,0,0,.45)}.icon{display:grid;place-items:center;width:52px;height:52px;margin:0 auto 18px;border-radius:16px;background:${successful ? "#fcd34d" : "#26342d"};color:#102018;font-size:25px}h1{font-size:22px;margin:0 0 10px}p{color:#9fb2a8;line-height:1.55;margin:0 0 20px}.close{border:0;border-radius:12px;background:#6ee7b7;color:#062017;font-weight:800;padding:11px 20px;cursor:pointer}
  </style>
</head>
<body>
  <main class="card">
    <div class="icon" aria-hidden="true">${successful ? "✓" : "!"}</div>
    <h1><span>${title}</span></h1>
    <p><span>${description}</span></p>
    <button class="close" type="button" onclick="window.close()"><span>Close window</span></button>
  </main>
  <script>
    if (window.opener) {
      window.opener.postMessage({ type: "affinitystudio:hf-oauth", status: ${eventStatus} }, window.location.origin);
      if (${successful ? "true" : "false"}) window.setTimeout(() => window.close(), 500);
    }
  </script>
</body>
</html>`;
}

function htmlResponse(status: "connected" | "cancelled" | "error") {
  return new NextResponse(callbackPage(status), {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'",
    },
  });
}

export async function GET(request: NextRequest) {
  const oauthError = request.nextUrl.searchParams.get("error");
  const code = request.nextUrl.searchParams.get("code");
  const returnedState = request.nextUrl.searchParams.get("state");
  const savedState = await readOAuthState(request);

  if (oauthError) {
    const response = htmlResponse("cancelled");
    clearOAuthStateCookie(response);
    return response;
  }

  if (!code || !returnedState || !savedState || returnedState !== savedState.state) {
    const response = htmlResponse("error");
    clearOAuthStateCookie(response);
    return response;
  }

  try {
    const token = await exchangeHfAuthorizationCode(
      request,
      code,
      savedState.codeVerifier,
    );
    const session = await createHfSession(token);
    const response = htmlResponse("connected");
    clearOAuthStateCookie(response);
    await setHfSessionCookie(request, response, session);
    return response;
  } catch (error) {
    console.error("[hf-oauth-callback]", error);
    const response = htmlResponse("error");
    clearOAuthStateCookie(response);
    return response;
  }
}
