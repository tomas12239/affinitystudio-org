import type { User, UserAttribution } from "@/types/user";

export const FIRST_TOUCH_ATTRIBUTION_KEY = "first_touch_attribution";
export const LEGACY_UTM_COOKIE_NAME = "utm_params_first";
const LEGACY_UTM_SOURCE_COOKIE_NAME = "utm_source_first";
const ATTRIBUTION_COOKIE_DAYS = 90;

const UTM_FIELDS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
] as const;

const ATTRIBUTION_FIELDS = [
  ...UTM_FIELDS,
  "gclid",
  "first_landing_page",
  "first_landing_path",
  "first_referrer",
  "first_referrer_domain",
  "first_seen_at",
] as const;

const FIELD_LIMITS: Record<(typeof ATTRIBUTION_FIELDS)[number], number> = {
  utm_source: 255,
  utm_medium: 255,
  utm_campaign: 255,
  utm_term: 500,
  utm_content: 255,
  gclid: 255,
  first_landing_page: 2000,
  first_landing_path: 500,
  first_referrer: 2000,
  first_referrer_domain: 255,
  first_seen_at: 64,
};

function cleanText(value: unknown, maxLength: number) {
  if (typeof value !== "string") return undefined;
  const cleaned = value.replace(/[\u0000-\u001F\u007F]/g, "").trim();
  return cleaned ? cleaned.slice(0, maxLength) : undefined;
}

function cleanIsoDate(value: unknown) {
  const cleaned = cleanText(value, FIELD_LIMITS.first_seen_at);
  if (!cleaned) return undefined;
  const parsed = new Date(cleaned);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
}

export function sanitizeFirstTouchAttribution(input: unknown): UserAttribution {
  if (!input || typeof input !== "object") return {};
  const value = input as Record<string, unknown>;
  const result: UserAttribution = {};

  for (const field of ATTRIBUTION_FIELDS) {
    const cleaned =
      field === "first_seen_at"
        ? cleanIsoDate(value[field])
        : cleanText(value[field], FIELD_LIMITS[field]);
    if (cleaned) result[field] = cleaned;
  }
  return result;
}

function readCookie(cookieHeader: string, name: string) {
  const prefix = `${name}=`;
  const entry = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix));
  if (!entry) return undefined;
  try {
    return decodeURIComponent(entry.slice(prefix.length));
  } catch {
    return undefined;
  }
}

function parseJsonAttribution(raw?: string) {
  if (!raw) return {};
  try {
    return sanitizeFirstTouchAttribution(JSON.parse(raw));
  } catch {
    return {};
  }
}

export function getFirstTouchAttributionFromCookieHeader(cookieHeader: string) {
  return parseJsonAttribution(
    readCookie(cookieHeader, FIRST_TOUCH_ATTRIBUTION_KEY)
  );
}

export function getLegacyUtmAttributionFromCookieHeader(cookieHeader: string) {
  const jsonAttribution = parseJsonAttribution(
    readCookie(cookieHeader, LEGACY_UTM_COOKIE_NAME)
  );
  if (Object.keys(jsonAttribution).length > 0) return jsonAttribution;

  const legacySource = cleanText(
    readCookie(cookieHeader, LEGACY_UTM_SOURCE_COOKIE_NAME),
    FIELD_LIMITS.utm_source
  );
  return legacySource ? { utm_source: legacySource } : {};
}

export function mergeFirstTouchAttribution(
  ...sources: Array<UserAttribution | undefined>
): UserAttribution {
  const result: UserAttribution = {};
  for (const field of ATTRIBUTION_FIELDS) {
    for (const source of sources) {
      const value = source?.[field];
      if (value) {
        result[field] = value;
        break;
      }
    }
  }
  return sanitizeFirstTouchAttribution(result);
}

