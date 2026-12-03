type ModelPageStructuredDataOptions = {
  baseUrl: string;
  pageUrl: string;
  name: string;
  description: string;
  featureList: string[];
  homeLabel?: string;
  categoryLabel?: string;
  currentLabel?: string;
  startingPrice?: string;
  priceCurrency?: string;
};

type VideoObjectStructuredDataOptions = {
  pageUrl: string;
  name: string;
  description: string;
  thumbnailUrl: string;
  contentUrl: string;
  uploadDate: string;
};

export function buildBreadcrumbStructuredData({
  baseUrl,
  pageUrl,
  homeLabel = "Home",
  categoryLabel = "AI Tools",
  currentLabel,
}: {
  baseUrl: string;
  pageUrl: string;
  homeLabel?: string;
  categoryLabel?: string;
  currentLabel: string;
}) {
  const normalizedBaseUrl = baseUrl.replace(/\/+$/, "");

  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: homeLabel,
        item: `${normalizedBaseUrl}/`,
      },
      {
        "@type": "ListItem",
        position: 2,
        name: categoryLabel,
      },
      {
        "@type": "ListItem",
        position: 3,
        name: currentLabel,
        item: pageUrl,
      },
    ],
  };
}

export function buildModelPageStructuredData({
  baseUrl,
  pageUrl,
  name,
  description,
  featureList,
  homeLabel = "Home",
  categoryLabel = "AI Tools",
  currentLabel = name,
  startingPrice,
  priceCurrency = "USD",
}: ModelPageStructuredDataOptions) {
  const normalizedBaseUrl = baseUrl.replace(/\/+$/, "");

  return {
    webApplication: {
      "@context": "https://schema.org",
      "@type": "WebApplication",
      "@id": `${pageUrl}#web-application`,
      name,
      description,
      url: pageUrl,
      applicationCategory: "MultimediaApplication",
      operatingSystem: "Web",
      browserRequirements:
        "Requires a modern web browser with JavaScript enabled.",
      provider: {
        "@type": "Organization",
        "@id": `${normalizedBaseUrl}/#organization`,
        name: "AffinityStudio",
        url: `${normalizedBaseUrl}/`,
      },
      offers: {
        "@type": "Offer",
        url: `${normalizedBaseUrl}/pricing/`,
        description: "Free credits and paid plans are available.",
        ...(startingPrice !== undefined
          ? {
              price: startingPrice,
              priceCurrency,
            }
          : {}),
      },
      featureList,
    },
    breadcrumb: buildBreadcrumbStructuredData({
      baseUrl: normalizedBaseUrl,
      pageUrl,
      homeLabel,
      categoryLabel,
      currentLabel,
    }),
  };
}

export function buildVideoObjectStructuredData({
  pageUrl,
  name,
  description,
  thumbnailUrl,
  contentUrl,
  uploadDate,
}: VideoObjectStructuredDataOptions) {
  return {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    "@id": `${pageUrl}#featured-video`,
    name,
    description,
    thumbnailUrl,
    uploadDate,
    contentUrl,
    mainEntityOfPage: pageUrl,
  };
}
