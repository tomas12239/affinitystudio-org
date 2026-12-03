import { NextRequest } from "next/server";
import { handleGrokImagine15Webhook } from "@/services/kie-grok-fallback-webhook";

export const runtime = "nodejs";

export async function POST(
  request: NextRequest,
  context: {
    params: Promise<{ taskId: string; attemptNo: string; token: string }>;
  }
) {
  const params = await context.params;
  return handleGrokImagine15Webhook(request, params);
}
