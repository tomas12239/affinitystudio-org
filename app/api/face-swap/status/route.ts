import { NextRequest } from "next/server";
import { getFaceSwapStatus } from "@/lib/face-swap/http";
export const runtime = "nodejs";
export async function GET(req: NextRequest) { return getFaceSwapStatus(req); }
