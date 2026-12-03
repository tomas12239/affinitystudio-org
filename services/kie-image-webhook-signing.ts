import { createHmac, timingSafeEqual } from "node:crypto";

function expectedToken() {
  const secret = process.env.KIE_API_KEY || "";
  if (!secret) throw new Error("kie_api_key_missing");
  return createHmac("sha256", secret)
    .update("kie:image:webhook:v1")
    .digest("hex");
}

export function buildSignedKieImageWebhookUrl(rawUrl: string) {
  const url = new URL(rawUrl);
  url.searchParams.set("image_token", expectedToken());
  return url.toString();
}

export function verifySignedKieImageWebhookUrl(url: URL) {
  const actual = url.searchParams.get("image_token") || "";
  if (!actual) return false;
  const expected = expectedToken();
  const a = Buffer.from(actual);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
