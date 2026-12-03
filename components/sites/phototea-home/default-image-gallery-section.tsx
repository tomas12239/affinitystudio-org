import Image from "next/image";
import { ArrowUpRight, Sparkles } from "lucide-react";

import { ScrollReveal } from "@/components/ui/scroll-reveal";

import { homeReadableHeader, homeSectionContainer } from "./layout";

const galleryItems = [
  {
    src: "/imgs/meigen/15-bougainvillea-summer.jpg",
    shape: "aspect-[4/5]",
  },
  {
    src: "/imgs/meigen/10-travel-diorama.jpg",
    shape: "aspect-[3/4]",
  },
  {
    src: "/imgs/meigen/13-blue-glass-beauty.jpg",
    shape: "aspect-[4/5]",
  },
  {
    src: "/imgs/meigen/08-paper-cut.jpg",
    shape: "aspect-[4/5]",
  },
  {
    src: "/imgs/meigen/11-roadside-editorial.jpg",
    shape: "aspect-[4/5]",
  },
  {
    src: "/imgs/meigen/14-vintage-car.jpg",
    shape: "aspect-square",
  },
  {
    src: "/imgs/meigen/12-retro-summer.jpg",
    shape: "aspect-[3/4]",
  },
  {
    src: "/imgs/meigen/07-creator-fashion.jpg",
    shape: "aspect-[3/4]",
  },
  {
    src: "/imgs/meigen/02-seafood-flat-lay.jpg",
    shape: "aspect-[4/3]",
  },
  {
    src: "/imgs/meigen/03-spice-poster.jpg",
    shape: "aspect-[4/5]",
  },
  {
    src: "/imgs/template-previews/product-studio.webp",
    shape: "aspect-[4/5]",
  },
  {
    src: "/imgs/template-previews/professional-headshot.webp",
    shape: "aspect-[4/5]",
  },
  {
    src: "/imgs/template-previews/room-redesign.webp",
    shape: "aspect-square",
  },
  {
    src: "/imgs/template-previews/fantasy-character-portrait.webp",
    shape: "aspect-[4/5]",
  },
  {
    src: "/imgs/template-previews/food-hero-shot.webp",
    shape: "aspect-[4/3]",
  },
  {
    src: "/imgs/template-previews/fashion-editorial.webp",
    shape: "aspect-[4/5]",
  },
  {
    src: "/imgs/template-previews/floating-product.webp",
    shape: "aspect-square",
  },
  {
    src: "/imgs/template-previews/street-style-portrait.webp",
    shape: "aspect-[4/5]",
  },
  {
    src: "/imgs/template-previews/packaging-mockup.webp",
    shape: "aspect-[4/3]",
  },
  {
    src: "/imgs/template-previews/vintage-hollywood-portrait.webp",
    shape: "aspect-[4/5]",
  },
  {
    src: "/imgs/template-previews/cosmetic-beauty-shot.webp",
    shape: "aspect-square",
  },
  {
    src: "/imgs/template-previews/automotive-ad.webp",
    shape: "aspect-[4/3]",
  },
  {
    src: "/imgs/template-previews/day-to-night.webp",
    shape: "aspect-[4/5]",
  },
  {
    src: "/imgs/template-previews/creative-ad.webp",
    shape: "aspect-square",
  },
  {
    src: "/imgs/template-previews/product-detail-macro.webp",
    shape: "aspect-[4/5]",
  },
  {
    src: "/imgs/template-previews/colorize-old-photo.webp",
    shape: "aspect-[4/3]",
  },
] as const;

export const IMAGE_GALLERY_TITLE = "AI Image Inspiration";

