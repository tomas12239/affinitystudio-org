import type { StockImageProvider } from "@/types/stock-image";

const DEFAULT_PILOT_COUNTRIES = ["IN", "PH", "PK", "ID", "BD"];
const DEFAULT_PROVIDERS: StockImageProvider[] = ["pexels", "pixabay"];

const STOCK_INELIGIBLE_PATTERN =
  /\b(anime|cartoon|illustration|illustrated|logo|icon|typography|poster|flyer|3d(?:\s+render)?|pixel art|vector|character design|fantasy art|surreal art)\b|动漫|卡通|插画|徽标|图标|字体设计|文字|海报|传单|三维(?:渲染)?|像素画|矢量图|角色设计/i;

function parseBoolean(value: string | undefined, fallback = false) {
  if (!value) return fallback;
  return ["1", "true", "yes", "on"].includes(value.trim().toLowerCase());
}

function parseCsv(value: string | undefined): string[] {
  return (value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

export function isStockImageFallbackEnabled() {
  return parseBoolean(process.env.STOCK_IMAGE_FALLBACK_ENABLED);
}

export function getStockImagePilotCountries(): Set<string> {
  const configured = parseCsv(process.env.STOCK_IMAGE_FALLBACK_COUNTRIES);
  return new Set(
    (configured.length > 0 ? configured : DEFAULT_PILOT_COUNTRIES).map(
      (country) => country.toUpperCase(),
    ),
  );
}

export function isStockImagePilotCountry(countryCode?: string | null) {
  if (!countryCode) return false;
  return getStockImagePilotCountries().has(countryCode.toUpperCase());
}

export function getStockImageProviders(): StockImageProvider[] {
  const configured = parseCsv(process.env.STOCK_IMAGE_FALLBACK_PROVIDERS)
    .map((provider) => provider.toLowerCase())
    .filter(
      (provider): provider is StockImageProvider =>
        provider === "pexels" || provider === "pixabay",
    );

  return configured.length > 0 ? configured : DEFAULT_PROVIDERS;
}

export function isStockSearchEligible(prompt: string) {
  const normalized = prompt.trim();
  return (
    normalized.length >= 2 &&
    normalized.length <= 1000 &&
    !STOCK_INELIGIBLE_PATTERN.test(normalized)
  );
}

export function normalizeStockSearchQuery(prompt: string) {
  return prompt
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/\b\S+@\S+\.\S+\b/g, " ")
    .replace(
      /\b(generate|create|make|an image of|a photo of|photo of|image of|high quality|best quality|masterpiece|4k|8k|uhd|ultra hd|cinematic lighting)\b/gi,
      " ",
    )
    .replace(/[^\p{L}\p{N}\s,'-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
}

export async function hashStockPrompt(prompt: string) {
  const data = new TextEncoder().encode(prompt.trim().toLowerCase());
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}
