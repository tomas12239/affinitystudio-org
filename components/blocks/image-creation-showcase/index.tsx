import ImageCreationCarousel, { type ImageCreationItem } from "./carousel";

const editorItems: ImageCreationItem[] = [
  {
    image: "/imgs/phototea-home/examples/product-surface-after.webp",
    label: "Product Edit",
    title: "Studio Product Photo",
    description: "Replace a rough background with a polished studio surface.",
    alt: "Product photo edited onto a clean studio surface with AffinityStudio",
  },
  {
    image: "/imgs/phototea-home/examples/portrait-space-after.webp",
    label: "Portrait Edit",
    title: "Creative Portrait",
    description: "Transform an ordinary portrait while preserving the subject.",
    alt: "Creative portrait edited with a new scene in AffinityStudio",
  },
  {
    image: "/imgs/phototea-home/examples/travel-cleanup-after.webp",
    label: "Photo Cleanup",
    title: "Clean Travel Photo",
    description: "Remove distractions and keep the scene looking natural.",
    alt: "Travel photo cleaned up with distracting objects removed",
  },
  {
    image: "/imgs/template-previews/replace-background.webp",
    label: "Background Edit",
    title: "Replace Any Background",
    description: "Describe a new setting and update the photo in one prompt.",
    alt: "Example of an AI background replacement for a product image",
  },
  {
    image: "/imgs/template-previews/professional-headshot.webp",
    label: "Headshot Edit",
    title: "Professional Headshot",
    description: "Create a clean, polished portrait for profiles and teams.",
    alt: "Professional headshot created with AI photo editing",
  },
];

const generatorItems: ImageCreationItem[] = [
  {
    image: "/imgs/meigen/01-watch-campaign.jpg",
    label: "Product Visual",
    title: "Watch Campaign",
    description: "Generate refined ecommerce and advertising visuals from text.",
    alt: "AI-generated luxury watch advertising campaign",
  },
  {
    image: "/imgs/meigen/02-seafood-flat-lay.jpg",
    label: "Food Photo",
    title: "Editorial Flat Lay",
    description: "Build styled food photography with controlled composition.",
    alt: "AI-generated editorial seafood flat lay photograph",
  },
  {
    image: "/imgs/meigen/08-paper-cut.jpg",
    label: "Creative Style",
    title: "Paper Cut Artwork",
    description: "Turn a prompt into a distinctive layered illustration.",
    alt: "AI-generated layered paper cut style artwork",
  },
  {
    image: "/imgs/meigen/13-blue-glass-beauty.jpg",
    label: "Beauty Portrait",
    title: "Blue Glass Portrait",
    description: "Create campaign-ready portraits with art-directed lighting.",
    alt: "AI-generated beauty portrait with blue glass lighting",
  },
  {
    image: "/imgs/meigen/07-creator-fashion.jpg",
    label: "Fashion Image",
    title: "Creator Editorial",
    description: "Generate fashion and lifestyle imagery for social campaigns.",
    alt: "AI-generated fashion editorial image for a creator campaign",
  },
];

const featureCards = [
  {
    badge: "EDITOR",
    title: "AI Photo Editor",
    description: "Edit photos with prompts while preserving the details that matter.",
  },
  {
    badge: "GENERATE",
    title: "AI Image Generator",
    description: "Create original images from a text prompt or reference photo.",
  },
  {
    badge: "PRODUCT",
    title: "Product Photos",
    description: "Produce clean ecommerce visuals, ads, and campaign concepts.",
  },
  {
    badge: "PORTRAIT",
    title: "Portrait Editing",
    description: "Retouch headshots and explore new backgrounds or creative styles.",
  },
  {
    badge: "CLEANUP",
    title: "Photo Enhancement",
    description: "Remove distractions, improve detail, and polish everyday photos.",
  },
] as const;

const tags = [
  "Prompt Photo Editing",
  "Text to Image",
  "Image to Image",
  "Product Photography",
  "Portrait Retouching",
  "Background Replacement",
  "Object Removal",
  "Social Media Graphics",
] as const;

export default function ImageCreationShowcase() {
  const itemListData = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "AffinityStudio AI photo edits and image creations",
    numberOfItems: editorItems.length + generatorItems.length,
    itemListElement: [...editorItems, ...generatorItems].map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.title,
      description: item.description,
    })),
  };

  return (
    <section
      aria-labelledby="ai-image-showcase-title"
      className="relative overflow-hidden bg-black py-8 text-white md:py-10"
      id="ai-image-showcase"
    >
      <script
        dangerouslySetInnerHTML={{ __html: JSON.stringify(itemListData) }}
        type="application/ld+json"
      />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-300/30 to-transparent" />
      <div className="pointer-events-none absolute left-1/2 top-8 h-72 w-[55rem] -translate-x-1/2 rounded-full bg-emerald-500/[0.055] blur-[110px]" />

      <div className="landing-wide-shell relative">
        <header className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between md:gap-8">
          <h2
            className="max-w-4xl text-balance text-3xl font-black leading-[0.98] tracking-[-0.035em] sm:text-4xl"
            id="ai-image-showcase-title"
          >
            Explore AI Photo Edits and Image Creations
          </h2>
          <p className="max-w-xl text-sm leading-6 text-slate-400 md:max-w-lg md:text-[0.95rem]">
            See how AffinityStudio turns prompts and reference photos into polished
            edits, product visuals, portraits, and original AI images.
          </p>
        </header>

        <ImageCreationCarousel
          editorItems={editorItems}
          generatorItems={generatorItems}
        />

        <div className="relative mt-5 overflow-hidden rounded-[1.75rem] border border-emerald-300/15 bg-[#06100d] p-4 shadow-[0_22px_70px_rgba(0,0,0,0.32)] sm:mt-6 sm:p-5 lg:p-6">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_10%_0%,rgba(52,211,153,0.16),transparent_34%),radial-gradient(circle_at_90%_100%,rgba(45,212,191,0.12),transparent_36%)]" />
          <div className="relative grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {featureCards.map((card) => (
              <a
                className="group relative min-h-[150px] overflow-hidden rounded-2xl border border-white/10 bg-white/[0.055] p-4 transition duration-200 hover:-translate-y-0.5 hover:border-emerald-300/40 hover:bg-emerald-300/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 sm:p-5"
                href="#upload-section"
                key={card.title}
              >
                <span className="absolute right-4 top-4 rounded-full border border-emerald-300/20 bg-emerald-300/10 px-2 py-0.5 text-[10px] font-black tracking-[0.14em] text-emerald-200">
                  {card.badge}
                </span>
                <h3 className="max-w-[78%] text-xl font-black tracking-[-0.03em] sm:text-2xl">
                  {card.title}
                </h3>
                <p className="mt-3 text-sm leading-6 text-slate-300">
                  {card.description}
                </p>
                <span className="mt-5 inline-flex items-center gap-2 text-sm font-black text-emerald-300">
                  Try now <span aria-hidden="true">→</span>
                </span>
              </a>
            ))}
          </div>

          <nav
            aria-label="AffinityStudio image creation scenarios"
            className="relative mt-4 flex flex-wrap gap-2"
          >
            {tags.map((tag) => (
              <a
                className="inline-flex min-h-10 items-center rounded-full border border-white/10 bg-black/25 px-3 text-sm font-bold text-slate-300 transition hover:border-emerald-300/35 hover:bg-emerald-300/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 sm:px-4"
                href="#upload-section"
                key={tag}
              >
                {tag}
              </a>
            ))}
          </nav>
        </div>
      </div>
    </section>
  );
}
