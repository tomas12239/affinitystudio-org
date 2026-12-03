import { NextRequest } from "next/server";

import { BACKGROUND_REMOVER_CONFIG } from "@/lib/replicate-image-tool-provider";
import { trackReplicateImageToolDownload } from "@/lib/replicate-image-tool-routes";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  return trackReplicateImageToolDownload(req, BACKGROUND_REMOVER_CONFIG);
}
