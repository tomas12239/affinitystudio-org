import { Star } from "lucide-react";
import { getTranslations } from "next-intl/server";

interface TestimonialItem {
  name: string;
  location: string;
  quote: string;
  rating: number;
}

export default async function Testimonials() {
  const t = await getTranslations("testimonials");

  const rawReviews = t.raw("reviews");
  const testimonials: TestimonialItem[] = (Array.isArray(rawReviews) ? rawReviews : []).map((review: any) => ({
    ...review,
    rating: 5,
  }));

  const marqueeItems = [...testimonials, ...testimonials];

  return (
    <section
      className="relative overflow-hidden bg-gradient-to-b from-slate-950 via-slate-950 to-slate-900 py-14 text-white md:py-24"
    >
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_0%,rgba(255,255,255,0.03),transparent_60%)]" />
      <div className="absolute left-0 top-1/3 h-96 w-96 rounded-full bg-emerald-600/10 blur-[120px]" />
      <div className="absolute bottom-0 right-0 h-64 w-64 rounded-full bg-emerald-500/8 blur-[100px]" />

      <div className="landing-wide-shell">
        <div className="mb-14 text-center">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-500/10 px-4 py-1.5 text-xs font-bold text-emerald-300 backdrop-blur">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            {t("badge")}
          </div>
          <h2 className="mx-auto text-balance text-4xl font-black leading-[1.05] tracking-[-0.03em] md:text-6xl xl:whitespace-nowrap">
            {t("title")}
          </h2>
          <p className="mx-auto mt-5 max-w-xl text-lg leading-8 text-slate-400">
            {t("description")}
          </p>
        </div>
      </div>

      <div className="relative w-full overflow-hidden">
        <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-32 bg-gradient-to-r from-slate-950 to-transparent" />
        <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-32 bg-gradient-to-l from-slate-950 to-transparent" />

        <div className="testimonial-marquee flex w-max gap-5" style={{ willChange: "transform" }}>
          {marqueeItems.map((testimonial, index) => (
            <div
              key={index}
              className="group relative w-[380px] shrink-0 rounded-[24px] border border-white/[0.08] bg-white/[0.04] p-6 transition-all duration-300 hover:border-white/[0.15] hover:bg-white/[0.07]"
            >
              <div className="pointer-events-none absolute inset-0 rounded-[24px] bg-[radial-gradient(circle_at_20%_0%,rgba(255,255,255,0.05),transparent_60%)]" />

              <div className="relative z-10">
                <div className="mb-4 flex gap-1">
                  {[...Array(testimonial.rating)].map((_, i) => (
                    <Star key={i} className="h-3.5 w-3.5 fill-current text-emerald-500/70" />
                  ))}
                </div>

                <blockquote className="line-clamp-3 text-sm leading-relaxed text-slate-300">
                  "{testimonial.quote}"
                </blockquote>

                <div className="mt-5 flex items-center gap-3 border-t border-white/5 pt-4">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-xs font-black text-white">
                    {testimonial.name.charAt(0)}
                  </div>
                  <div>
                    <div className="text-sm font-bold text-white">{testimonial.name}</div>
                    <div className="text-xs text-slate-500">{testimonial.location}</div>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
