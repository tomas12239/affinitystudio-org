import { NextRequest } from "next/server";

import { BACKGROUND_REMOVER_CONFIG } from "@/lib/replicate-image-tool-provider";
import { getReplicateImageToolGenerationStatus } from "@/lib/replicate-image-tool-routes";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  return getReplicateImageToolGenerationStatus(req, BACKGROUND_REMOVER_CONFIG);
}
