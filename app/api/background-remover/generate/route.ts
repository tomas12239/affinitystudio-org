import { NextRequest } from "next/server";

import { BACKGROUND_REMOVER_CONFIG } from "@/lib/replicate-image-tool-provider";
import { createReplicateImageToolGeneration } from "@/lib/replicate-image-tool-routes";

export const runtime = "nodejs";

async function generateWithoutModeration(req: NextRequest) {
  return createReplicateImageToolGeneration(req, BACKGROUND_REMOVER_CONFIG);
}

export async function POST(req: NextRequest) {
  return generateWithoutModeration(req);
}
