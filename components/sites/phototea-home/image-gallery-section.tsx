import Image from "next/image";
import { DefaultImageGallerySection, IMAGE_GALLERY_TITLE } from "./default-image-gallery-section";
import { ArrowUpRight, Sparkles } from "lucide-react";
import { ScrollReveal } from "@/components/ui/scroll-reveal";
import type { AiPhotoEditorContent } from "@/components/blocks/ai-photo-editor-page/types";
import type { PortraitGalleryItem } from "@/lib/portrait-gallery.server";
import { homeReadableHeader, homeSectionContainer } from "./layout";

export function ImageGallerySection({ copy, items }: {
  copy: AiPhotoEditorContent["gallery"];
  items: PortraitGalleryItem[];
}) {
  if (!items.length) return <DefaultImageGallerySection />;
  return (
    <section id="ai-image-gallery" aria-labelledby="ai-image-gallery-title"
      className="overflow-hidden bg-[#07100d] py-16 sm:py-20 lg:py-24">
      <div className={homeSectionContainer}>
        <ScrollReveal>
          <header className={homeReadableHeader}>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-300"><span>{copy.eyebrow}</span></p>
            <h2 id="ai-image-gallery-title" className="mx-auto mt-4 max-w-[22ch] text-balance text-[clamp(1.85rem,3.4vw,3.25rem)] font-bold leading-[1.08] text-white">
              <span>{IMAGE_GALLERY_TITLE}</span>
            </h2>
            <p className="mx-auto mt-5 max-w-[58ch] text-pretty text-base leading-8 text-slate-400"><span>{copy.description}</span></p>
          </header>
        </ScrollReveal>
        <ul data-portrait-masonry className="mt-10 columns-2 gap-3 sm:gap-4 lg:columns-4">
          {items.map((item) => (
            <li key={item.src} className="mb-3 inline-block w-full min-w-0 break-inside-avoid align-top sm:mb-4">
              <figure style={{ aspectRatio: `${item.width} / ${item.height}` }} className="group relative overflow-hidden rounded-2xl bg-[#101a16] ring-1 ring-white/10">
                <Image src={item.src} alt={item.alt} width={item.width} height={item.height}
                  loading="lazy" unoptimized
                  sizes="(max-width: 1023px) 50vw, 25vw"
                  className="h-full w-full object-cover object-top transition duration-500 ease-out group-hover:scale-[1.03] motion-reduce:transition-none" />
                <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent px-3 pb-4 pt-14 sm:px-4">
                  <p className="text-sm font-semibold tracking-tight text-white sm:text-lg"><span>{item.title}</span></p>
                  <p className="mt-1 text-[11px] leading-4 text-white/75 sm:text-xs"><span>{item.style}</span></p>
                </figcaption>
              </figure>
            </li>
          ))}
        </ul>
        <p className="mx-auto mt-5 max-w-2xl text-center text-xs leading-6 text-slate-400"><span>{copy.disclosure}</span></p>
        <div className="mt-7 flex justify-center">
          <a href="#upload-section" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-emerald-300 px-6 py-3 text-sm font-bold text-[#07100d] transition hover:bg-emerald-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 focus-visible:ring-offset-4 focus-visible:ring-offset-[#07100d]">
            <Sparkles aria-hidden="true" className="size-4" />
            <span>{copy.cta}</span>
            <ArrowUpRight aria-hidden="true" className="size-4" />
          </a>
        </div>
      </div>
    </section>
  );
}
