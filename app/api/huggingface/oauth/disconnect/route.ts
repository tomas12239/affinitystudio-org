import { NextResponse } from "next/server";
import { clearHfSessionCookie } from "@/lib/huggingface-oauth";

export const dynamic = "force-dynamic";

export async function POST() {
  const response = NextResponse.json({ success: true });
  clearHfSessionCookie(response);
  return response;
}
