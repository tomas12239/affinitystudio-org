import "server-only";
import type { ImageGeneration } from "@/types/image-generation";
import { isSelectedImageModel, selectedImageEndpoints } from "@/lib/selected-image/catalog";

// Enrich only the authenticated user's returned records, not a public feature catalog.
export function presentImageGeneration(item: ImageGeneration): ImageGeneration {
  const model = item.request_params?.requestedModel || item.model;
  const special = model === "face-swap";
  return { ...item, presentation: {
    modelLabel: special ? "Face Swap" : model,
    modeLabel: special ? "Face Swap" : item.request_params?.mode === "edit" ? "Edit" : "Text to Image",
    hideRegenerate: special,
    statusEndpoint: special ? "/api/face-swap/status" : isSelectedImageModel(model) ? selectedImageEndpoints(model).status : "/api/image-generation-status",
  } };
}
