import { getTranslations } from "next-intl/server";

export default async function HowItWorks() {
  const t = await getTranslations("how_it_works");
  const steps = [
    {
      title: t("steps.upload.title"),
      description: t("steps.upload.description"),
    },
    {
      title: t("steps.style.title"),
      description: t("steps.style.description"),
    },
    {
      title: t("steps.generate.title"),
      description: t("steps.generate.description"),
    },
  ];

  return (
    <section
      className="relative overflow-hidden bg-black py-14 text-white md:py-20"
    >
      <div className="absolute left-1/2 top-0 h-px w-1/3 bg-gradient-to-r from-transparent via-emerald-200/50 to-transparent" />
      <div className="absolute bottom-0 right-1/4 h-48 w-48 rounded-full bg-emerald-500/5 blur-3xl" />

      <div className="landing-wide-shell">
        <div className="mb-12 text-center">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-4 py-1.5 text-xs font-bold text-emerald-300 shadow-sm backdrop-blur">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            How it works
          </div>
          <h2 className="text-balance text-4xl font-black leading-[0.95] tracking-[-0.03em] text-white md:text-6xl">
            {t("title")}
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-lg leading-8 text-slate-400">
            {t("description")}
          </p>
        </div>

        <div className="grid gap-6 md:grid-cols-3">
          {steps.map((step, index) => (
            <div
              key={index}
              className="group relative overflow-hidden rounded-[1.75rem] border border-white/10 bg-[#0b100e] p-6 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:border-emerald-400/25 hover:shadow-xl sm:p-7"
            >
              <p className="text-sm font-black tracking-[0.18em] text-emerald-400">
                0{index + 1}
              </p>
              <h3 className="mt-5 text-2xl font-black leading-tight text-white transition-colors group-hover:text-emerald-300">
                {step.title}
              </h3>
              <p className="mt-4 text-base leading-7 text-slate-400">
                {step.description}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
