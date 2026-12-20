import { cookies } from "next/headers";
import { findUserByUuid, insertUser } from "@/models/user";
import { getSupabaseClient, getTableName } from "@/models/db";

export const GUEST_CHECKOUT_COOKIE = "gc_uid";
export const GUEST_CHECKOUT_FLAG_COOKIE = "gc_active";
export const GUEST_TRIAL_TOKEN_COOKIE = "gc_tok";
const GUEST_COOKIE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
const RECOVERY_TOKEN_TTL_SECONDS = 2 * 60 * 60;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getSigningSecret(): string {
  return (
    process.env.AUTH_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    process.env.ANYWAY_API_KEY ||
    ""
  ).trim();
}

function bytesToHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function hmacSign(payload: string): Promise<string> {
  const secret = getSigningSecret();
  if (!secret) throw new Error("Missing AUTH_SECRET for guest checkout signing");
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(payload));
  return bytesToHex(sig).slice(0, 32);
}

function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function signGuestToken(
  userUuid: string,
  ttlSeconds: number = GUEST_COOKIE_MAX_AGE_SECONDS,
): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = `${userUuid}.${exp}`;
  const sig = await hmacSign(payload);
  return `${payload}.${sig}`;
}

export async function verifyGuestToken(token: string | undefined | null): Promise<string> {
  if (!token || typeof token !== "string") return "";
  const parts = token.trim().split(".");
  if (parts.length !== 3) return "";
  const [userUuid, expStr, sig] = parts;
  if (!UUID_RE.test(userUuid)) return "";
  const exp = Number.parseInt(expStr, 10);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return "";
  try {
    const expected = await hmacSign(`${userUuid}.${expStr}`);
    if (!timingSafeEqualStr(sig, expected)) return "";
    return userUuid;
  } catch {
    return "";
  }
}

export async function getVerifiedGuestCheckoutUuid(): Promise<string> {
  try {
    const jar = await cookies();
    const raw = jar.get(GUEST_CHECKOUT_COOKIE)?.value;
    if (!raw) return "";
    return await verifyGuestToken(raw);
  } catch {
    return "";
  }
}

export async function getGuestTrialToken(): Promise<string> {
  try {
    const jar = await cookies();
    const raw = jar.get(GUEST_TRIAL_TOKEN_COOKIE)?.value?.trim() || "";
    return /^[a-f0-9]{64}$/i.test(raw) ? raw.toLowerCase() : "";
  } catch {
    return "";
  }
}

export function buildGuestCookieHeader(cookieValue: string): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${GUEST_CHECKOUT_COOKIE}=${encodeURIComponent(cookieValue)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${GUEST_COOKIE_MAX_AGE_SECONDS}${secure}`;
}

export function buildGuestFlagCookieHeader(): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${GUEST_CHECKOUT_FLAG_COOKIE}=1; Path=/; SameSite=Lax; Max-Age=${GUEST_COOKIE_MAX_AGE_SECONDS}${secure}`;
}

