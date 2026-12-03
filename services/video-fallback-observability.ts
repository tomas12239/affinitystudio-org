const SECRET_VALUE =
  /((?:api[_-]?key|token|secret|signature|authorization)\s*[:=]\s*)(["']?)[^\s,"'&]+\2/gi;
const SECRET_QUERY = /([?&](?:api[_-]?key|token|secret|signature)=)[^&\s]+/gi;
const BEARER = /\bBearer\s+[^\s,;]+/gi;
const JWT = /\beyJ[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g;
const SIGNED_CALLBACK =
  /(\/api\/webhooks\/kie\/(?:grok-imagine-15|veo31)\/[^\s/?]+(?:\/\d+)?\/)[^\s/?]+/gi;

export function sanitizeProviderText(value: unknown, maxLength = 500) {
  let text: string;
  try {
    text = value instanceof Error
      ? value.message
      : typeof value === "string"
        ? value
        : JSON.stringify(value ?? "");
  } catch {
    text = String(value ?? "");
  }

  const sanitized = text
    .replace(BEARER, "Bearer [REDACTED]")
    .replace(JWT, "[REDACTED_JWT]")
    .replace(SECRET_VALUE, "$1[REDACTED]")
    .replace(SECRET_QUERY, "$1[REDACTED]")
    .replace(SIGNED_CALLBACK, "$1[REDACTED]");
  return sanitized.length > maxLength
    ? `${sanitized.slice(0, maxLength)}...`
    : sanitized;
}
