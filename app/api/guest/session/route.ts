export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { auth } from "@/auth";
import {
  buildGuestCookieHeader,
  buildGuestFlagCookieHeader,
  buildGuestTokenCookieHeader,
  getGuestTrialToken,
  getVerifiedGuestCheckoutUuid,
  isGuestUserRecord,
  signGuestToken,
} from "@/lib/guest-checkout-session";
import { trialNetwork } from "@/lib/guest-trial-network";
import { isLocalFreeRoutingTestUser } from "@/lib/image-generation-test-routing";
import { GUEST_TRIAL_CREDITS } from "@/lib/new-user-trial";
import { riskKey } from "@/lib/affinitystudio-guest";
import { getCountryCodeFromHeaders } from "@/lib/regional-delay";
import { getSupabaseClient } from "@/models/db";
import { findUserByUuid } from "@/models/user";
import { getUserCredits } from "@/services/credit";

const HEX_64_RE = /^[a-f0-9]{64}$/i;

function extractClientIp(req: Request): string {
  const cfIp = req.headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (forwarded) return forwarded;
  return req.headers.get("x-real-ip")?.trim() || "";
}

function randomHex(bytes: number): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, "0")).join("");
}

function sanitizeBrowserKey(value: unknown): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  return HEX_64_RE.test(trimmed) ? trimmed.toLowerCase() : "";
}

function sanitizeDeviceSignal(value: unknown, req: Request): string {
  const raw = typeof value === "string" ? value.trim() : "";
  if (raw) return raw.slice(0, 1024);
  return (req.headers.get("user-agent") || "ua-empty").slice(0, 512);
}

