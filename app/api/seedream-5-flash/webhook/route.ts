import { NextRequest } from "next/server";
import { selectedImageWebhook } from "@/lib/selected-image/http";
export const runtime = "nodejs";
export async function POST(req: NextRequest) { return selectedImageWebhook("seedream-5-flash", req); }
