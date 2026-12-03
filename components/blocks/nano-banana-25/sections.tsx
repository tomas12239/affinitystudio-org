import { faqs, sections } from "./content";

export function ContentSections() {
  return <>{sections.map(section => <section key={section.id} id={section.id} aria-labelledby={`${section.id}-heading`} className="scroll-mt-24 py-12 sm:py-16">
    <h2 id={`${section.id}-heading`} className="max-w-3xl text-3xl font-semibold leading-tight tracking-tight text-white sm:text-4xl">{section.title}</h2>
    <p className="mt-4 max-w-3xl leading-7 text-slate-300">{section.intro}</p>
    <div className="mt-8 grid gap-4 sm:grid-cols-2">
      {section.items.map(([heading, body]) => <article key={heading} className="h-full rounded-2xl border border-white/10 bg-[#071612] p-6 sm:p-8">
        <h3 className="text-xl font-semibold text-white">{heading}</h3>
        <p className="mt-4 leading-7 text-slate-300">{body}</p>
      </article>)}
    </div>
  </section>)}</>;
}

export function FrequentlyAskedQuestions() {
  return <section aria-labelledby="faq-heading" className="py-12 sm:py-16">
    <h2 id="faq-heading" className="text-3xl font-semibold text-white sm:text-4xl">Nano Banana 2.5 questions</h2>
    <div className="mt-8 space-y-3">{faqs.map(item => <details key={item.question} className="rounded-2xl border border-white/10 bg-[#071612] p-5 sm:p-6">
      <summary className="min-h-11 cursor-pointer text-lg font-semibold text-white marker:text-emerald-300"><span>{item.question}</span></summary>
      <p className="mt-4 leading-7 text-slate-300">{item.answer}</p>
    </details>)}</div>
  </section>;
}
