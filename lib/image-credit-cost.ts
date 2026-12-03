import "server-only";
import { standardImageCreditCost } from "./standard-image-credit-cost";
import { FACE_SWAP_CREDITS } from "./face-swap/credits";

export { FACE_SWAP_CREDITS };
// Authoritative server pricing; never accept a price from the client.
export function imageCreditCost(model?: unknown): number {
  return model === "face-swap" ? FACE_SWAP_CREDITS : standardImageCreditCost(model);
}