async function loadUserPayload(userUuid: string, req: Request) {
  const user = await findUserByUuid(userUuid);
  if (!user) return null;
  const credits = await getUserCredits(userUuid);
  if (isLocalFreeRoutingTestUser(userUuid)) {
    credits.is_recharged = false;
  }
  return {
    ...user,
    credits,
    generation_country_code: getCountryCodeFromHeaders(req.headers),
  };
}

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      deviceSignal?: unknown;
      browserKey?: unknown;
      claimFree?: unknown;
    };
    const claimFree = body?.claimFree !== false;
    const browserKey = sanitizeBrowserKey(body?.browserKey);
    const deviceSignal = sanitizeDeviceSignal(body?.deviceSignal, req);
    const ip = extractClientIp(req);
    const parsedNetwork = ip ? trialNetwork(ip) : null;
    const supabase = getSupabaseClient();

    // 1. Authenticated Google/NextAuth user: record IP-scoped device + browser tombstones.
    const session = await auth();
    if (session?.user?.uuid) {
      try {
        const scopedDevice =
          parsedNetwork && deviceSignal
            ? `${await riskKey("network", parsedNetwork)}:${await riskKey("device", deviceSignal)}`
            : "";
        const hashedBrowser = browserKey
          ? await riskKey("browser", browserKey)
          : "";
        if (scopedDevice || hashedBrowser) {
          await supabase.rpc("affinitystudio_guest_note_registered", {
            p_user: session.user.uuid,
            p_device: scopedDevice,
            p_browser: hashedBrowser,
          });
        }
      } catch {
        // Non-fatal anti-abuse telemetry; never break authenticated sessions.
      }
      const user = await loadUserPayload(session.user.uuid, req);
      return NextResponse.json(
        {
          enabled: true,
          authenticated: true,
          guest: false,
          claimed: false,
          user,
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    // 2. Existing verified guest cookie (gc_uid): reuse exact account (shared with Whop checkout).
    const existingGuestUuid = await getVerifiedGuestCheckoutUuid();
    if (existingGuestUuid) {
      const existingUser = await findUserByUuid(existingGuestUuid);
      if (existingUser && isGuestUserRecord(existingUser)) {
        let claimed = false;
        let newlyIssuedRawToken = "";
        if (claimFree) {
          const currentCredits = await getUserCredits(existingGuestUuid);
          if (!currentCredits.is_recharged && currentCredits.left_credits <= 0) {
            let rawToken = await getGuestTrialToken();
            if (!rawToken) {
              // Checkout-first guest (provisioned via ensureZeroCreditCheckoutGuest without gc_tok):
              // attach a fresh guest_sessions row so the exact 5-point anti-abuse RPC can evaluate
              // and grant one-time trial credits without deadlocking the user at 0 credits.
              const networkBasis =
                parsedNetwork || (ip ? `raw:${ip}` : `anon:${existingGuestUuid}`);
              const candidateRawToken = randomHex(32);
              const [tokenHash, networkKey, deviceKey, browserHash] =
                await Promise.all([
                  riskKey("session-token", candidateRawToken),
                  riskKey("network", networkBasis),
                  riskKey("device", deviceSignal),
                  browserKey ? riskKey("browser", browserKey) : Promise.resolve(""),
                ]);

              const oneHourAgoIso = new Date(Date.now() - 60 * 60 * 1000).toISOString();
              const { count: recentOpens } = await supabase
                .from("affinitystudio_guest_sessions")
                .select("token_hash", { count: "exact", head: true })
                .eq("network_key", networkKey)
                .gt("created_at", oneHourAgoIso);

              if ((recentOpens ?? 0) < 30) {
                const { error: sessionInsertError } = await supabase
                  .from("affinitystudio_guest_sessions")
                  .insert({
                    token_hash: tokenHash,
                    user_uuid: existingGuestUuid,
                    device_key: deviceKey,
                    browser_key: browserHash,
                    network_key: networkKey,
                    legacy_device_key: null,
                  });
                if (!sessionInsertError) {
                  rawToken = candidateRawToken;
                  newlyIssuedRawToken = candidateRawToken;
                }
              }
            }
            if (rawToken) {
              const tokenHash = await riskKey("session-token", rawToken);
              const { data: claimOk } = await supabase.rpc(
                "affinitystudio_guest_claim",
                {
                  p_token: tokenHash,
                  p_credits: GUEST_TRIAL_CREDITS,
                },
              );
              claimed = claimOk === true;
            }
          }
        }

        const user = await loadUserPayload(existingGuestUuid, req);
        const refreshedCookie = await signGuestToken(existingGuestUuid);
        const res = NextResponse.json(
          {
            enabled: true,
            authenticated: false,
            guest: true,
            claimed,
            user,
          },
          { headers: { "Cache-Control": "no-store" } },
        );
        res.headers.append("Set-Cookie", buildGuestCookieHeader(refreshedCookie));
        res.headers.append("Set-Cookie", buildGuestFlagCookieHeader());
        if (newlyIssuedRawToken) {
          res.headers.append("Set-Cookie", buildGuestTokenCookieHeader(newlyIssuedRawToken));
        }
        return res;
      }
    }

    // 3. Brand-new anonymous visitor: open guest session via 5-point anti-false-positive RPC.
    const userUuid = crypto.randomUUID();
    const rawToken = randomHex(32);
    const networkBasis = parsedNetwork || (ip ? `raw:${ip}` : `anon:${userUuid}`);

    const [tokenHash, networkKey, deviceKey, browserHash, signupDeviceHash] =
      await Promise.all([
        riskKey("session-token", rawToken),
        riskKey("network", networkBasis),
        riskKey("device", deviceSignal),
        browserKey ? riskKey("browser", browserKey) : Promise.resolve(""),
        riskKey("signup-device", `${networkBasis}|${deviceSignal}`),
      ]);

    const country = getCountryCodeFromHeaders(req.headers) || "";
    const { data: opened, error: startError } = await supabase.rpc(
      "affinitystudio_guest_start",
      {
        p_token: tokenHash,
        p_user: userUuid,
        p_device: deviceKey,
        p_browser: browserHash,
        p_network: networkKey,
        p_country: country,
        p_ip: ip || "unknown",
        p_signup_device: signupDeviceHash,
        p_claim: claimFree,
        p_credits: GUEST_TRIAL_CREDITS,
        p_legacy_device: null,
      },
    );

    if (startError) {
      console.error("[GuestSession] affinitystudio_guest_start failed:", startError.message);
      return NextResponse.json(
        { enabled: true, error: "guest_session_unavailable" },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }

    if (opened !== true) {
      return NextResponse.json(
        { enabled: true, error: "guest_rate_limited" },
        { status: 429, headers: { "Cache-Control": "no-store" } },
      );
    }

    const user = await loadUserPayload(userUuid, req);
    const cookieVal = await signGuestToken(userUuid);
    const res = NextResponse.json(
      {
        enabled: true,
        authenticated: false,
        guest: true,
        claimed: (user?.credits?.left_credits ?? 0) > 0,
        user,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
    res.headers.append("Set-Cookie", buildGuestCookieHeader(cookieVal));
    res.headers.append("Set-Cookie", buildGuestFlagCookieHeader());
    res.headers.append("Set-Cookie", buildGuestTokenCookieHeader(rawToken));
    return res;
  } catch (error) {
    console.error("[GuestSession] unexpected error:", error);
    return NextResponse.json(
      { enabled: false, error: "guest_session_unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
