export interface CookiePreferences {
  necessary: boolean;
  analytics: boolean;
  marketing: boolean;
}

export const DEFAULT_COOKIE_PREFERENCES: CookiePreferences = {
  necessary: true,
  analytics: false,
  marketing: false,
};

export function parseCookiePreferences(value: string): CookiePreferences | null {
  try {
    const parsed: unknown = JSON.parse(value);

    if (
      typeof parsed !== "object" ||
      parsed === null ||
      typeof (parsed as CookiePreferences).analytics !== "boolean" ||
      typeof (parsed as CookiePreferences).marketing !== "boolean"
    ) {
      return null;
    }

    const preferences = parsed as CookiePreferences;

    return {
      necessary: true,
      analytics: preferences.analytics,
      marketing: preferences.marketing,
    };
  } catch {
    return null;
  }
}
