/** Fixed image-only tool; never enters the image-generation model router. */
export const FACE_SWAP_RUNTIME = "face-swap-v1" as const;
export const FACE_SWAP_MODEL = "face-swap" as const;
export const WAVESPEED_MODEL = "wavespeed-ai/image-face-swap";
export const REPLICATE_MODEL = "cdingram/face-swap";
export const REPLICATE_VERSION = "d1d6ea8c8be89d664a07a457526f7128109dee7030fdac424788d762c71ed111";
export type FaceSwapProvider = "wavespeed" | "replicate";
export function faceSwapPlan() {
  const primary = { provider: "wavespeed" as const, model: WAVESPEED_MODEL };
  return [primary, primary, { provider: "replicate" as const, model: REPLICATE_MODEL }];
}
