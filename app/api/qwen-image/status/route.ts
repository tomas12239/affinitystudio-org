import { NextRequest } from "next/server";
import { getSelectedImageStatus } from "@/lib/selected-image/http";
export const runtime = "nodejs";
export async function GET(req: NextRequest) { return getSelectedImageStatus("qwen-image", req); }
