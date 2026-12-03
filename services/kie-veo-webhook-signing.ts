import { createHmac, timingSafeEqual } from "node:crypto";

const SIGNATURE_PAYLOAD = "kie:veo31:webhook:v1";
const SIGNED_PATH_PREFIX = "/api/webhooks/kie/veo31/";

function signingSecret() {
  return process.env.VIDEO_WEBHOOK_SIGNING_SECRET || process.env.KIE_API_KEY || "";
}

function expectedToken() {
  const secret = signingSecret();
  if (!secret) throw new Error("missing_video_webhook_signing_secret");
  return createHmac("sha256", secret).update(SIGNATURE_PAYLOAD).digest("hex");
}

export function buildSignedKieVeoWebhookUrl(rawUrl: string) {
  const webhook = new URL(rawUrl);
  webhook.search = "";
  webhook.pathname = `${SIGNED_PATH_PREFIX}${expectedToken()}`;
  return webhook.toString();
}

export function verifySignedKieVeoWebhookUrl(url: URL) {
  const token = url.pathname.startsWith(SIGNED_PATH_PREFIX)
    ? decodeURIComponent(url.pathname.slice(SIGNED_PATH_PREFIX.length))
    : url.searchParams.get("token") || "";
  if (!token) return false;

  const expected = expectedToken();
  const actualBuffer = Buffer.from(token);
  const expectedBuffer = Buffer.from(expected);
  return actualBuffer.length === expectedBuffer.length && timingSafeEqual(actualBuffer, expectedBuffer);
}
