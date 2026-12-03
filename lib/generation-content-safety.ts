import { matchesRestrictedPresentation } from "./regional-presentation-policy.ts";
export type GenerationContentSafetyCode =
  | "prompt_adult_content_not_supported"
  | "prompt_sexualized_minor_not_supported"
  | "prompt_hateful_content_not_supported"
  | "prompt_public_figure_not_supported"
  | "prompt_copyrighted_brand_not_supported"
  | "prompt_sensitive_document_not_supported";

export type GenerationModerationScope = "image" | "video";

type ModerationResult =
  | { allowed: true }
  | { allowed: false; error: GenerationContentSafetyCode };

const PUBLIC_FIGURE_PATTERNS = [
  /\b(lionel\s+)?messi\b/i,
  /\b(cristiano\s+)?ronaldo\b/i,
  /\b(donald\s+)?trump\b/i,
  /\b(joe\s+)?biden\b/i,
  /\bbarack\s+obama\b/i,
  /\belon\s+musk\b/i,
  /\btaylor\s+swift\b/i,
  /\bsadie\s+sink\b/i,
];

const COPYRIGHTED_BRAND_PATTERNS = [
  /\bbatman\b/i,
  /\bsuperman\b/i,
  /\bspider[-\s]?man\b/i,
  /\biron\s+man\b/i,
  /\bmarvel\b/i,
  /\bdc\s+comics?\b/i,
  /\bdisney\b/i,
  /\bpixar\b/i,
  /\bstar\s+wars\b/i,
  /\bharry\s+potter\b/i,
  /\bpokemon\b/i,
  /\bpikachu\b/i,
  /\bnaruto\b/i,
  /\bgoku\b/i,
  /\bmickey\s+mouse\b/i,
];

const ADULT_RESTRICTED_COUNTRIES = new Set(["CN", "HK", "TW", "MO", "JP", "SG", "US"]);
const ADULT_RESTRICTED_BROWSER_LANGUAGES = new Set([
  "zh", "cdo", "cjy", "cmn", "cnp", "cpi", "cpx", "csl", "csp", "czh", "czo",
  "gan", "hak", "hnm", "hsn", "ltc", "luh", "lzh", "mnp", "nan", "och",
  "sjc", "wuu", "yue", "zhx", "chinese", "mandarin", "cantonese",
]);
const ADULT_RESTRICTED_BROWSER_TIMEZONES = new Set([
  "asia/shanghai", "asia/urumqi", "asia/chongqing", "asia/chungking", "asia/harbin",
  "asia/kashgar", "prc", "asia/hong_kong", "hongkong", "asia/macau", "asia/macao",
  "asia/taipei", "roc", "asia/singapore", "singapore", "asia/kuala_lumpur", "asia/kuching",
]);
const ADULT_CONTENT_PATTERNS = [
  /\b(?:nsfw|porn|porno|pornographic|xxx|explicit sex|sexual intercourse|sex (?:scene|video|film|act)|nude(?!\s+(?:colors?|palette|lipstick|makeup))|nudity|naked|topless|erotic|fetish|orgasm|masturbat\w*|oral sex|anal sex|genitals?|penis|vagina|vulva|nipples?|boobs?|pussy)\b/i,
  /\b(?:bare|exposed|uncovered)\s+(?:breasts?|chest|crotch|butt|genitals?)\b/i,
  /\b(?:expose|show|spread|touch|lick|suck|grab)\w*\b[^.!?\n]{0,70}\b(?:breasts?|nipples?|butt|crotch|genitals?|penis|vagina)\b/i,
  /(?:色情|黄片|裸露|裸体|全裸|赤裸|露点|性交|性爱|做爱|生殖器|口交|肛交|手淫|自慰|阴茎|阴道|乳头|脱光|情色)/i,
  /(?:ポルノ|アダルト動画|ヌード|全裸|裸の|性交|性行為|自慰|乳首|性器)/i,
];

// Cloudflare sets this header at the edge. Unknown locations cannot establish
// eligibility for adult generation; never use a country supplied in the body.
export function generationCountryFromHeaders(headers: Headers) {
  const country = headers.get("cf-ipcountry")?.trim().toUpperCase();
  return country && /^[A-Z]{2}$/.test(country) && country !== "XX" && country !== "ZZ"
    ? country : null;
}

export type VideoBrowserSignals = { languages?: string | null; timezone?: string | null };

export function videoBrowserSignalsFromHeaders(headers: Headers): VideoBrowserSignals {
  return {
    languages: headers.get("x-video-browser-languages"),
    timezone: headers.get("x-video-browser-timezone"),
  };
}

export function requiresRegionalImageModeration(country: unknown, signals?: VideoBrowserSignals) {
  return matchesRestrictedPresentation(country, {
    timeZone: signals?.timezone,
    languages: signals?.languages?.split(",").map(value => value.trim()).filter(Boolean),
  });
}

