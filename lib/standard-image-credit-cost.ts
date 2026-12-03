// Pricing for the standard image editor only; safe for its public client bundle.
export function standardImageCreditCost(model?: unknown): number {
  return model === "seedream-5-flash" ? 15 : 10;
}