export function resolveOrderUtmAttribution(
  cookieHeader: string,
  user?: Pick<
    User,
    | "utm_source"
    | "utm_medium"
    | "utm_campaign"
    | "utm_term"
    | "utm_content"
  >
) {
  const cookieAttribution = mergeFirstTouchAttribution(
    getFirstTouchAttributionFromCookieHeader(cookieHeader),
    getLegacyUtmAttributionFromCookieHeader(cookieHeader)
  );
  const result: UserAttribution = {};
  for (const field of UTM_FIELDS) {
    const value = user?.[field] || cookieAttribution[field];
    if (value) result[field] = value;
  }
  return result;
}

function buildSafeLandingUrl(url: URL) {
  const safeUrl = new URL(url.origin);
  safeUrl.pathname = url.pathname;
  for (const field of [...UTM_FIELDS, "gclid"] as const) {
    const value = cleanText(url.searchParams.get(field), FIELD_LIMITS[field]);
    if (value) safeUrl.searchParams.set(field, value);
  }
  return safeUrl.toString();
}

function buildSafeLandingPath(url: URL) {
  const safeUrl = new URL(buildSafeLandingUrl(url));
  return `${safeUrl.pathname}${safeUrl.search}`.slice(
    0,
    FIELD_LIMITS.first_landing_path
  );
}

function buildSafeReferrer(referrer: string) {
  if (!referrer) return {};
  try {
    const url = new URL(referrer);
    return {
      first_referrer: `${url.origin}${url.pathname}`.slice(
        0,
        FIELD_LIMITS.first_referrer
      ),
      first_referrer_domain: url.hostname.slice(
        0,
        FIELD_LIMITS.first_referrer_domain
      ),
    };
  } catch {
    return {};
  }
}

function writeBrowserCookie(name: string, value: string) {
  const expires = new Date(
    Date.now() + ATTRIBUTION_COOKIE_DAYS * 24 * 60 * 60 * 1000
  ).toUTCString();
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${name}=${encodeURIComponent(
    value
  )}; Path=/; SameSite=Lax; Expires=${expires}${secure}`;
}

function persistBrowserAttribution(attribution: UserAttribution) {
  const serialized = JSON.stringify(attribution);
  window.localStorage.setItem(FIRST_TOUCH_ATTRIBUTION_KEY, serialized);
  writeBrowserCookie(FIRST_TOUCH_ATTRIBUTION_KEY, serialized);

  const legacyUtm: UserAttribution = {};
  for (const field of UTM_FIELDS) {
    if (attribution[field]) legacyUtm[field] = attribution[field];
  }
  if (Object.keys(legacyUtm).length > 0) {
    writeBrowserCookie(LEGACY_UTM_COOKIE_NAME, JSON.stringify(legacyUtm));
  }
}

export function captureFirstTouchAttribution() {
  if (typeof window === "undefined") return undefined;

  const stored = parseJsonAttribution(
    window.localStorage.getItem(FIRST_TOUCH_ATTRIBUTION_KEY) || undefined
  );
  if (Object.keys(stored).length > 0) {
    persistBrowserAttribution(stored);
    return stored;
  }

  const cookieAttribution = getFirstTouchAttributionFromCookieHeader(
    document.cookie
  );
  if (Object.keys(cookieAttribution).length > 0) {
    persistBrowserAttribution(cookieAttribution);
    return cookieAttribution;
  }

  const url = new URL(window.location.href);
  const legacyUtm = getLegacyUtmAttributionFromCookieHeader(document.cookie);
  const currentUtm: UserAttribution = {};
  for (const field of UTM_FIELDS) {
    const value = cleanText(url.searchParams.get(field), FIELD_LIMITS[field]);
    if (value) currentUtm[field] = value;
  }

  const attribution = mergeFirstTouchAttribution(
    legacyUtm,
    sanitizeFirstTouchAttribution({
      ...currentUtm,
      gclid: cleanText(url.searchParams.get("gclid"), FIELD_LIMITS.gclid),
      first_landing_page: buildSafeLandingUrl(url),
      first_landing_path: buildSafeLandingPath(url),
      ...buildSafeReferrer(document.referrer),
      first_seen_at: new Date().toISOString(),
    })
  );

  persistBrowserAttribution(attribution);
  return attribution;
}
