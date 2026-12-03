/** Explicit model selection. Never route these IDs through the legacy image router. */
export type SelectedImageModel = "qwen-image" | "seedream-5-flash";
export type SelectedImageMode = "t2i" | "edit";
export type SelectedImageProvider = "runware" | "kie";
export const SELECTED_IMAGE_RUNTIME = "selected-image-v1" as const;
export const isSelectedImageModel = (value: unknown): value is SelectedImageModel =>
  value === "qwen-image" || value === "seedream-5-flash";
export const selectedImageEndpoints = (model: SelectedImageModel) => ({
  generate: `/api/${model}/generate` as const,
  status: `/api/${model}/status` as const,
});
export const referenceLimit = (model: SelectedImageModel) => model === "qwen-image" ? 1 : 8;
export function selectedImagePlan(model: SelectedImageModel, mode: SelectedImageMode) {
  const edit = mode === "edit";
  const primary = model === "qwen-image"
    ? { provider: "runware" as const, model: edit ? "runware:108@20" : "runware:108@1" }
    : { provider: "kie" as const, model: edit ? "seedream/5-flash-image-to-image" : "seedream/5-flash-text-to-image" };
  const fallback = model === "qwen-image"
    ? { provider: "kie" as const, model: edit ? "qwen/image-edit" : "qwen/text-to-image" }
    : { provider: "runware" as const, model: "bytedance:seedream@5.0-flash" };
  return [primary, primary, fallback]; // one bounded primary retry, then same-model fallback
}
export const IMAGE_DIMENSIONS: Record<string, [number, number]> = {
  "1:1": [1024,1024], "16:9": [1344,768], "9:16": [768,1344],
  "4:3": [1152,864], "3:4": [864,1152], "3:2": [1248,832],
  "2:3": [832,1248], "5:4": [1120,896], "4:5": [896,1120], "21:9": [1536,656],
};
