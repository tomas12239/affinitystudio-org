import { NextResponse } from "next/server";
import {
  buildGuestCookieHeader,
  buildGuestFlagCookieHeader,
  signGuestToken,
  verifyGuestToken,
} from "@/lib/guest-checkout-session";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const rt = url.searchParams.get("rt") || "";
  const rawNext = url.searchParams.get("next") || "/";
  const safeNext =
    rawNext.startsWith("/") && !rawNext.startsWith("//") && !rawNext.includes("\\")
      ? rawNext
      : "/";

  const dest = new URL(safeNext, url.origin);
  const res = NextResponse.redirect(dest, 302);

  const userUuid = await verifyGuestToken(rt);
  if (userUuid) {
    const cookieVal = await signGuestToken(userUuid);
    res.headers.append("Set-Cookie", buildGuestCookieHeader(cookieVal));
    res.headers.append("Set-Cookie", buildGuestFlagCookieHeader());
  }
  return res;
}
