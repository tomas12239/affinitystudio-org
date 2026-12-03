import { NextRequest } from "next/server";
import { generateSelectedImage } from "@/lib/selected-image/http";
export const runtime = "nodejs";
export async function POST(req: NextRequest) { return generateSelectedImage("qwen-image", req); }
