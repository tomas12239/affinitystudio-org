import type {
  StockImageCandidate,
  StockImageProvider,
} from "@/types/stock-image";

function parseBoolean(value: string | undefined) {
  return ["1", "true", "yes", "on"].includes(
    (value || "").trim().toLowerCase(),
  );
}

export function isStockImageDeliveryAllowed(provider: StockImageProvider) {
  if (provider === "pexels") return true;

  // Pixabay stays available as an adapter, but direct standalone delivery is
  // opt-in because its API/content terms need a product-specific rights review.
  return parseBoolean(process.env.STOCK_IMAGE_ALLOW_PIXABAY_STANDALONE);
}

export function getStockImageAttribution(candidate: StockImageCandidate) {
  const providerName = candidate.provider === "pexels" ? "Pexels" : "Pixabay";
  const authorPrefix = candidate.authorName
    ? `${candidate.provider === "pexels" ? "Photo" : "Image"} by ${candidate.authorName} on `
    : "Image from ";

  return {
    text: `${authorPrefix}${providerName}`,
    url: candidate.providerPageUrl,
    required: true,
    standaloneDeliveryAllowed: isStockImageDeliveryAllowed(candidate.provider),
  };
}
