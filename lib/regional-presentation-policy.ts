// Shared by server-side presentation and moderation. Do not import into client components.
// Rules and the portrait catalog remain server-only.
const defaultCountries = new Set(["JP", "KR", "CN", "HK", "MO", "TW", "SG", "US", "GB", "BG", "BE", "AE", "BR", "IN"]);
const defaultTimeZones = new Set([
  "Asia/Tokyo", "Asia/Seoul", "Asia/Shanghai", "Asia/Urumqi", "Asia/Hong_Kong",
  "Asia/Macau", "Asia/Taipei", "Asia/Singapore", "Asia/Kolkata",
  "America/New_York", "America/Detroit", "America/Kentucky/Louisville",
  "America/Kentucky/Monticello", "America/Indiana/Indianapolis", "America/Indiana/Vincennes",
  "America/Indiana/Winamac", "America/Indiana/Marengo", "America/Indiana/Petersburg",
  "America/Indiana/Vevay", "America/Chicago", "America/Indiana/Tell_City",
  "America/Indiana/Knox", "America/Menominee", "America/North_Dakota/Center",
  "America/North_Dakota/New_Salem", "America/North_Dakota/Beulah", "America/Denver",
  "America/Boise", "America/Phoenix", "America/Los_Angeles", "America/Anchorage",
  "America/Juneau", "America/Sitka", "America/Metlakatla", "America/Yakutat",
  "America/Nome", "America/Adak", "Pacific/Honolulu",
  "Europe/London", "Europe/Sofia", "Europe/Brussels", "Asia/Dubai",
  "America/Noronha", "America/Belem", "America/Fortaleza", "America/Recife",
  "America/Araguaina", "America/Maceio", "America/Bahia", "America/Sao_Paulo",
  "America/Campo_Grande", "America/Cuiaba", "America/Santarem", "America/Porto_Velho",
  "America/Boa_Vista", "America/Manaus", "America/Eirunepe", "America/Rio_Branco",
]);
// Intl canonicalizes both configured zones and browser input (including legacy aliases).
function canonicalTimeZone(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > 100 || !value.trim()) return undefined;
  try { return new Intl.DateTimeFormat("en", { timeZone: value.trim() }).resolvedOptions().timeZone; }
  catch { return undefined; }
}
const canonicalDefaultZones = new Set([...defaultTimeZones].map(canonicalTimeZone));
canonicalDefaultZones.delete(undefined);
function normalizeCountry(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const country = value.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(country) ? country : undefined;
}

// Only explicit locale regions select these countries; never infer US from "en"
// or Brazil from "pt". Keep the existing Chinese-language rule.
const defaultLanguageRegions = new Set(["US", "SG", "GB", "BG", "BE", "AE", "BR", "IN"]);
// India's 22 scheduled languages; language matches also apply outside India.
const indianBrowserLanguages = new Set([
  "as", "bn", "brx", "doi", "gu", "hi", "kn", "ks", "kok", "mai", "ml",
  "mni", "mr", "ne", "or", "pa", "sa", "sat", "sd", "ta", "te", "ur",
]);
function defaultBrowserLanguage(value: unknown): boolean {
  if (typeof value !== "string" || value.length > 100) return false;
  const tag = value.trim().replace(/_/g, "-");
  if (/^zh(?:-|$)/i.test(tag)) return true;
  try {
    const locale = new Intl.Locale(tag);
    return locale.language === "bg" || indianBrowserLanguages.has(locale.language) || defaultLanguageRegions.has(locale.region || "");
  } catch { return false; }
}


export type RegionalBrowserHints = { timeZone?: unknown; languages?: unknown };
export function matchesRestrictedPresentation(country: unknown, hints: RegionalBrowserHints = {}): boolean {
  if (defaultCountries.has(normalizeCountry(country) || "")) return true;
  const zone = canonicalTimeZone(hints.timeZone);
  if (zone && canonicalDefaultZones.has(zone)) return true;
  return Array.isArray(hints.languages) && hints.languages.some(defaultBrowserLanguage);
}
