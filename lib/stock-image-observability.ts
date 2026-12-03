type StockImageLogLevel = "info" | "warn" | "error";

export async function hashStockImageUser(userUuid: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(userUuid),
  );
  return Array.from(new Uint8Array(digest))
    .slice(0, 6)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export function getStockImageErrorCode(error: unknown) {
  const raw = error instanceof Error ? error.message : "unknown_error";
  return raw
    .replace(/https?:\/\/\S+/gi, "[url]")
    .replace(/[?&](?:key|token|authorization)=[^\s&]+/gi, "")
    .slice(0, 160);
}

export function logStockImageEvent(
  level: StockImageLogLevel,
  event: string,
  details: Record<string, string | number | boolean | undefined>,
) {
  const payload = JSON.stringify({
    scope: "stock_image_fallback",
    event,
    ...details,
  });
  console[level](payload);
}