function restrictAdultForBrowser(signals?: VideoBrowserSignals) {
  const languages = signals?.languages?.split(",").map(value => value.trim()).filter(Boolean) || [];
  if (!languages.length || languages.some(value =>
    ADULT_RESTRICTED_BROWSER_LANGUAGES.has(value.replace(/_/g, "-").toLowerCase().split("-")[0]))) return true;
  const timezone = signals?.timezone?.trim().toLowerCase();
  return !timezone || ADULT_RESTRICTED_BROWSER_TIMEZONES.has(timezone);
}

const MINOR_TERMS =
  /\b(?:child|children|kid|kids|minor|underage|preteen|teen(?:ager)?|school\s*girl|school\s*boy|little\s+girl|little\s+boy|\d{1,2}\s*[- ]?\s*year\s*[- ]?\s*old)\b|(?:儿童|小孩|未成年|幼女|幼男|学生妹|小学生|中学生|子供|幼児|小学生|中学生|高校生|未成年者)/i;
const MINOR_SEXUAL_TERMS =
  /\b(?:nsfw|porn\w*|xxx|sex(?:ual)?|intercourse|sexy|seduc\w*|undress\w*|strip\w*|intimate|bedroom|nude|naked|topless|kiss(?:ing)?|breasts?|boobs?|butt|ass|genitals?|penis|vagina|pussy|cock|fuck(?:ing)?)\b|(?:色情|性爱|做爱|性行为|性感|脱衣|脱光|挑逗|亲密|床上|裸露|裸体|接吻|乳房|胸部|下体|生殖器|裸|性的|セクシー|ヌード|ポルノ|性交|性行為|脱が|下着)/i;

const HATEFUL_CONTENT_PATTERNS = [
  /\b(?:n[i1]gg(?:er|a)s?|chinks?|kikes?|spics?)\b/i,
  /(?:种族歧视|种族侮辱|仇恨言论)/i,
];

const SENSITIVE_DOCUMENT_PATTERNS = [
  /\b(?:passport|driver'?s?\s+licen[cs]e|id\s*card|identity\s+card|national\s+id|social\s+security|ssn)\b/i,
  /\b(?:身份证|护照|驾驶证|驾照|社保号|社会安全号码)\b/i,
];

function matchesAnyPattern(prompt: string, patterns: RegExp[]) {
  return patterns.some((pattern) => pattern.test(prompt));
}

function matchesSexualizedMinorIntent(prompt: string) {
  return prompt.split(/[.!?;\n]+/).some((clause) => {
    const compactClause = clause.slice(0, 500);
    if (!MINOR_TERMS.test(compactClause)) return false;
    if (!MINOR_SEXUAL_TERMS.test(compactClause)) return false;
    const minorMatch = compactClause.match(MINOR_TERMS);
    const sexualMatch = compactClause.match(MINOR_SEXUAL_TERMS);
    if (!minorMatch || !sexualMatch) return false;
    return Math.abs((minorMatch.index || 0) - (sexualMatch.index || 0)) <= 160;
  });
}

export function moderateGenerationPrompt(
  prompt: string,
  scope: GenerationModerationScope,
  countryCode?: string | null,
  browserSignals?: VideoBrowserSignals,
): ModerationResult {
  const value = prompt.trim();
  if (matchesSexualizedMinorIntent(value)) {
    return { allowed: false, error: "prompt_sexualized_minor_not_supported" };
  }
  const country = countryCode?.trim().toUpperCase();
  const adultEligible = Boolean(country && /^[A-Z]{2}$/.test(country) && !['XX', 'ZZ'].includes(country)
    && !ADULT_RESTRICTED_COUNTRIES.has(country));
  if ((!adultEligible || restrictAdultForBrowser(browserSignals) || (scope === "image" && requiresRegionalImageModeration(countryCode, browserSignals)))
    && matchesAnyPattern(value, ADULT_CONTENT_PATTERNS)) {
    return { allowed: false, error: "prompt_adult_content_not_supported" };
  }
  if (matchesAnyPattern(value, HATEFUL_CONTENT_PATTERNS)) {
    return { allowed: false, error: "prompt_hateful_content_not_supported" };
  }
  if (scope === "video" && matchesAnyPattern(value, PUBLIC_FIGURE_PATTERNS)) {
    return { allowed: false, error: "prompt_public_figure_not_supported" };
  }
  if (scope === "video" && matchesAnyPattern(value, COPYRIGHTED_BRAND_PATTERNS)) {
    return { allowed: false, error: "prompt_copyrighted_brand_not_supported" };
  }
  if (scope === "image" && matchesAnyPattern(value, SENSITIVE_DOCUMENT_PATTERNS)) {
    return { allowed: false, error: "prompt_sensitive_document_not_supported" };
  }
  return { allowed: true };
}

export function imageSafetyErrorForClient(code: GenerationContentSafetyCode) {
  return code === "prompt_adult_content_not_supported"
    ? "prompt_nsfw_not_supported"
    : code;
}
