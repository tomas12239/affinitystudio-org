import { ArrowRight, Brain, Camera, Eye, Layers3, Palette, Sparkles, Zap } from "lucide-react";
import { getTranslations } from "next-intl/server";

export default async function AIFeatures() {
  const t = await getTranslations("ai_features");
  const features = [
    {
      icon: Camera,
      title: t("features.analysis.title"),
      description: t("features.analysis.description"),
    },
    {
      icon: Brain,
      title: t("features.plant_selection.title"),
      description: t("features.plant_selection.description"),
    },
    {
      icon: Palette,
      title: t("features.design_optimization.title"),
      description: t("features.design_optimization.description"),
    },
    {
      icon: Eye,
      title: t("features.seasonal_planning.title"),
      description: t("features.seasonal_planning.description"),
    },
    {
      icon: Layers3,
      title: t("features.plant_database.title"),
      description: t("features.plant_database.description"),
    },
    {
      icon: Zap,
      title: t("features.instant_results.title"),
      description: t("features.instant_results.description"),
    },
  ];

  return (
    <section
      className="relative overflow-hidden bg-black py-14 text-white md:py-24"
    >
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_30%_0%,rgba(21,128,61,0.04),transparent_60%)]" />

      <div className="landing-wide-shell">
        <div className="mb-12 text-center">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-4 py-1.5 text-xs font-bold text-emerald-300 shadow-sm backdrop-blur">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            {t("subtitle")}
          </div>
          <h2 className="text-balance text-4xl font-black leading-[0.95] tracking-[-0.03em] text-white md:text-6xl xl:whitespace-nowrap">
            {t("title")}
          </h2>
          <p className="mx-auto mt-4 max-w-2xl text-base leading-7 text-slate-400 md:text-lg md:leading-8">
            {t("description")}
          </p>
        </div>

        <div className="grid gap-5 lg:grid-cols-[1.02fr_1.5fr]">
          <div className="group relative overflow-hidden rounded-[28px] border border-emerald-400/20 bg-gradient-to-br from-emerald-950/50 via-[#0b100e] to-black p-7 text-white shadow-lg shadow-black/30 md:p-8">
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_18%_0%,rgba(16,185,129,0.12),transparent_42%)]" />
            <div className="relative z-10 flex h-full min-h-[380px] flex-col justify-between">
              <div>
                <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-lg shadow-emerald-500/20">
                  <Camera className="h-7 w-7" />
                </div>
                <div className="mb-3 inline-flex rounded-full border border-emerald-400/20 bg-emerald-400/10 px-2.5 py-1 font-mono text-[11px] font-bold text-emerald-300">
                  01 / Core
                </div>
                <h3 className="max-w-sm text-3xl font-black leading-[1.02] tracking-[-0.03em] md:text-4xl">
                  {features[0].title}
                </h3>
                <p className="mt-4 max-w-md text-sm leading-6 text-slate-400 md:text-base md:leading-7">
                  {features[0].description}
                </p>
              </div>
              <div className="mt-8 flex items-center gap-2 text-sm font-bold text-emerald-700">
                <span>Built for marketing workflows</span>
                <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
              </div>
            </div>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            {features.slice(1, 5).map((feature, index) => {
              const isWide = index >= 2;
              return (
                <div
                  key={feature.title}
                  className={`group relative rounded-[24px] border border-white/10 bg-[#0b100e] p-6 shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:border-emerald-400/25 hover:shadow-lg ${
                    isWide ? "min-h-[150px] sm:col-span-2 sm:p-7" : "min-h-[172px]"
                  }`}
                >
                  <div className={isWide ? "flex h-full flex-col gap-5 sm:flex-row sm:items-center sm:gap-6" : ""}>
                    <div className={isWide ? "flex items-start justify-between gap-4 sm:block sm:w-20" : "mb-5 flex items-start justify-between gap-4"}>
                      <div className={`${isWide ? "h-14 w-14" : "h-12 w-12"} flex items-center justify-center rounded-2xl bg-slate-950 text-white shadow-lg shadow-black/10 transition-colors group-hover:bg-emerald-700`}>
                        <feature.icon className={isWide ? "h-7 w-7" : "h-6 w-6"} />
                      </div>
                      <span className={isWide ? "rounded-full bg-white/[0.06] px-2 py-0.5 font-mono text-[10px] font-bold text-slate-500 sm:mt-4 sm:inline-flex" : "rounded-full bg-white/[0.06] px-2 py-0.5 font-mono text-[10px] font-bold text-slate-500"}>
                        0{index + 2}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3 className={isWide ? "text-2xl font-black leading-tight tracking-[-0.02em] text-white md:text-3xl" : "text-lg font-black leading-tight text-white"}>
                        {feature.title}
                      </h3>
                      <p className={isWide ? "mt-3 max-w-4xl text-sm leading-6 text-slate-400 md:text-base md:leading-7" : "mt-2 text-sm leading-6 text-slate-400"}>
                        {feature.description}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="mt-5 rounded-[22px] border border-emerald-400/20 bg-emerald-400/[0.08] p-5 shadow-sm">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
              <Sparkles className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h3 className="text-base font-black text-white">{features[5].title}</h3>
                <span className="shrink-0 rounded-full bg-white/[0.07] px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300">06</span>
              </div>
              <p className="mt-1 text-sm leading-6 text-slate-400">{features[5].description}</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
