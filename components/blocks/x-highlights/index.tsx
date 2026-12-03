"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { ClientTweetCard } from "@/components/magicui/twitter-card-client";

export default function XHighlights({ tweetIds }: { tweetIds: string[] }) {
  const t = useTranslations();

  return (
    <section className="py-12 md:py-20 relative overflow-hidden bg-background">
      <div className="absolute inset-0 hero-gradient opacity-90" />
      <div className="absolute inset-0 bg-gradient-to-br from-amber-200/5 via-transparent to-yellow-200/5" />

      <div className="mx-auto w-full px-3 md:px-6 lg:px-8 xl:px-10 relative z-10">
        <div className="text-center mb-8 md:mb-14">
          <h2 className="text-4xl md:text-5xl font-bold mb-3 text-white drop-shadow-sm">
            {t("x_highlights.title")}
          </h2>
          <p className="text-lg text-muted-foreground max-w-3xl mx-auto">
            {t("x_highlights.subtitle")}
          </p>
        </div>

        <div className="mx-auto w-full max-w-[100rem] columns-1 md:columns-3 gap-7 [column-fill:_balance]">
          <div className="hidden" />
          {tweetIds.map((id, idx) => (
            <div
              key={id}
              className={`mb-6 inline-block w-full break-inside-avoid ${
                idx % 3 === 0 ? "pt-2" : idx % 3 === 1 ? "pt-6" : "pt-10"
              }`}
            >
              <ClientTweetCard
                id={id}
                className={`${idx % 3 === 0 ? "rounded-3xl" : idx % 3 === 1 ? "rounded-2xl" : "rounded-xl"} w-full max-w-none border-amber-400/25 bg-card/70`}
              />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}


