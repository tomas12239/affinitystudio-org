import { NextRequest } from "next/server";
import { generateFaceSwap } from "@/lib/face-swap/http";
export const runtime = "nodejs";
export async function POST(req: NextRequest) { return generateFaceSwap(req); }
