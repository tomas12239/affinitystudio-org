import { createHmac, timingSafeEqual } from "crypto";

function secret() {
  return (
    process.env.AGNES_VIDEO_WEBHOOK_SECRET ||
    process.env.VIDEO_WEBHOOK_SIGNING_SECRET ||
    ""
  );
}

export function signAgnesVideoWebhookTask(taskId: string) {
  const value = secret();
  if (!value) return "";
  return createHmac("sha256", value).update(taskId).digest("hex");
}

export function verifyAgnesVideoWebhookTask(taskId: string, token: string) {
  const expected = signAgnesVideoWebhookTask(taskId);
  if (!expected || !token || expected.length !== token.length) return false;
  return timingSafeEqual(Buffer.from(expected), Buffer.from(token));
}

export function buildAgnesVideoWebhookUrl(taskId: string) {
  const origin = (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.APP_URL ||
    process.env.NEXT_PUBLIC_WEB_URL ||
    ""
  ).replace(/\/$/, "");
  const token = signAgnesVideoWebhookTask(taskId);
  if (!origin || !token) return "";
  return `${origin}/api/agnes-video/webhook/${encodeURIComponent(taskId)}/${token}/`;
}
