const workflows = [
  {
    title: "Edit Photos with AI Prompts",
    description:
      "Use the AI image editor with prompt controls to change backgrounds, remove unwanted objects, enhance details, adjust colors, or create a new look while keeping the important parts of your photo consistent.",
  },
  {
    title: "Generate Images from Text or a Reference Image",
    description:
      "Turn a written idea into an original image with text-to-image AI, or upload a reference image for an image-to-image workflow. Guide the subject, composition, lighting, style, and aspect ratio in plain language.",
  },
  {
    title: "Create Product Photos and Social Media Graphics",
    description:
      "Create ecommerce product photos, portraits, ads, posters, thumbnails, and social media graphics in one online workspace. Refine each result with the same AI photo editor instead of switching tools.",
  },
] as const;

export default function HomeSeoContent() {
  return (
    <section
      aria-labelledby="photo-tea-seo-heading"
      className="relative overflow-hidden bg-black py-14 text-white md:py-24"
    >
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(16,185,129,0.09),transparent_48%)]" />
      <div className="landing-wide-shell relative">
        <div className="mx-auto max-w-4xl text-center">
          <p className="text-xs font-black uppercase tracking-[0.2em] text-emerald-300">
            Edit and generate online
          </p>
          <h2
            id="photo-tea-seo-heading"
            className="mt-4 text-balance text-4xl font-black leading-[1.02] tracking-[-0.03em] md:text-6xl"
          >
            Free AI Photo Editor and AI Image Generator Online
          </h2>
          <p className="mx-auto mt-5 max-w-3xl text-base leading-8 text-slate-300 md:text-lg">
            AffinityStudio is a free AI photo editor and AI image generator in one
            browser-based workspace. Edit a photo with AI, change it with a
            simple prompt, generate images from text, or transform a reference
            image.
          </p>
        </div>

        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {workflows.map((workflow) => (
            <article
              key={workflow.title}
              className="rounded-[24px] border border-white/10 bg-[#0b100e] p-6 shadow-sm sm:p-7"
            >
              <h3 className="text-xl font-black leading-tight text-white">
                {workflow.title}
              </h3>
              <p className="mt-4 text-sm leading-7 text-slate-400">
                {workflow.description}
              </p>
            </article>
          ))}
        </div>

        <p className="mx-auto mt-8 max-w-4xl text-center text-sm leading-7 text-slate-400">
          Start with the free AI image generator for a new visual, then use the
          online AI photo editor for background removal, object removal, photo
          enhancement, creative retouching, and prompt-based image editing.
        </p>
      </div>
    </section>
  );
}
