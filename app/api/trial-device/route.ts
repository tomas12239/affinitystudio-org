import { NextRequest, NextResponse } from "next/server";
import {
  createTrialDeviceToken,
  TRIAL_DEVICE_COOKIE_NAME,
  TRIAL_DEVICE_MAX_AGE_SECONDS,
  verifyTrialDeviceToken,
} from "@/lib/trial-device";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const existing = req.cookies.get(TRIAL_DEVICE_COOKIE_NAME)?.value;
  if (verifyTrialDeviceToken(existing)) {
    return NextResponse.json({ ready: true, reused: true }, { headers: { "Cache-Control": "no-store" } });
  }
  try {
    const { token } = createTrialDeviceToken();
    const response = NextResponse.json({ ready: true, reused: false }, { headers: { "Cache-Control": "no-store" } });
    response.cookies.set(TRIAL_DEVICE_COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: TRIAL_DEVICE_MAX_AGE_SECONDS,
    });
    return response;
  } catch (error) {
    console.error("[trial-device] failed to initialize signed cookie", error);
    return NextResponse.json({ ready: false }, { status: 503 });
  }
}
