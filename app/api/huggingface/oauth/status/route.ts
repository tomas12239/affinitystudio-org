import { NextRequest, NextResponse } from "next/server";
import {
  clearHfSessionCookie,
  getValidHfSession,
  isHfOAuthConfigured,
  setHfSessionCookie,
} from "@/lib/huggingface-oauth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!isHfOAuthConfigured()) {
    return NextResponse.json({ connected: false, configured: false });
  }

  const { session, refreshed } = await getValidHfSession(request);
  if (!session) {
    const response = NextResponse.json({ connected: false, configured: true });
    clearHfSessionCookie(response);
    return response;
  }

  const response = NextResponse.json({
    connected: true,
    configured: true,
    username: session.username,
    avatarUrl: session.avatarUrl,
    expiresAt: session.expiresAt,
  });
  if (refreshed) await setHfSessionCookie(request, response, session);
  return response;
}
