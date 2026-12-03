import { BASE_URL } from "@/lib/seo";

const robotsTxt = `User-agent: *
Allow: /
Allow: /_next/static/
Allow: /images/

# Technical and private application paths
Disallow: /api/
Disallow: /_vercel/
Disallow: /.well-known/

# Machine-readable LLM archives stay crawlable via explicit URL
Sitemap: ${BASE_URL.replace(/\/+$/, "")}/sitemap.xml
`;

export const dynamic = "force-dynamic";

export function GET() {
  return new Response(robotsTxt, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=3600",
    },
  });
}
