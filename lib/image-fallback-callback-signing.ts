import { createHmac, timingSafeEqual } from "node:crypto";

const SIGNATURE_NAMESPACE = "kie:image:fallback:v1";
const ROUTED_SIGNATURE_NAMESPACE = "image:routed:v1";

function signingSecret() {
  // KIE_API_KEY is compatibility-only so existing deployments can roll out
  // before a dedicated secret is configured.
  return (
    process.env.IMAGE_WEBHOOK_SIGNING_SECRET?.trim() ||
    process.env.KIE_API_KEY?.trim() ||
    ""
  );
}

function tokenPayload(generationId: string, attemptNo: number) {
  return `${SIGNATURE_NAMESPACE}:${generationId}:${attemptNo}`;
}

export function createImageFallbackCallbackToken(
  generationId: string,
  attemptNo: number
) {
  const secret = signingSecret();
  if (!secret) throw new Error("missing_image_webhook_signing_secret");
  return createHmac("sha256", secret)
    .update(tokenPayload(generationId, attemptNo))
    .digest("hex");
}

export function verifyImageFallbackCallbackToken(
  generationId: string,
  attemptNo: number,
  token: string
) {
  if (!token) return false;
  let expected: string;
  try {
    expected = createImageFallbackCallbackToken(generationId, attemptNo);
  } catch {
    return false;
  }
  const actualBuffer = Buffer.from(token);
  const expectedBuffer = Buffer.from(expected);
  return (
    actualBuffer.length === expectedBuffer.length &&
    timingSafeEqual(actualBuffer, expectedBuffer)
  );
}

export function buildImageFallbackCallbackUrl(
  generationId: string,
  attemptNo: number
) {
  const baseUrl =
    process.env.NEXT_PUBLIC_WEB_URL?.trim() ||
    process.env.NEXT_PUBLIC_BASE_URL?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (!baseUrl) throw new Error("missing_public_web_url");

  const token = createImageFallbackCallbackToken(generationId, attemptNo);
  return new URL(
    `/api/webhooks/kie/image/${encodeURIComponent(generationId)}/${attemptNo}/${token}`,
    baseUrl
  ).toString();
}

export function createRoutedImageCallbackToken(
  provider: string,
  generationId: string,
  attemptNo: number,
) {
  const secret = signingSecret();
  if (!secret) throw new Error("missing_image_webhook_signing_secret");
  return createHmac("sha256", secret)
    .update(`${ROUTED_SIGNATURE_NAMESPACE}:${provider}:${generationId}:${attemptNo}`)
    .digest("hex");
}

export function verifyRoutedImageCallbackToken(
  provider: string,
  generationId: string,
  attemptNo: number,
  token: string,
) {
  if (!token) return false;
  let expected: string;
  try {
    expected = createRoutedImageCallbackToken(provider, generationId, attemptNo);
  } catch {
    return false;
  }
  const actualBuffer = Buffer.from(token);
  const expectedBuffer = Buffer.from(expected);
  return (
    actualBuffer.length === expectedBuffer.length &&
    timingSafeEqual(actualBuffer, expectedBuffer)
  );
}