export function buildGuestTokenCookieHeader(rawToken: string): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${GUEST_TRIAL_TOKEN_COOKIE}=${encodeURIComponent(rawToken)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${GUEST_COOKIE_MAX_AGE_SECONDS}${secure}`;
}

export function isGuestEmail(email: string | undefined | null): boolean {
  return typeof email === "string" && /^g_[a-f0-9]+@guest\./i.test(email.trim());
}

export function isGuestUserRecord(
  user: { signin_type?: string | null; signin_provider?: string | null; email?: string | null } | null | undefined,
): boolean {
  if (!user) return false;
  return (
    user.signin_type === "guest" ||
    user.signin_provider === "guest" ||
    isGuestEmail(user.email)
  );
}

/**
 * DAW-1413: Provision or reuse a 0-credit silent guest account strictly for direct checkout.
 * Never grants free trial credits (zero abuse/freeload surface).
 */
export async function ensureZeroCreditCheckoutGuest(
  req: Request,
  fallbackHost: string,
): Promise<{
  userUuid: string;
  userEmail: string;
  cookieValue: string;
  recoveryToken: string;
}> {
  const existingUuid = await getVerifiedGuestCheckoutUuid();
  if (existingUuid) {
    const existing = await findUserByUuid(existingUuid);
    if (existing?.uuid && existing?.email) {
      const cookieValue = await signGuestToken(existing.uuid, GUEST_COOKIE_MAX_AGE_SECONDS);
      const recoveryToken = await signGuestToken(existing.uuid, RECOVERY_TOKEN_TTL_SECONDS);
      return {
        userUuid: existing.uuid,
        userEmail: existing.email,
        cookieValue,
        recoveryToken,
      };
    }
  }

  let host = fallbackHost;
  try {
    const parsed = new URL(req.url).hostname.replace(/^www\./i, "");
    if (parsed && !parsed.includes("localhost")) host = parsed;
  } catch {
    // keep fallbackHost
  }

  const userUuid = crypto.randomUUID();
  const compact = userUuid.replace(/-/g, "").slice(0, 16);
  const userEmail = `g_${compact}@guest.${host}`;
  const nowIso = new Date().toISOString();

  const rawIp =
    req.headers.get("cf-connecting-ip")?.trim() ||
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip")?.trim() ||
    "";
  const rawCountry = (req.headers.get("cf-ipcountry") || "").trim().toUpperCase();
  const countryCode =
    /^[A-Z]{2}$/.test(rawCountry) && rawCountry !== "XX" && rawCountry !== "T1"
      ? rawCountry
      : undefined;

  await insertUser({
    uuid: userUuid,
    email: userEmail,
    nickname: "Guest",
    avatar_url: "",
    signin_type: "guest",
    signin_provider: "guest",
    signin_openid: userUuid,
    signin_ip: rawIp || undefined,
    country_code: countryCode,
    site_key: "affinitystudio",
    signup_domain: host,
    created_at: nowIso,
    invite_code: "",
    invited_by: "",
    is_affiliate: false,
  } as any);

  const cookieValue = await signGuestToken(userUuid, GUEST_COOKIE_MAX_AGE_SECONDS);
  const recoveryToken = await signGuestToken(userUuid, RECOVERY_TOKEN_TTL_SECONDS);

  return { userUuid, userEmail, cookieValue, recoveryToken };
}

/**
 * When a checkout guest later signs in with Google, transfer any orders and credit rows
 * from the guest UUID onto the formal user UUID so paid credits are never stranded.
 */
export async function mergeGuestCheckoutAccountIntoUser(targetUserUuid: string): Promise<void> {
  if (!targetUserUuid || !UUID_RE.test(targetUserUuid)) return;
  const guestUuid = await getVerifiedGuestCheckoutUuid();
  if (!guestUuid || guestUuid === targetUserUuid) return;
  const guestUser = await findUserByUuid(guestUuid);
  if (!guestUser || !isGuestUserRecord(guestUser)) {
    return;
  }
  const supabase = getSupabaseClient();
  const [{ data: guestOrders }, { data: targetTrial }] = await Promise.all([
    supabase
      .from(getTableName("orders"))
      .select("order_no")
      .eq("user_uuid", guestUuid)
      .limit(1),
    supabase
      .from(getTableName("credits"))
      .select("trans_no")
      .eq("user_uuid", targetUserUuid)
      .eq("trans_type", "new_user")
      .limit(1),
  ]);

  await supabase
    .from(getTableName("orders"))
    .update({ user_uuid: targetUserUuid })
    .eq("user_uuid", guestUuid);

  const hasGuestOrders = Boolean(guestOrders && guestOrders.length > 0);
  const targetHasTrial = Boolean(targetTrial && targetTrial.length > 0);
  if (hasGuestOrders || !targetHasTrial) {
    await supabase
      .from(getTableName("credits"))
      .update({ user_uuid: targetUserUuid })
      .eq("user_uuid", guestUuid);
  } else {
    // Avoid stacking unspent guest trial credits on top of a Google user's new_user trial,
    // while still transferring any paid or non-trial credit entries if present.
    await supabase
      .from(getTableName("credits"))
      .update({ user_uuid: targetUserUuid })
      .eq("user_uuid", guestUuid)
      .neq("trans_type", "new_user")
      .gt("credits", 0);
  }

  // Carry over guest creations so edited photos and videos remain accessible after Google sign-in.
  await Promise.all([
    supabase
      .from(getTableName("image_generations"))
      .update({ user_uuid: targetUserUuid })
      .eq("user_uuid", guestUuid),
    supabase
      .from(getTableName("image_generation_batches"))
      .update({ user_uuid: targetUserUuid })
      .eq("user_uuid", guestUuid),
    supabase
      .from(getTableName("video_tasks"))
      .update({ user_uuid: targetUserUuid })
      .eq("user_uuid", guestUuid),
  ]);
}
