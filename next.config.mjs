import bundleAnalyzer from "@next/bundle-analyzer";
import createNextIntlPlugin from "next-intl/plugin";
import mdx from "@next/mdx";

const withBundleAnalyzer = bundleAnalyzer({
  enabled: process.env.ANALYZE === "true",
});

const withNextIntl = createNextIntlPlugin();

const withMDX = mdx({
  options: {
    remarkPlugins: [],
    rehypePlugins: [],
  },
});

const releaseSha = (process.env.NEXT_PUBLIC_RELEASE_SHA || "").trim();

/** @type {import('next').NextConfig} */
const nextConfig = {
  ...(releaseSha ? { deploymentId: releaseSha } : {}),
  env: {
    NEXT_PUBLIC_BASE_URL:
      process.env.NEXT_PUBLIC_BASE_URL ?? "https://www.affinitystudio.org",
    NEXT_PUBLIC_PROJECT_NAME:
      process.env.NEXT_PUBLIC_PROJECT_NAME ?? "AffinityStudio",
    NEXT_PUBLIC_AUTH_GOOGLE_ID:
      process.env.NEXT_PUBLIC_AUTH_GOOGLE_ID ||
      "26739465338-hi315nui84qjuv9upe4ahoe3pr8h1slt.apps.googleusercontent.com",
    NEXT_PUBLIC_AUTH_GOOGLE_ENABLED:
      process.env.NEXT_PUBLIC_AUTH_GOOGLE_ENABLED ?? "true",
    NEXT_PUBLIC_AUTH_GOOGLE_ONE_TAP_ENABLED:
      process.env.NEXT_PUBLIC_AUTH_GOOGLE_ONE_TAP_ENABLED ?? "true",
    NEXT_PUBLIC_AUTH_GITHUB_ENABLED:
      process.env.NEXT_PUBLIC_AUTH_GITHUB_ENABLED ?? "false",
    NEXT_PUBLIC_DEFAULT_THEME:
      process.env.NEXT_PUBLIC_DEFAULT_THEME ?? "dark",
    NEXT_PUBLIC_USE_PRICING_MODAL:
      process.env.NEXT_PUBLIC_USE_PRICING_MODAL ?? "true",
    NEXT_PUBLIC_CLINK_CHECKOUT_ENABLED:
      process.env.NEXT_PUBLIC_CLINK_CHECKOUT_ENABLED ?? "false",
    NEXT_PUBLIC_ANYWAY_CHECKOUT_ENABLED:
      process.env.NEXT_PUBLIC_ANYWAY_CHECKOUT_ENABLED ?? "true",
    NEXT_PUBLIC_GOOGLE_ANALYTICS_ID:
      process.env.NEXT_PUBLIC_GOOGLE_ANALYTICS_ID ?? "G-TMQ61JC27P",
  },
  distDir: process.env.NEXT_DIST_DIR || ".next",
  output: "standalone",
  trailingSlash: true,
  reactStrictMode: true,
  poweredByHeader: false,
  compress: true,
  pageExtensions: ["ts", "tsx", "js", "jsx", "md", "mdx"],
  images: {
    unoptimized: true,
    remotePatterns: [
      { protocol: "https", hostname: "www.affinitystudio.org" },
      { protocol: "https", hostname: "affinitystudio.org" },
      {
        protocol: "https",
        hostname: "pub-493b48089f3141ea8218e87f9282f46d.r2.dev",
      },
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
      { protocol: "https", hostname: "avatars.githubusercontent.com" },
    ],
    formats: ["image/webp", "image/avif"],
    deviceSizes: [640, 750, 828, 1080, 1200, 1920],
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
    minimumCacheTTL: 31536000,
  },
  async redirects() {
    return [
      {
        source: "/apple-touch-icon-precomposed.png",
        destination: "/apple-touch-icon.png",
        permanent: true,
      },
      {
        source: "/manifest.json",
        destination: "/site.webmanifest",
        permanent: true,
      },
    ];
  },
  async headers() {
    const staticCacheControl =
      process.env.NODE_ENV === "production"
        ? "public, max-age=31536000, immutable"
        : "no-store, max-age=0";
    return [
      {
        source: "/_i18n/:path*",
        headers: [
          { key: "Cache-Control", value: staticCacheControl },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
      {
        source: "/_tools/:path*",
        headers: [{ key: "Cache-Control", value: staticCacheControl }],
      },
      {
        source: "/_next/static/:path*",
        headers: [{ key: "Cache-Control", value: staticCacheControl }],
      },
      {
        source: "/images/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=86400, stale-while-revalidate=604800",
          },
        ],
      },
      {
        source: "/models/:path*",
        headers: [{ key: "Cache-Control", value: staticCacheControl }],
      },
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      {
        source: "/api/((?!image-preview).*)",
        headers: [
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
        ],
      },
      {
        source: "/s/:path*",
        headers: [
          {
            key: "X-Robots-Tag",
            value: "noindex, nofollow, noarchive, noimageindex",
          },
          {
            key: "Cache-Control",
            value: "private, no-store, max-age=0",
          },
        ],
      },
    ];
  },
  experimental: {
    optimizePackageImports: ["lucide-react", "react-icons"],
  },
};

const configWithMDX = {
  ...nextConfig,
  experimental: {
    ...nextConfig.experimental,
    mdxRs: false,
  },
};

export default withBundleAnalyzer(withNextIntl(withMDX(configWithMDX)));
