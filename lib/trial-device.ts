import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

export const TRIAL_DEVICE_COOKIE_NAME = "trial_device";
export const TRIAL_DEVICE_MAX_AGE_SECONDS = 180 * 24 * 60 * 60;

function getSecret() {
  const secret = process.env.TRIAL_DEVICE_COOKIE_SECRET || process.env.AUTH_SECRET || "";
  if (!secret) throw new Error("TRIAL_DEVICE_COOKIE_SECRET or AUTH_SECRET is not configured");
  return secret;
}

function sign(payload: string) {
  return createHmac("sha256", getSecret())
    .update(`trial-device-cookie:${payload}`)
    .digest("base64url");
}

export function createTrialDeviceToken(now = Date.now()) {
  const deviceId = randomUUID();
  const expiresAt = Math.floor(now / 1000) + TRIAL_DEVICE_MAX_AGE_SECONDS;
  const payload = `${deviceId}.${expiresAt}`;
  return { token: `${payload}.${sign(payload)}`, expiresAt };
}

export function verifyTrialDeviceToken(token?: string | null) {
  if (!token) return null;
  try {
    const [deviceId, expiresText, suppliedSignature, ...rest] = token.split(".");
    if (!deviceId || !expiresText || !suppliedSignature || rest.length) return null;
    const expiresAt = Number(expiresText);
    if (!Number.isInteger(expiresAt) || expiresAt <= Math.floor(Date.now() / 1000)) return null;
    const expected = Buffer.from(sign(`${deviceId}.${expiresAt}`));
    const supplied = Buffer.from(suppliedSignature);
    if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return null;
    return { deviceId, expiresAt };
  } catch {
    return null;
  }
}

export function hashTrialDeviceId(deviceId: string) {
  return createHmac("sha256", getSecret())
    .update(`trial-device-database:${deviceId}`)
    .digest("hex");
}

export function getTrialDeviceHashFromCookieHeader(cookieHeader?: string | null) {
  if (!cookieHeader) return undefined;
  try {
    const token = cookieHeader
      .split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${TRIAL_DEVICE_COOKIE_NAME}=`))
      ?.slice(TRIAL_DEVICE_COOKIE_NAME.length + 1);
    const verified = verifyTrialDeviceToken(token ? decodeURIComponent(token) : null);
    return verified ? hashTrialDeviceId(verified.deviceId) : undefined;
  } catch {
    return undefined;
  }
}

export async function getTrialDeviceHashFromCurrentRequest() {
  try {
    const { headers } = await import("next/headers");
    const requestHeaders = await headers();
    return getTrialDeviceHashFromCookieHeader(requestHeaders.get("cookie"));
  } catch {
    return undefined;
  }
}
