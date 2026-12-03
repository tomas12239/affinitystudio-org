export const REPLICATE_CREATE_MAX_ATTEMPTS = 3;

type ParsedResponse = {
  status: number;
  payload: Record<string, unknown>;
  nonJsonMessage?: string;
  attempts?: number;
};

function safeHeader(value: string | null) {
  return value?.replace(/[^a-zA-Z0-9_.:-]/g, "").slice(0, 120) || undefined;
}

export function assertPublicHttpsWebhookBaseUrl(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("replicate_webhook_requires_public_https");
  }
  const host = url.hostname.toLowerCase();
  const octets = host.split(".").map(Number);
  const ipv4 = octets.length === 4 && octets.every((n) => Number.isInteger(n) && n >= 0 && n <= 255);
  const privateIpv4 = ipv4 && (
    octets[0] === 0 || octets[0] === 10 || octets[0] === 127 ||
    (octets[0] === 169 && octets[1] === 254) ||
    (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) ||
    (octets[0] === 192 && octets[1] === 168)
  );
  if (url.protocol !== "https:" || !host || url.username || url.password ||
      host === "localhost" || host.endsWith(".localhost") ||
      host === "[::1]" || host.startsWith("[fc") || host.startsWith("[fd") ||
      host.startsWith("[fe80:") || host === "metadata.google.internal" ||
      host === "host.docker.internal" || privateIpv4) {
    throw new Error("replicate_webhook_requires_public_https");
  }
  return url.origin;
}

export async function readReplicateResponse(response: Response, operation: string, generationId?: string): Promise<ParsedResponse> {
  const raw = await response.text();
  if (!raw) return { status: response.status, payload: {} };
  try {
    const parsed: unknown = JSON.parse(raw);
    return { status: response.status, payload: parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed as Record<string, unknown> : { detail: parsed } };
  } catch {
    let fingerprint = "unavailable";
    try {
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw.slice(0, 8192)));
      fingerprint = Array.from(new Uint8Array(digest).slice(0, 8), (byte) => byte.toString(16).padStart(2, "0")).join("");
    } catch { /* Diagnostics must not change the provider outcome. */ }
    const requestId = safeHeader(response.headers.get("x-request-id"));
    const cfRay = safeHeader(response.headers.get("cf-ray"));
    const nonJsonMessage = `replicate_non_json_response:${response.status};request_id=${requestId || "none"};cf_ray=${cfRay || "none"};fingerprint=${fingerprint};body_length=${raw.length}`;
    console.warn("[Replicate] non_json_response", {
      operation, generationId, status: response.status, requestId, cfRay,
      contentType: safeHeader(response.headers.get("content-type")),
      bodyLength: raw.length, fingerprint,
    });
    return { status: response.status, payload: {}, nonJsonMessage };
  }
}

export async function postReplicateCreate(input: {
  endpoint: string;
  headers: Record<string, string>;
  body: string;
  timeoutMs: number;
  operation: string;
  generationId?: string;
  existingPredictionId?: () => Promise<string | undefined>;
  maxAttempts?: number;
}): Promise<ParsedResponse> {
  const maxAttempts = Math.min(REPLICATE_CREATE_MAX_ATTEMPTS, Math.max(1, input.maxAttempts ?? REPLICATE_CREATE_MAX_ATTEMPTS));
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    // A thrown fetch or body-read error leaves creation outcome unknown. Never resend it.
    const response = await fetch(input.endpoint, {
      method: "POST", headers: input.headers, body: input.body,
      signal: AbortSignal.timeout(input.timeoutMs),
    });
    const result = await readReplicateResponse(response, input.operation, input.generationId);
    result.attempts = attempt;
    if (typeof result.payload.id === "string" && result.payload.id) return result;
    if (response.status < 500 || response.status > 599 || attempt === maxAttempts) return result;
    console.warn("[Replicate] create_retry", {
      operation: input.operation, generationId: input.generationId,
      attempt, status: response.status,
      providerRequestId: safeHeader(response.headers.get("x-request-id")),
    });
    await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
    const existingId = await input.existingPredictionId?.();
    if (existingId) return { status: 202, payload: { id: existingId, status: "processing" }, attempts: attempt };
  }
  throw new Error("replicate_create_retries_exhausted");
}
