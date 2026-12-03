import { claimProviderRequestSlot, extendProviderCooldown } from "@/models/video-task";
import { AgnesVideoRequestError } from "@/services/agnes-video";

export const AGNES_REQUEST_MIN_INTERVAL_MS = 13_000;
export const AGNES_REQUEST_SLOT_KEY = "agnes:video-api";

export async function tryClaimAgnesRequestSlot(accountId: "primary" | "secondary" = "primary") {
  return claimProviderRequestSlot({
    providerKey: accountId === "primary" ? AGNES_REQUEST_SLOT_KEY : `${AGNES_REQUEST_SLOT_KEY}:secondary`,
    minIntervalMs: AGNES_REQUEST_MIN_INTERVAL_MS,
  });
}

export async function requireAgnesSubmissionSlot(accountId: "primary" | "secondary" = "primary") {
  if (await tryClaimAgnesRequestSlot(accountId)) return;
  throw new AgnesVideoRequestError(
    "agnes_shared_rate_limited",
    429,
    false,
    AGNES_REQUEST_MIN_INTERVAL_MS,
  );
}

export async function coolDownAgnesAccount(accountId: "primary" | "secondary", delayMs: number) {
  await extendProviderCooldown(accountId === "primary" ? AGNES_REQUEST_SLOT_KEY : `${AGNES_REQUEST_SLOT_KEY}:secondary`, delayMs);
}
