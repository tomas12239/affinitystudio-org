"use client";

import { useTranslations } from "next-intl";

export default function Sora2VsVeo3Comparison() {
  const t = useTranslations("sora2VsVeo3");

  const comparisonData = [
    {
      feature: t("inputModes"),
      sora2: t("sora2InputModes"),
      veo3: t("veo3InputModes")
    },
    {
      feature: t("audioGeneration"),
      sora2: t("sora2AudioGeneration"),
      veo3: t("veo3AudioGeneration")
    },
    {
      feature: t("resolution"),
      sora2: t("sora2Resolution"),
      veo3: t("veo3Resolution")
    },
    {
      feature: t("clipLength"),
      sora2: t("sora2ClipLength"),
      veo3: t("veo3ClipLength")
    },
    {
      feature: t("promptAdherence"),
      sora2: t("sora2PromptAdherence"),
      veo3: t("veo3PromptAdherence")
    },
    {
      feature: t("developerAccess"),
      sora2: t("sora2DeveloperAccess"),
      veo3: t("veo3DeveloperAccess")
    },
    {
      feature: t("watermarking"),
      sora2: t("sora2Watermarking"),
      veo3: t("veo3Watermarking")
    },
    {
      feature: t("strengths"),
      sora2: t("sora2Strengths"),
      veo3: t("veo3Strengths")
    },
    {
      feature: t("limitations"),
      sora2: t("sora2Limitations"),
      veo3: t("veo3Limitations")
    }
  ];

  return (
    <section className="py-16 md:py-24 bg-transparent relative overflow-hidden" id="sora2-vs-veo3-comparison">
      <div className="container mx-auto px-4">
        <div className="max-w-6xl mx-auto">
          {/* 标题和描述 */}
          <div className="text-center mb-12">
            <h2 className="text-3xl md:text-4xl lg:text-5xl font-bold text-white mb-6">
              {t("title")}
            </h2>
            <p className="text-lg md:text-xl text-muted-foreground max-w-4xl mx-auto leading-relaxed">
              {t("description")}
            </p>
          </div>

          {/* 对比表格 */}
          <div className="gradient-card rounded-2xl p-6 md:p-8 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px]">
                <thead>
                  <tr className="border-b border-border">
                    <th className="text-left py-4 px-2 md:px-4 text-foreground font-semibold text-base md:text-lg w-1/3">
                      {t("feature")}
                    </th>
                    <th className="text-left py-4 px-2 md:px-4 text-foreground font-semibold text-base md:text-lg w-1/3 bg-accent/20">
                      Sora 2
                    </th>
                    <th className="text-left py-4 px-2 md:px-4 text-foreground font-semibold text-base md:text-lg w-1/3 bg-accent/20">
                      Veo 3
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {comparisonData.map((item, index) => (
                    <tr key={index} className="border-b border-border/50 last:border-b-0">
                      <td className="py-4 md:py-6 px-2 md:px-4 text-foreground font-semibold text-sm md:text-base">
                        {item.feature}
                      </td>
                      <td className="py-4 md:py-6 px-2 md:px-4 text-foreground bg-accent/5 text-sm md:text-base">
                        {item.sora2}
                      </td>
                      <td className="py-4 md:py-6 px-2 md:px-4 text-foreground bg-accent/5 text-sm md:text-base">
                        {item.veo3}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

          </div>
        </div>
      </div>
    </section>
  );
}
