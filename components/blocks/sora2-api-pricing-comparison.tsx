"use client";

import { Check } from "lucide-react";
import { useTranslations } from "next-intl";

export default function Sora2ApiPricingComparison() {
  const t = useTranslations("sora2Pricing");

  return (
    <section className="py-16 md:py-24 bg-transparent relative overflow-hidden" id="sora2-pricing-comparison">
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

          {/* 定价对比表格 */}
          <div className="gradient-card rounded-2xl p-6 md:p-8 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px]">
                <thead>
                  <tr className="border-b border-border">
                    <th className="text-left py-4 px-2 md:px-4 text-foreground font-semibold text-base md:text-lg">
                      {t("provider")}
                    </th>
                    <th className="text-center py-4 px-2 md:px-4 text-foreground font-semibold text-base md:text-lg">
                      {t("sora2")}
                    </th>
                    <th className="text-center py-4 px-2 md:px-4 text-foreground font-semibold text-base md:text-lg">
                      {t("sora2Pro720p")}
                    </th>
                    <th className="text-center py-4 px-2 md:px-4 text-foreground font-semibold text-base md:text-lg">
                      {t("sora2Pro1080p")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {/* Kie.ai 行 */}
                  <tr className="border-b border-border/50">
                    <td className="py-4 md:py-6 px-2 md:px-4">
                      <div className="flex items-center gap-2 md:gap-3">
                        <span className="text-foreground font-semibold text-base md:text-lg">Kie.ai</span>
                        <div className="flex items-center gap-1 text-green-500">
                          <Check className="w-3 h-3 md:w-4 md:h-4" />
                          <span className="text-xs md:text-sm text-green-500 font-medium">{t("recommended")}</span>
                        </div>
                      </div>
                    </td>
                    <td className="text-center py-4 md:py-6 px-2 md:px-4">
                      <div className="text-foreground font-bold text-lg md:text-xl">$0.015 / s</div>
                    </td>
                    <td className="text-center py-4 md:py-6 px-2 md:px-4">
                      <div className="text-foreground font-bold text-lg md:text-xl">$0.045 / s</div>
                    </td>
                    <td className="text-center py-4 md:py-6 px-2 md:px-4">
                      <div className="text-foreground font-bold text-lg md:text-xl">$0.10-0.13 / s</div>
                    </td>
                  </tr>

                  {/* OpenAI 行 */}
                  <tr className="border-b border-border/50">
                    <td className="py-4 md:py-6 px-2 md:px-4">
                      <span className="text-foreground font-semibold text-base md:text-lg">OpenAI</span>
                    </td>
                    <td className="text-center py-4 md:py-6 px-2 md:px-4">
                      <div className="text-foreground font-bold text-lg md:text-xl">$0.10 / s</div>
                    </td>
                    <td className="text-center py-4 md:py-6 px-2 md:px-4">
                      <div className="text-foreground font-bold text-lg md:text-xl">$0.30 / s</div>
                    </td>
                    <td className="text-center py-4 md:py-6 px-2 md:px-4">
                      <div className="text-foreground font-bold text-lg md:text-xl">$0.50 / s</div>
                    </td>
                  </tr>

                  {/* Fal.ai 行 */}
                  <tr>
                    <td className="py-4 md:py-6 px-2 md:px-4">
                      <span className="text-foreground font-semibold text-base md:text-lg">Fal.ai</span>
                    </td>
                    <td className="text-center py-4 md:py-6 px-2 md:px-4">
                      <div className="text-foreground font-bold text-lg md:text-xl">$0.10 / s</div>
                    </td>
                    <td className="text-center py-4 md:py-6 px-2 md:px-4">
                      <div className="text-foreground font-bold text-lg md:text-xl">$0.30 / s</div>
                    </td>
                    <td className="text-center py-4 md:py-6 px-2 md:px-4">
                      <div className="text-foreground font-bold text-lg md:text-xl">$0.50 / s</div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* 底部说明 */}
            <div className="mt-8 pt-6 border-t border-border/50">
              <div className="grid md:grid-cols-3 gap-6 text-center">
                <div className="space-y-2">
                  <h4 className="text-foreground font-semibold text-lg">{t("feature1.title")}</h4>
                  <p className="text-muted-foreground text-sm">{t("feature1.description")}</p>
                </div>
                <div className="space-y-2">
                  <h4 className="text-foreground font-semibold text-lg">{t("feature2.title")}</h4>
                  <p className="text-muted-foreground text-sm">{t("feature2.description")}</p>
                </div>
                <div className="space-y-2">
                  <h4 className="text-foreground font-semibold text-lg">{t("feature3.title")}</h4>
                  <p className="text-muted-foreground text-sm">{t("feature3.description")}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
