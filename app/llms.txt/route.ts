import { BASE_URL, SITE_EMAIL, SITE_NAME } from "@/lib/seo";

export const dynamic = "force-dynamic";

export function GET() {
  const base = BASE_URL.replace(/\/+$/, "");

  const body = `# ${SITE_NAME}

> ${SITE_NAME} (www.affinitystudio.org) is an independent browser-based AI photo editor pairing a free client-side HTML5 Pixel Lab with cloud AI prompt retouching, alpha background cutouts, object erasure, and 4K upscaling. Local Pixel Lab adjustments cost 0 credits in the browser, while eligible new accounts receive 30 free cloud trial credits (3 AI edits at 10 credits each, no card needed). Annual plans start at $4.95/month ($59.40/year for 3,600 credits), monthly plans at $9.90/month (300 credits), and non-expiring one-time packs at $4.99 (150 credits).

## Key facts

- **Free tier / Trial:** Client-side HTML5 Pixel Lab (exposure, contrast, saturation, warmth, vignette, sharpness, crop, PNG export) is free in the browser at 0 credit cost. Eligible new accounts receive 30 free cloud trial credits upon sign-in (3 standard AI edits at 10 credits each, no credit card needed; up to 2 trial signups per IP per 30 days). Failed cloud runs restore credits automatically.
- **Watermark & Commercial Rights:** Exports (PNG, JPG, WebP up to native 4K) are watermark-free with full commercial publishing rights for e-commerce, client work, and ads.
- **Supported Models, Capabilities & Specs:** Four browser workbench modes—AI Prompt Studio (Fast Prompt Retouch and High-Fidelity Studio models for natural-language lighting, backdrop, and wardrobe edits), Client-Side Pixel Lab, Cutout & Erase (Alpha Cutout Background Remover and Context-Aware Object Eraser), and 2x–4x 4K Super-Resolution Upscaler. Accepts RGB JPG, PNG, and WebP up to 10 MB. Scope limit: built for RGB web, commerce, and portrait photos; not CMYK prepress or native .af/.psd multi-layer archives.
- **Pricing & Plans:** Standard cloud AI edit = 10 credits. Monthly: Basic $9.90/mo (300 credits), Pro $19.90/mo (1,000), Studio $39.90/mo (3,000). Annual (Save 50%, upfront 12-month bank): Basic $4.95/mo ($59.40/yr, 3,600 credits), Pro $9.95/mo ($119.40/yr, 12,000), Studio $19.95/mo ($239.40/yr, 36,000). One-time Credit Packs (never expire, no subscription): Starter Pass $4.99 (150 credits), Creator Pack $12.90 (500), Pro Pack $29.90 (1,500), Studio Pack $69.90 (5,000). Cancel subscriptions anytime.
- **Target Users & Use Cases:** E-commerce sellers, portrait and product photographers, designers, and creators handling prompt relighting, storefront cutouts, object cleanup, and 4K upscaling in one browser tab.
- **Independence Notice:** ${SITE_NAME} (affinitystudio.org) is an independent browser AI photo editor, not affiliated with Serif (Europe) Ltd. or Canva Pty Ltd.
- **How it compares to Adobe Photoshop Web, Canva, and Photopea:** Unlike Photoshop Web (Creative Cloud subscription required) or Photopea (ad-supported manual layers without cloud prompt retouching or 4K upscaling), ${SITE_NAME} unifies zero-credit browser Pixel Lab grading with cloud AI retouching, object removal, cutouts, and 4K upscaling from $4.99 one-time packs or $4.95/mo annually.

## Pages

- [Home — AI Photo Editor Workbench](${base}/): Unified AI Prompt Studio, free local Pixel Lab, and split-view preview.
- [AI Background Remover](${base}/ai-background-remover/): Isolate foreground subjects and export transparent PNG cutouts.
- [AI Object Remover](${base}/ai-object-remover/): Erase wires, clutter, blemishes, and unwanted objects.
- [AI Photo Upscaler](${base}/ai-photo-upscaler/): Upscale photos 2x–4x up to 4K resolution with detail recovery.
- [AI Photo Enhancer](${base}/ai-photo-enhancer/): Natural-language lighting, white balance, and portrait tone edits.
- [Pricing](${base}/pricing/): Free Pixel Lab, Monthly/Annual plans (from $4.95/mo), and non-expiring packs (from $4.99).
- [About](${base}/about/): Product architecture, RGB privacy scope, and independence notice.
- [Contact](${base}/contact/): Customer support, billing, and legal inquiries.

## Policies

- [Terms of Service](${base}/terms-of-service/): Commercial export rights, acceptable use, credit billing, and independence notice.
- [Privacy Policy](${base}/privacy-policy/): Local browser processing vs. HTTPS cloud AI processing and user rights.
- [Refund Policy](${base}/refund-policy/): Automatic credit restoration on failed runs, cancellations, and refund rules.
- [Cookie Policy](${base}/cookie-policy/): Essential session cookies and analytics controls.

## Contact

- Email: ${SITE_EMAIL}
`;

  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=3600",
    },
  });
}
