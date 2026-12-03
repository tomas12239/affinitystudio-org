
import { respData, respErr, respJson } from "@/lib/resp";
import { getUserInfo } from "@/services/user";
import { updateUserAttribution } from "@/models/user";
import {
  getFirstTouchAttributionFromCookieHeader,
  getLegacyUtmAttributionFromCookieHeader,
  mergeFirstTouchAttribution,
  sanitizeFirstTouchAttribution,
} from "@/lib/first-touch-attribution";
import { sanitizeDeviceInfo } from "@/lib/device-info";
import { UserAttributionUpdate } from "@/types/user";

const ATTRIBUTION_FIELDS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "gclid",
  "first_landing_page",
  "first_landing_path",
  "first_referrer",
  "first_referrer_domain",
  "first_seen_at",
] as const;

const DEVICE_FIELDS = [
  "device_type",
  "device_os",
  "device_browser",
  "device_model",
  "screen_resolution",
] as const;

export async function POST(req: Request) {
  try {
    const user = await getUserInfo();
    if (!user || !user.uuid) {
      return respJson(-2, "no auth");
    }

    const body = await req.json().catch(() => ({}));
    const bodyValue =
      body && typeof body === "object"
        ? (body as Record<string, unknown>)
        : {};
    const bodyAttribution = sanitizeFirstTouchAttribution(
      bodyValue.attribution || bodyValue
    );
    const cookieHeader = req.headers.get("cookie") || "";
    const attribution = mergeFirstTouchAttribution(
      bodyAttribution,
      getFirstTouchAttributionFromCookieHeader(cookieHeader),
      getLegacyUtmAttributionFromCookieHeader(cookieHeader)
    );
    const device = sanitizeDeviceInfo(bodyValue.device);
    const updates: UserAttributionUpdate = {};

    for (const field of ATTRIBUTION_FIELDS) {
      if (!user[field] && attribution[field]) {
        updates[field] = attribution[field];
      }
    }
    for (const field of DEVICE_FIELDS) {
      if (!user[field] && device[field]) {
        updates[field] = device[field];
      }
    }

    if (Object.keys(updates).length === 0) {
      return respData({ updated: false, fields: [] });
    }

    await updateUserAttribution(user.uuid, updates);
    return respData({ updated: true, fields: Object.keys(updates) });
  } catch (e) {
    console.log("update user source failed: ", e);
    return respErr("update user source failed");
  }
}