const copy = {
  "eyebrow": "Created with AffinityStudio",
  "title": IMAGE_GALLERY_TITLE,
  "description": "Explore AI photo editor examples for product shots, portraits, campaigns, and creative workflows.",
  "cta": "Create Your Own Image",
  "imageAlts": {
    "/imgs/meigen/15-bougainvillea-summer.jpg": "Sunlit summer portrait framed by pink bougainvillea flowers",
    "/imgs/meigen/10-travel-diorama.jpg": "Handcrafted tropical island travel diorama with an ocean lagoon",
    "/imgs/meigen/13-blue-glass-beauty.jpg": "Editorial beauty portrait photographed through reflective blue glass",
    "/imgs/meigen/08-paper-cut.jpg": "Layered paper-cut city illustration with soft blue architecture",
    "/imgs/meigen/11-roadside-editorial.jpg": "Graphic travel poster featuring a quiet forest railway station",
    "/imgs/meigen/14-vintage-car.jpg": "Black-and-white vintage fashion portrait beside a classic car",
    "/imgs/meigen/12-retro-summer.jpg": "Retro outdoor summer poster with bold hand-painted typography",
    "/imgs/meigen/07-creator-fashion.jpg": "Dark studio fashion cover with oversized editorial typography",
    "/imgs/meigen/02-seafood-flat-lay.jpg": "Bright orange and blue frozen-food product photography flat lay",
    "/imgs/meigen/03-spice-poster.jpg": "Warm cinematic spice and food advertising poster design",
    "/imgs/template-previews/product-studio.webp": "Amber perfume product image refined with an AI photo editor",
    "/imgs/template-previews/professional-headshot.webp": "Professional studio headshot with a clean neutral background",
    "/imgs/template-previews/room-redesign.webp": "Warm living room redesign visualized with an AI photo editor",
    "/imgs/template-previews/fantasy-character-portrait.webp": "Cinematic fantasy character portrait with detailed armor",
    "/imgs/template-previews/food-hero-shot.webp": "Restaurant food photography with dramatic commercial lighting",
    "/imgs/template-previews/fashion-editorial.webp": "Editorial fashion portrait with sculptural styling",
    "/imgs/template-previews/floating-product.webp": "Floating water bottle product advertising composition",
    "/imgs/template-previews/street-style-portrait.webp": "Natural street-style portrait in soft city light",
    "/imgs/template-previews/packaging-mockup.webp": "Minimal black and gold cosmetic packaging mockup",
    "/imgs/template-previews/vintage-hollywood-portrait.webp": "Vintage Hollywood-style black-and-white portrait",
    "/imgs/template-previews/cosmetic-beauty-shot.webp": "Luxury skincare product beauty campaign photograph",
    "/imgs/template-previews/automotive-ad.webp": "Cinematic sports car advertising image at sunset",
    "/imgs/template-previews/day-to-night.webp": "New York day-to-night transformation made with an AI photo editor",
    "/imgs/template-previews/creative-ad.webp": "Colorful citrus drink advertising image with a water splash",
    "/imgs/template-previews/product-detail-macro.webp": "Luxury wristwatch macro product photograph",
    "/imgs/template-previews/colorize-old-photo.webp": "Colorized restoration of a vintage family photograph"
  }
};

export function DefaultImageGallerySection() {
  return (
    <section
      id="ai-image-gallery"
      aria-labelledby="ai-image-gallery-title"
      className="overflow-hidden bg-[#07100d] py-16 sm:py-20 lg:py-24"
    >
      <div className={homeSectionContainer}>
        <ScrollReveal>
          <header className={homeReadableHeader}>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-300">
              <span>{copy.eyebrow}</span>
            </p>
            <h2
              id="ai-image-gallery-title"
              className="mx-auto mt-4 max-w-[22ch] text-balance text-[clamp(1.85rem,3.4vw,3.25rem)] font-bold leading-[1.08] text-white"
            >
              <span>{copy.title}</span>
            </h2>
            <p className="mx-auto mt-5 max-w-[58ch] text-pretty text-base leading-8 text-slate-400 sm:text-lg">
              <span>{copy.description}</span>
            </p>
          </header>
        </ScrollReveal>

        <ul className="mt-10 columns-2 gap-2 sm:gap-3 md:columns-3 lg:columns-4 xl:columns-5">
          {galleryItems.map((item) => (
            <li key={item.src} className="mb-2 break-inside-avoid sm:mb-3">
              <article
                className={`group relative ${item.shape} overflow-hidden rounded-2xl bg-[#101a16]`}
              >
                <Image
                  src={item.src}
                  alt={copy.imageAlts[item.src] ?? ""}
                  fill
                  loading="lazy"
                  unoptimized
                  sizes="(max-width: 767px) 50vw, (max-width: 1023px) 33vw, (max-width: 1279px) 25vw, 20vw"
                  className="object-cover transition duration-500 ease-out group-hover:scale-[1.03]"
                />
              </article>
            </li>
          ))}
        </ul>

        <div className="mt-10 flex justify-center">
          <a
            href="#upload-section"
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-emerald-300 px-6 py-3 text-sm font-bold text-[#07100d] transition hover:bg-emerald-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 focus-visible:ring-offset-4 focus-visible:ring-offset-[#07100d]"
          >
            <Sparkles aria-hidden="true" className="size-4" />
            <span>{copy.cta}</span>
            <ArrowUpRight aria-hidden="true" className="size-4" />
          </a>
        </div>
      </div>
    </section>
  );
}
