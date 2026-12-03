import { NextRequest, NextResponse } from "next/server";
import { POST as handleKieVideoWebhook } from "@/app/api/kie-video-webhook/route";
import { verifySignedKieVeoWebhookUrl } from "@/services/kie-veo-webhook-signing";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    if (!verifySignedKieVeoWebhookUrl(request.nextUrl)) {
      return NextResponse.json(
        { success: false, error: "invalid_callback_signature" },
        { status: 401 }
      );
    }
  } catch {
    return NextResponse.json(
      { success: false, error: "callback_signature_unavailable" },
      { status: 503 }
    );
  }
  return handleKieVideoWebhook(request);
}
