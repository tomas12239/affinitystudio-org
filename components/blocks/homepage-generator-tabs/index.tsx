"use client";

import BrowserImageTool from "@/components/blocks/browser-image-tools";
import { isBrowserToolMode } from "@/components/blocks/browser-image-tools/navigation";
import PixelCanvasLab from "@/components/sites/affinity-studio/pixel-canvas-lab";
import UploadSection, {
  type ImageModelDisplayId,
  type ImageWorkspaceCopy,
  type StudioPendingHandoff,
} from "@/components/blocks/upload-section";
import { FreeImageEntry } from "@/components/sites/affinity-studio/free-image-entry";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { trackAnalyticsEvent } from "@/lib/analytics";
import {
  Check,
  Eraser,
  ImageIcon,
  ImageUp,
  Scissors,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";

export type HomeGeneratorMode =
  | "image"
  | "canvas"
  | "background"
  | "watermark"
  | "upscale"
  | "free-image";

export type IntlMessages = {
  [key: string]: string | IntlMessages;
};

export type HomeGeneratorLabels = {
  freeImage: string;
  image: string;
  canvas?: string;
  background?: string;
  watermark?: string;
  upscale?: string;
};

export default function HomepageGeneratorTabs({
  locale,
  freeImageMessages,
  labels,
  title,
  description,
  sectionId = "studio",
  initialMode = "image",
  initialImageModel,
  imageOnly = true,
  imageWorkspaceCopy,
}: {
  locale: string;
  freeImageMessages: IntlMessages;
  freeVideoMessages?: IntlMessages;
  freeMusicMessages?: IntlMessages;
  labels: HomeGeneratorLabels;
  title?: string;
  description?: string;
  sectionId?: string;
  initialMode?: HomeGeneratorMode;
  initialImageModel?: ImageModelDisplayId;
  initialVideoModelId?: string;
  imageOnly?: boolean;
  imageWorkspaceCopy?: ImageWorkspaceCopy;
  videoErrorMessages?: Record<string, string>;
  videoCreditsLabel?: string;
}) {
  const t = useTranslations();
  const resolvedTitle = title || t("hero.title");
  const resolvedDescription = description || t("hero.subtitle");
  const h1Accent = t("affinityHome.h1Accent", {
    defaultMessage: "AI Photo Editor",
  });
  const [mode, setMode] = useState<HomeGeneratorMode>(initialMode);
  const [freeVisited, setFreeVisited] = useState(false);
  const [pixelLabImageSrc, setPixelLabImageSrc] = useState<string | null>(null);
  const [pendingAiHandoff, setPendingAiHandoff] =
    useState<StudioPendingHandoff | null>(null);

  useEffect(() => {
    if (mode === "free-image") setFreeVisited(true);
  }, [mode]);

  const handleModeClick = (nextMode: HomeGeneratorMode) => {
    trackAnalyticsEvent("homepage_control_clicked", {
      action: "generator_mode",
      source: nextMode,
    });
    setMode(nextMode);
  };

  const handleHandoffToAi = (prompt: string, file?: File) => {
    setPendingAiHandoff({
      id: Date.now() + Math.random(),
      prompt,
      file,
      replaceExisting: true,
    });
    setMode("image");
  };

  const handleAiHandoffConsumed = useCallback((handoffId: number) => {
    setPendingAiHandoff((current) =>
      current && current.id === handoffId ? null : current,
    );
  }, []);

  const handleOpenInPixelLab = (imageUrl: string) => {
    setPixelLabImageSrc(imageUrl);
    setMode("canvas");
  };

  const badges = [
    t("hero.badges.0", { defaultMessage: "No Software Install" }),
    t("hero.badges.1", { defaultMessage: "Prompt & Pixel Darkroom" }),
    t("hero.badges.2", { defaultMessage: "Instant Cutouts & Eraser" }),
    t("hero.badges.3", { defaultMessage: "4K Non-Destructive Export" }),
  ];

  return (
    <section
      id={sectionId}
      aria-label={resolvedTitle}
      className="relative overflow-hidden border-b border-white/[0.08] bg-[#050505] pb-8 pt-2.5 text-[#f5f2eb] sm:pb-12 sm:pt-5"
    >
      {/* Subtle electric lime radial glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[360px] bg-[radial-gradient(ellipse_at_top,rgba(167,241,117,0.12),transparent_64%)]"
      />

      {/* Editorial floating art accents on ultra-wide desktop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-4 top-10 hidden w-36 overflow-hidden rounded-2xl border border-white/10 opacity-45 shadow-2xl 2xl:block"
      >
        <img
          src="/images/affinity-studio/studio-portrait.webp"
          alt=""
          width={1280}
          height={720}
          className="aspect-[4/3] w-full object-cover"
        />
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute right-4 top-12 hidden w-36 overflow-hidden rounded-2xl border border-white/10 opacity-45 shadow-2xl 2xl:block"
      >
        <img
          src="/images/affinity-studio/studio-product-cutout.webp"
          alt=""
          width={1280}
          height={720}
          className="aspect-[4/3] w-full object-cover"
        />
      </div>

      <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Compact high-contrast editorial hero (lifts studio controls & Generate CTA into desktop & mobile fold) */}
        <div className="mx-auto mb-3 max-w-4xl text-center sm:mb-4">
          <div className="mb-2 hidden items-center gap-2 rounded-full border border-[#a7f175]/30 bg-[#a7f175]/10 px-3 py-0.5 text-xs font-semibold text-[#a7f175] sm:inline-flex">
            <span className="size-1.5 rounded-full bg-[#a7f175]" />
            <span>
              {t("hero.kicker", {
                defaultMessage:
                  "Independent Browser Darkroom · Zero Desktop Installer",
              })}
            </span>
          </div>

          <h1 className="font-serif text-3xl font-bold tracking-[-0.03em] text-white sm:text-4xl lg:text-[3.1rem] lg:leading-[1.05]">
            <span translate="no" className="notranslate">
              Affinity Studio
            </span>{" "}
            <em className="font-serif italic text-[#a7f175] not-italic sm:italic">
              {h1Accent}
            </em>
          </h1>

          <p className="mx-auto mt-1.5 max-w-2xl text-balance text-xs leading-5 text-[#b8b3aa] sm:mt-2.5 sm:text-sm sm:leading-6">
            <span>{resolvedDescription}</span>
          </p>

          <ul className="mt-2.5 hidden flex-wrap items-center justify-center gap-x-5 gap-y-1.5 text-xs font-medium text-[#d4cfc6] sm:flex">
            {badges.map((badge) => (
              <li key={badge} className="inline-flex items-center gap-1.5">
                <Check
                  className="size-3.5 shrink-0 text-[#a7f175]"
                  aria-hidden="true"
                />
                <span>{badge}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Affinity Studio 6-Mode Switcher */}
        <Tabs
          value={mode}
          onValueChange={(value) => handleModeClick(value as HomeGeneratorMode)}
          className="w-full"
        >
          <TabsList
            data-home-generator-tabs
            className="mx-auto flex h-auto w-full max-w-5xl justify-start gap-1.5 overflow-x-auto rounded-2xl border border-white/10 bg-[#121110] p-1.5 shadow-[0_20px_60px_rgba(0,0,0,0.6)] sm:grid sm:grid-cols-3 sm:justify-center lg:grid-cols-6"
          >
            <TabsTrigger
              value="image"
              className="flex h-auto min-h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-bold text-[#a8a39b] transition-all hover:text-white data-[state=active]:bg-[#a7f175] data-[state=active]:text-[#0c100b] sm:min-h-11 sm:whitespace-normal sm:text-sm"
            >
              <ImageIcon className="size-4 shrink-0" aria-hidden="true" />
              <span>{labels.image || "AI Photo Editor"}</span>
            </TabsTrigger>

            <TabsTrigger
              value="canvas"
              className="flex h-auto min-h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-bold text-[#a8a39b] transition-all hover:text-white data-[state=active]:bg-[#00d4ff] data-[state=active]:text-[#041318] sm:min-h-11 sm:whitespace-normal sm:text-sm"
            >
              <SlidersHorizontal className="size-4 shrink-0" aria-hidden="true" />
              <span>{labels.canvas || "Pixel Lab"}</span>
            </TabsTrigger>

            <TabsTrigger
              value="background"
              className="flex h-auto min-h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-bold text-[#a8a39b] transition-all hover:text-white data-[state=active]:bg-[#c084fc] data-[state=active]:text-[#140821] sm:min-h-11 sm:whitespace-normal sm:text-sm"
            >
              <Scissors className="size-4 shrink-0" aria-hidden="true" />
              <span>{labels.background || "Remove BG"}</span>
            </TabsTrigger>

            <TabsTrigger
              value="watermark"
              className="flex h-auto min-h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-bold text-[#a8a39b] transition-all hover:text-white data-[state=active]:bg-[#fb7185] data-[state=active]:text-[#1f070c] sm:min-h-11 sm:whitespace-normal sm:text-sm"
            >
              <Eraser className="size-4 shrink-0" aria-hidden="true" />
              <span>{labels.watermark || "Erase Object"}</span>
            </TabsTrigger>

            <TabsTrigger
              value="upscale"
              className="flex h-auto min-h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-bold text-[#a8a39b] transition-all hover:text-white data-[state=active]:bg-[#fbbf24] data-[state=active]:text-[#1c1302] sm:min-h-11 sm:whitespace-normal sm:text-sm"
            >
              <ImageUp className="size-4 shrink-0" aria-hidden="true" />
              <span>{labels.upscale || "4K Upscale"}</span>
            </TabsTrigger>

            <TabsTrigger
              value="free-image"
              className="flex h-auto min-h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-bold text-[#a8a39b] transition-all hover:text-white data-[state=active]:bg-[#ece7de] data-[state=active]:text-[#121110] sm:min-h-11 sm:whitespace-normal sm:text-sm"
            >
              <Sparkles className="size-4 shrink-0" aria-hidden="true" />
              <span>{labels.freeImage || "Free AI Studio"}</span>
            </TabsTrigger>
          </TabsList>
        </Tabs>

        {/* Active Workbench Container */}
        <div className="mt-3 sm:mt-4">
          {mode === "canvas" ? (
            <PixelCanvasLab
              externalImageSrc={pixelLabImageSrc}
              onSendToAi={handleHandoffToAi}
            />
          ) : null}

          {isBrowserToolMode(mode) ? (
            <div className="rounded-2xl border border-white/10 bg-[#121110] p-2 sm:p-4">
              <BrowserImageTool
                key={mode}
                mode={mode}
                onContinueInAi={handleHandoffToAi}
              />
            </div>
          ) : null}

          {mode === "free-image" || freeVisited ? (
            <div hidden={mode !== "free-image"}>
              <div className="rounded-2xl border border-white/10 bg-[#121110] p-2 sm:p-4">
                <FreeImageEntry locale={locale} messages={freeImageMessages} />
              </div>
            </div>
          ) : null}

          {mode === "image" ? (
            <div className="rounded-2xl border border-white/10 bg-[#11100f] p-2 shadow-[0_24px_80px_rgba(0,0,0,0.65)] sm:p-4">
              <UploadSection
                embedded
                hideMediaTabs
                initialMedia="image"
                initialImageModel={initialImageModel}
                redirectToCreateOnStart={false}
                imageOnly={imageOnly}
                imageWorkspaceCopy={imageWorkspaceCopy}
                workflowPreset="default"
                defaultComposerMode="edit"
                pendingHandoff={pendingAiHandoff}
                onHandoffConsumed={handleAiHandoffConsumed}
                onOpenInPixelLab={handleOpenInPixelLab}
              />
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
