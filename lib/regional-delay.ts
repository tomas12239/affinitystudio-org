const SOUTHEAST_ASIA_COUNTRIES = new Set([
  "KH", // Cambodia
  "ID", // Indonesia
  "LA", // Laos
  "MM", // Myanmar
  "MY", // Malaysia
  "PH", // Philippines
  "TH", // Thailand
  "TL", // Timor-Leste
  "VN", // Vietnam
]);

const AFRICA_COUNTRIES = new Set([
  "DZ", "AO", "BJ", "BW", "BF", "BI", "CV", "CM", "CF", "TD", "KM", "CG",
  "CD", "CI", "DJ", "EG", "GQ", "ER", "SZ", "ET", "GA", "GM", "GH", "GN",
  "GW", "KE", "LS", "LR", "LY", "MG", "MW", "ML", "MR", "MU", "MA", "MZ",
  "NA", "NE", "NG", "RW", "ST", "SN", "SC", "SL", "SO", "ZA", "SS", "SD",
  "TZ", "TG", "TN", "UG", "ZM", "ZW", "EH", "RE", "YT",
]);

function normalizeCountryCode(countryCode?: string | null) {
  return countryCode ? countryCode.trim().toUpperCase() : null;
}

export function getCountryCodeFromHeaders(headers: Headers) {
  const headerValue =
    headers.get("cf-ipcountry") || headers.get("CF-IPCountry") || undefined;
  return normalizeCountryCode(headerValue);
}

// Shared by the browser's insufficient-credit wait and the server's pre-API wait.
const SOUTH_ASIA_COUNTRIES = new Set(["IN", "PK", "BD", "NP", "LK"]);

export function isLongGenerationWaitCountry(countryCode?: string | null) {
  const normalized = normalizeCountryCode(countryCode);
  return Boolean(normalized && (
    SOUTH_ASIA_COUNTRIES.has(normalized) ||
    SOUTHEAST_ASIA_COUNTRIES.has(normalized) ||
    AFRICA_COUNTRIES.has(normalized)
  ));
}

export function getInsufficientCreditsDelayMs(_countryCode?: string | null) {
  return 0;
}

export function getRegionalDelayMs(countryCode?: string | null) {
  return isLongGenerationWaitCountry(countryCode) ? 60_000 : 30_000;
}

// Call only for users who have never paid (is_recharged is false).
export async function applyRegionalDelay(headers: Headers) {
  const countryCode = getCountryCodeFromHeaders(headers);
  const delayMs = getRegionalDelayMs(countryCode);
  await new Promise((resolve) => setTimeout(resolve, delayMs));
  return { delayMs, countryCode: countryCode || undefined };
}

export function getGenerationWaitMs(
  countryCode: string | null | undefined,
  isPaidUser: boolean,
  hasEnoughCredits: boolean,
) {
  if (isPaidUser || !hasEnoughCredits) return 0;
  return isLongGenerationWaitCountry(countryCode) ? 50_000 : 0;
}

export async function applyGenerationWait(
  headers: Headers,
  credits: { is_recharged?: boolean; left_credits: number },
  requiredCredits: number,
) {
  const delayMs = getGenerationWaitMs(
    getCountryCodeFromHeaders(headers),
    credits.is_recharged === true,
    credits.left_credits >= requiredCredits,
  );
  if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
  return delayMs;
}
