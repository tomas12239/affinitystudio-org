import "server-only";

import { createHmac } from "node:crypto";

import { REDDIT_REWARD_CREDITS } from "@/lib/reddit-reward-review";

export type RedditReviewNotification = {
  reviewId: string;
  userUuid: string;
  userEmail: string;
  redditUrl: string;
  shareUrl: string;
  mediaType: "image" | "video";
  modelLabel?: string;
  source?: string;
  submittedAt: string;
};

function buildSignature(secret: string, timestamp: string) {
  const stringToSign = `${timestamp}\n${secret}`;
  return createHmac("sha256", stringToSign).update("").digest("base64");
}

export function buildFeishuRedditReviewPayload(
  input: RedditReviewNotification,
  signingSecret?: string,
) {
  const timestamp = Math.floor(Date.now() / 1_000).toString();
  const payload = {
    msg_type: "post",
    content: {
      post: {
        zh_cn: {
          title: `Reddit 奖励审核 · ${REDDIT_REWARD_CREDITS} credits`,
          content: [
            [{ tag: "text", text: `审核编号：${input.reviewId}` }],
            [{ tag: "text", text: `用户邮箱：${input.userEmail}` }],
            [{ tag: "text", text: `用户 ID：${input.userUuid}` }],
            [
              {
                tag: "text",
                text: `作品类型：${input.mediaType}${
                  input.modelLabel ? ` · ${input.modelLabel}` : ""
                }`,
              },
            ],
            [{ tag: "text", text: `来源：${input.source || "unknown"}` }],
            [{ tag: "text", text: `提交时间：${input.submittedAt}` }],
            [
              { tag: "a", text: "打开 Reddit 帖子", href: input.redditUrl },
              { tag: "text", text: "  ·  " },
              { tag: "a", text: "打开分享作品", href: input.shareUrl },
            ],
            [
              {
                tag: "text",
                text: `待人工审核；通过后手动发放 ${REDDIT_REWARD_CREDITS} credits。`,
              },
            ],
          ],
        },
      },
    },
  } as Record<string, unknown>;

  if (signingSecret) {
    payload.timestamp = timestamp;
    payload.sign = buildSignature(signingSecret, timestamp);
  }

  return payload;
}

export async function sendFeishuRedditReview(
  input: RedditReviewNotification,
) {
  const webhookUrl = process.env.FEISHU_REDDIT_REVIEW_WEBHOOK_URL?.trim();
  if (!webhookUrl) throw new Error("feishu_webhook_not_configured");

  const parsedWebhook = new URL(webhookUrl);
  if (
    parsedWebhook.protocol !== "https:" ||
    parsedWebhook.hostname !== "open.feishu.cn" ||
    !parsedWebhook.pathname.startsWith("/open-apis/bot/v2/hook/")
  ) {
    throw new Error("feishu_webhook_invalid");
  }

  const response = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(
      buildFeishuRedditReviewPayload(
        input,
        process.env.FEISHU_REDDIT_REVIEW_SIGNING_SECRET?.trim(),
      ),
    ),
    signal: AbortSignal.timeout(8_000),
  });
  const result = (await response.json().catch(() => null)) as
    | { code?: number; StatusCode?: number; statusCode?: number; msg?: string }
    | null;
  const successCode = result?.code ?? result?.StatusCode ?? result?.statusCode;

  if (!response.ok || successCode !== 0) {
    throw new Error(`feishu_delivery_failed:${response.status}:${successCode}`);
  }
}
