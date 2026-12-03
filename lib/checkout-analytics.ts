import type { CheckoutAnalyticsContext } from "@/lib/analytics";

const ALLOWED_FIELDS = [
  "source",
  "reason",
  "page_path",
  "tool",
  "pricing_surface",
  "modal_variant",
  "device_type",
  "locale",
  "pricing_group",
  "product_id",
  "payment_method",
] as const;

function cleanField(value: unknown, maxLength: number) {
  if (typeof value !== "string") return undefined;
  const cleaned = value.replace(/[\u0000-\u001F\u007F]/g, "").trim();
  return cleaned ? cleaned.slice(0, maxLength) : undefined;
}

export function sanitizeCheckoutAnalyticsContext(
  input: unknown,
): CheckoutAnalyticsContext | undefined {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return undefined;
  }

  const source = input as Record<string, unknown>;
  const result: CheckoutAnalyticsContext = {};
  for (const field of ALLOWED_FIELDS) {
    const cleaned = cleanField(source[field], field === "page_path" ? 300 : 100);
    if (cleaned) result[field] = cleaned as never;
  }

  return Object.keys(result).length ? result : undefined;
}
