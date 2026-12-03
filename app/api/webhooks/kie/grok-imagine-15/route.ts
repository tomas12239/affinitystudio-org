import { NextRequest } from "next/server";
import { handleGrokImagine15Webhook } from "@/services/kie-grok-fallback-webhook";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  return handleGrokImagine15Webhook(request);
}
