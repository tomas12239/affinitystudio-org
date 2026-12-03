export type DeviceInfo = {
  device_type?: string;
  device_os?: string;
  device_browser?: string;
  device_model?: string;
  screen_resolution?: string;
};

const MAX_DEVICE_FIELD_LENGTH = 100;

function cleanDeviceField(value: unknown, maxLength = MAX_DEVICE_FIELD_LENGTH) {
  if (typeof value !== "string") return undefined;
  const cleaned = value.replace(/[\u0000-\u001F\u007F]/g, "").trim();
  return cleaned ? cleaned.slice(0, maxLength) : undefined;
}
function detectDeviceType(ua: string) {
  if (/ipad|tablet/i.test(ua)) return "tablet";
  if (/mobi|iphone|ipod|android.*mobile|windows phone/i.test(ua)) return "mobile";
  if (/android/i.test(ua)) return "tablet";
  return "desktop";
}

function detectOs(ua: string) {
  if (/iphone|ipad|ipod/i.test(ua)) return "iOS";
  if (/android/i.test(ua)) return "Android";
  if (/windows nt/i.test(ua)) return "Windows";
  if (/mac os x|macintosh/i.test(ua)) return "macOS";
  if (/cros/i.test(ua)) return "ChromeOS";
  if (/linux/i.test(ua)) return "Linux";
  return "Unknown";
}

function detectBrowser(ua: string) {
  if (/edg\//i.test(ua)) return "Edge";
  if (/opr\//i.test(ua)) return "Opera";
  if (/firefox\//i.test(ua)) return "Firefox";
  if (/crios\//i.test(ua)) return "Chrome iOS";
  if (/chrome\//i.test(ua)) return "Chrome";
  if (/safari\//i.test(ua)) return "Safari";
  return "Unknown";
}

function detectModel(ua: string) {
  if (/iphone/i.test(ua)) return "iPhone";
  if (/ipad/i.test(ua)) return "iPad";
  const androidModel = ua.match(/Android[^;]*;\s*([^;)]+)\)/i);
  if (androidModel?.[1]) return androidModel[1].replace(/Build\/.*/i, "").trim();
  if (/macintosh/i.test(ua)) return "Mac";
  if (/windows nt/i.test(ua)) return "Windows PC";
  return undefined;
}

export function collectDeviceInfo(): DeviceInfo {
  if (typeof window === "undefined") return {};

  const nav = window.navigator as Navigator & {
    userAgentData?: {
      mobile?: boolean;
      platform?: string;
      brands?: Array<{ brand: string; version: string }>;
    };
  };
  const ua = nav.userAgent || "";
  const screenResolution =
    typeof window.screen?.width === "number" && typeof window.screen?.height === "number"
      ? `${window.screen.width}x${window.screen.height}`
      : undefined;
  const browserBrand = nav.userAgentData?.brands?.find(
    (brand) => !/not.?a.?brand/i.test(brand.brand)
  )?.brand;

  return sanitizeDeviceInfo({
    device_type: nav.userAgentData?.mobile ? "mobile" : detectDeviceType(ua),
    device_os: nav.userAgentData?.platform || detectOs(ua),
    device_browser: browserBrand || detectBrowser(ua),
    device_model: detectModel(ua),
    screen_resolution: screenResolution,
  });
}

export function sanitizeDeviceInfo(input: unknown): DeviceInfo {
  if (!input || typeof input !== "object") return {};
  const value = input as DeviceInfo;
  return {
    device_type: cleanDeviceField(value.device_type, 30),
    device_os: cleanDeviceField(value.device_os, 60),
    device_browser: cleanDeviceField(value.device_browser, 60),
    device_model: cleanDeviceField(value.device_model, 100),
    screen_resolution: cleanDeviceField(value.screen_resolution, 30),
  };
}
