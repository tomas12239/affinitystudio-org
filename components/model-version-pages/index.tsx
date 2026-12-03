import Link from "next/link";
import { ArrowRight, Aperture, Clapperboard, Image as ImageIcon, Lightbulb, MoveUpRight, Sparkles, Users } from "lucide-react";
import GoogleTranslateDomGuard from "@/components/google-translate-dom-guard";
import SeoBreadcrumbs from "@/components/blocks/seo-breadcrumbs";
import type { ModelPageContent } from "./content";
import { modelPages } from "./content";

const whatIcons = [Aperture, ImageIcon, Clapperboard, Sparkles];
const whyIcons = [Lightbulb, Aperture, Sparkles, MoveUpRight];

export default function ModelVersionPage({ content, locale, canonical }: { content: ModelPageContent; locale: string; canonical: string }) {
  const destination = content.media === "video" ? "/tools/free-video-generator" : "/tools/free-image-generator";
  const medium = content.media === "video" ? "video" : "image";
  const schema = [
    { "@context": "https://schema.org", "@type": "WebPage", name: content.title, description: content.description, url: canonical },
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: canonical.replace(`/${content.slug}/`, "/") },
      { "@type": "ListItem", position: 2, name: content.name, item: canonical },
    ] },
    { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: content.faq.map(item => ({ "@type": "Question", name: item.question, acceptedAnswer: { "@type": "Answer", text: item.answer } })) },
  ];

  return <main data-testid="model-version-page" className="min-w-0 overflow-x-clip bg-[#090909] text-white">
    <GoogleTranslateDomGuard />
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />
    <SeoBreadcrumbs locale={locale} currentLabel={content.name} />

    <section className="relative overflow-hidden border-b border-white/10 px-4 py-20 sm:px-6 sm:py-28 lg:px-8">
      <div className="pointer-events-none absolute right-[-12rem] top-[-15rem] size-[30rem] rounded-full bg-yellow-400/10 blur-3xl sm:right-0" />
      <div className="landing-wide-shell relative grid items-center gap-12 lg:grid-cols-[1.05fr_.95fr]">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-[.2em] text-yellow-300"><span>{content.name} · AI {medium} generator</span></p>
          <h1 className="mt-5 max-w-4xl text-balance text-4xl font-black leading-[1.02] tracking-[-.05em] sm:text-6xl lg:text-7xl"><span>{content.name} AI {medium === "video" ? "Video" : "Image"} Generator</span></h1>
          <p className="mt-7 max-w-2xl text-lg leading-8 text-white/75"><span>{content.intro}</span></p>
          <div className="mt-9 flex flex-wrap gap-3">
            <Link href={destination} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-yellow-400 px-6 py-3 font-bold text-[#171300] transition hover:bg-yellow-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-300"><span>Open {medium} generator</span><ArrowRight className="size-5 shrink-0" aria-hidden /></Link>
            <a href="#what" className="inline-flex min-h-12 items-center justify-center rounded-xl border border-yellow-300/50 px-6 py-3 font-semibold text-white transition hover:border-yellow-300 hover:bg-yellow-300/10"><span>Explore what you can create</span></a>
          </div>
        </div>
        <div className="relative mx-auto w-full max-w-xl rounded-[2rem] border border-yellow-300/30 bg-[#15130c] p-4 shadow-[0_30px_100px_rgba(0,0,0,.35)] sm:p-6" aria-label={`${content.name} creative workflow illustration`}>
          <div className="flex items-center justify-between border-b border-white/10 pb-4"><span className="text-xs font-bold uppercase tracking-[.18em] text-yellow-300">AffinityStudio Studio</span><span className="size-3 rounded-full bg-yellow-400" /></div>
          <div className="mt-5 grid min-h-64 place-items-center rounded-2xl border border-yellow-200/10 bg-[radial-gradient(circle_at_50%_40%,rgba(250,204,21,.24),transparent_47%),linear-gradient(135deg,#272111,#101010)] sm:min-h-80">
            <div className="relative grid size-36 place-items-center rounded-[2.5rem] border border-yellow-200/30 bg-yellow-400/10 shadow-[0_0_80px_rgba(250,204,21,.18)] sm:size-44">{medium === "video" ? <Clapperboard className="size-16 text-yellow-300 sm:size-20" aria-hidden /> : <ImageIcon className="size-16 text-yellow-300 sm:size-20" aria-hidden />}</div>
          </div>
          <div className="mt-5 grid grid-cols-3 gap-2">{["Describe", "Create", "Refine"].map((step, index) => <div key={step} className="rounded-lg border border-white/10 bg-white/[.04] px-2 py-3 text-center text-xs font-semibold text-white/80"><span className="mr-1 text-yellow-300" translate="no">0{index + 1}</span><span>{step}</span></div>)}</div>
        </div>
      </div>
    </section>

    <section id="what" className="px-4 py-16 sm:px-6 sm:py-24 lg:px-8"><div className="landing-wide-shell">
      <SectionHeading label="What you can create" title={content.what.title} description={content.what.description} />
      <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{content.what.items.map((item, index) => { const Icon = whatIcons[index]; return <article key={item.title} className="flex min-h-64 flex-col rounded-2xl border border-white/10 bg-[#151515] p-6"><Icon className="size-7 text-yellow-300" aria-hidden /><h3 className="mt-auto pt-10 text-xl font-bold"><span>{item.title}</span></h3><p className="mt-3 text-sm leading-6 text-white/70"><span>{item.description}</span></p></article>; })}</div>
    </div></section>

    <section id="why" className="border-y border-white/10 bg-[#11100c] px-4 py-16 sm:px-6 sm:py-24 lg:px-8"><div className="landing-wide-shell">
      <SectionHeading label="Why it works" title={content.why.title} description={content.why.description} />
      <div className="mt-10 grid gap-4 sm:grid-cols-2">{content.why.items.map((item, index) => { const Icon = whyIcons[index]; return <article key={item.title} className="rounded-2xl border border-yellow-300/15 bg-black/25 p-6 sm:p-8"><div className="flex items-center justify-between"><Icon className="size-7 text-yellow-300" aria-hidden /><span className="text-xs font-bold text-white/35" translate="no">0{index + 1}</span></div><h3 className="mt-8 text-xl font-bold"><span>{item.title}</span></h3><p className="mt-3 text-sm leading-7 text-white/70"><span>{item.description}</span></p></article>; })}</div>
    </div></section>

    <section id="how" className="px-4 py-16 sm:px-6 sm:py-24 lg:px-8"><div className="landing-wide-shell">
      <SectionHeading label="How it works" title={content.how.title} description={content.how.description} />
      <ol className="mt-10 grid gap-4 lg:grid-cols-3">{content.how.items.map((item, index) => <li key={item.title} className="min-w-0 rounded-2xl border border-white/10 bg-[#151515] p-6 sm:p-8"><span className="grid size-12 place-items-center rounded-xl bg-yellow-400 text-lg font-black text-[#171300]" translate="no">{index + 1}</span><h3 className="mt-8 text-xl font-bold"><span>{item.title}</span></h3><p className="mt-3 text-sm leading-7 text-white/70"><span>{item.description}</span></p></li>)}</ol>
    </div></section>

    <section id="who" className="border-y border-white/10 bg-[#11100c] px-4 py-16 sm:px-6 sm:py-24 lg:px-8"><div className="landing-wide-shell">
      <Users className="mb-5 size-7 text-yellow-300" aria-hidden /><SectionHeading label="Who it is for" title={content.who.title} description={content.who.description} />
      <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{content.who.items.map(item => <article key={item.title} className="rounded-2xl border border-white/10 bg-black/25 p-6"><h3 className="text-xl font-bold"><span>{item.title}</span></h3><p className="mt-4 text-sm leading-7 text-white/70"><span>{item.description}</span></p></article>)}</div>
    </div></section>

    <section id="faq" className="px-4 py-16 sm:px-6 sm:py-24 lg:px-8"><div className="landing-wide-shell max-w-5xl"><SectionHeading label="FAQ" title={`${content.name} questions`} description={`Helpful answers for planning an AI ${medium} in AffinityStudio.`} /><div className="mt-10 space-y-3">{content.faq.map(item => <details key={item.question} className="group rounded-xl border border-white/10 bg-[#151515] p-5 open:border-yellow-300/30 sm:p-6"><summary className="cursor-pointer pr-5 text-lg font-semibold marker:text-yellow-300"><span>{item.question}</span></summary><p className="mt-4 text-sm leading-7 text-white/70"><span>{item.answer}</span></p></details>)}</div></div></section>

    <nav aria-label="Explore more model pages" className="px-4 pb-16 sm:px-6 lg:px-8"><div className="landing-wide-shell"><h2 className="text-2xl font-black sm:text-3xl"><span>Explore more AI generators</span></h2><div className="mt-5 grid gap-3 sm:grid-cols-3">{Object.values(modelPages).filter(page => page.slug !== content.slug).map(page => <Link key={page.slug} href={`/${page.slug}`} className="flex min-h-20 items-center justify-between gap-4 rounded-xl border border-white/10 bg-[#151515] p-5 font-semibold text-white transition hover:border-yellow-300/50 hover:bg-yellow-300/5"><span>{page.name} AI {page.media} generator</span><ArrowRight className="size-5 shrink-0 text-yellow-300" aria-hidden /></Link>)}</div></div></nav>

    <section className="px-4 pb-16 sm:px-6 sm:pb-24 lg:px-8"><div className="landing-wide-shell rounded-[2rem] border border-yellow-300/30 bg-[linear-gradient(120deg,#30270c,#16130a_55%,#111111)] p-8 text-center sm:p-14"><p className="text-xs font-bold uppercase tracking-[.2em] text-yellow-300"><span>Start creating</span></p><h2 className="mx-auto mt-4 max-w-3xl text-balance text-3xl font-black sm:text-5xl"><span>Bring your next {medium} idea into focus</span></h2><p className="mx-auto mt-5 max-w-2xl text-white/75"><span>Open the AffinityStudio workspace, choose an available model, and turn your brief into a creation.</span></p><Link href={destination} className="mt-8 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-yellow-400 px-6 py-3 font-bold text-[#171300] transition hover:bg-yellow-300"><span>Open {medium} generator</span><ArrowRight className="size-5" aria-hidden /></Link></div></section>
  </main>;
}

function SectionHeading({ label, title, description }: { label: string; title: string; description: string }) {
  return <header className="max-w-4xl"><p className="text-xs font-bold uppercase tracking-[.2em] text-yellow-300"><span>{label}</span></p><h2 className="mt-4 text-balance text-3xl font-black leading-tight tracking-[-.04em] sm:text-5xl"><span>{title}</span></h2><p className="mt-5 max-w-2xl text-base leading-7 text-white/70 sm:text-lg"><span>{description}</span></p></header>;
}
