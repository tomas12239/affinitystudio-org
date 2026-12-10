import { BASE_URL } from "@/lib/seo";

const robotsTxt = `User-agent: *
Allow: /
Allow: /_next/static/
Allow: /images/

# Technical and private application paths
Disallow: /api/
Disallow: /_vercel/
Disallow: /.well-known/

# Explicit AI search and retrieval crawlers
User-agent: OAI-SearchBot
Allow: /
Disallow: /api/

User-agent: ChatGPT-User
Allow: /
Disallow: /api/

User-agent: GPTBot
Allow: /
Disallow: /api/

User-agent: PerplexityBot
Allow: /
Disallow: /api/

User-agent: ClaudeBot
Allow: /
Disallow: /api/

User-agent: Google-Extended
Allow: /
Disallow: /api/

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
