import { NextRequest } from "next/server";
import { faceSwapWebhook } from "@/lib/face-swap/http";
export const runtime = "nodejs";
export async function POST(req: NextRequest) { return faceSwapWebhook(req); }
