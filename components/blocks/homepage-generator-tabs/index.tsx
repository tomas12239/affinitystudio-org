"use client";

import BrowserImageTool from "@/components/blocks/browser-image-tools";
import { isBrowserToolMode } from "@/components/blocks/browser-image-tools/navigation";
import PixelCanvasLab from "@/components/sites/affinity-studio/pixel-canvas-lab";
import UploadSection, {
  type ImageModelDisplayId,
  type ImageWorkspaceCopy,
} from "@/components/blocks/upload-section";
import { FreeImageEntry } from "@/components/sites/affinity-studio/free-image-entry";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { trackAnalyticsEvent } from "@/lib/analytics";
import { applyExamplePrompt } from "@/lib/example-prompt";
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
import { useEffect, useState } from "react";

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

const QUICK_STUDIO_PROMPTS = [
  {
    label: "Studio rim light",
    prompt:
      "Balance shadows with crisp directional studio rim lighting while preserving natural skin texture, clothing details, and authentic camera grain",
  },
  {
    label: "Travertine product plinth",
    prompt:
      "Place the product on a clean warm travertine stone surface against a calm neutral studio wall with realistic soft contact shadows",
  },
  {
    label: "Erase cables & clutter",
    prompt:
      "Remove stray cables, signs, and background clutter seamlessly while preserving architectural perspective and daylight shadows",
  },
  {
    label: "Neutral white balance",
    prompt:
      "Neutralize harsh yellow indoor cast, recover crisp shadow detail, and refine micro-contrast cleanly without artificial HDR halos",
  },
];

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
  const quickPromptsLabel = t("affinityHome.quickPromptsLabel", {
    defaultMessage: "Studio presets:",
  });
  const rawQuickPrompts = t.raw("affinityHome.quickPrompts");
  const quickPrompts = Array.isArray(rawQuickPrompts)
    ? (rawQuickPrompts as { label: string; prompt: string }[])
    : QUICK_STUDIO_PROMPTS;
  const [mode, setMode] = useState<HomeGeneratorMode>(initialMode);
  const [freeVisited, setFreeVisited] = useState(false);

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

  const applyQuickPrompt = (prompt: string) => {
    setMode("image");
    window.setTimeout(() => {
      applyExamplePrompt({ media: "image", prompt });
    }, 60);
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
      className="relative overflow-hidden border-b border-white/[0.08] bg-[#050505] pb-10 pt-4 text-[#f5f2eb] sm:pb-16 sm:pt-10"
    >
      {/* Subtle electric lime radial glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[420px] bg-[radial-gradient(ellipse_at_top,rgba(167,241,117,0.12),transparent_64%)]"
      />

      {/* Editorial floating art accents on ultra-wide desktop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-4 top-12 hidden w-36 overflow-hidden rounded-2xl border border-white/10 opacity-45 shadow-2xl 2xl:block"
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
        className="pointer-events-none absolute right-4 top-16 hidden w-36 overflow-hidden rounded-2xl border border-white/10 opacity-45 shadow-2xl 2xl:block"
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
        {/* Compact high-contrast editorial hero (lifts studio controls into mobile fold) */}
        <div className="mx-auto mb-4 max-w-4xl text-center sm:mb-8">
          <div className="mb-3 hidden items-center gap-2 rounded-full border border-[#a7f175]/30 bg-[#a7f175]/10 px-3.5 py-1 text-xs font-semibold text-[#a7f175] sm:inline-flex">
            <span className="size-1.5 rounded-full bg-[#a7f175]" />
            <span>
              {t("hero.kicker", {
                defaultMessage:
                  "Independent Browser Darkroom · Zero Desktop Installer",
              })}
            </span>
          </div>

          <h1 className="font-serif text-3xl font-bold tracking-[-0.03em] text-white sm:text-5xl lg:text-[3.5rem] lg:leading-[1.04]">
            <span translate="no" className="notranslate">
              Affinity Studio
            </span>{" "}
            <em className="font-serif italic text-[#a7f175] not-italic sm:italic">
              {h1Accent}
            </em>
          </h1>

          <p className="mx-auto mt-2 max-w-2xl text-balance text-xs leading-5 text-[#b8b3aa] sm:mt-4 sm:text-base sm:leading-7">
            <span>{resolvedDescription}</span>
          </p>

          <ul className="mt-4 hidden flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs font-medium text-[#d4cfc6] sm:flex">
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

        {/* Quick Studio Prompts */}
        {mode === "image" && (
          <div className="mx-auto mt-3 hidden max-w-5xl flex-wrap items-center justify-center gap-2 sm:flex">
            <span className="text-xs font-semibold text-[#8f8a82]">
              <span>{quickPromptsLabel}</span>
            </span>
            {quickPrompts.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => applyQuickPrompt(item.prompt)}
                className="rounded-full border border-white/12 bg-[#141312] px-3 py-1 text-xs font-medium text-[#d6d1c8] transition hover:border-[#a7f175]/60 hover:bg-[#1c1f18] hover:text-[#a7f175]"
              >
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        )}

        {/* Active Workbench Container */}
        <div className="mt-5">
          {mode === "canvas" ? (
            <PixelCanvasLab onSendToAi={applyQuickPrompt} />
          ) : null}

          {isBrowserToolMode(mode) ? (
            <div className="rounded-2xl border border-white/10 bg-[#121110] p-2 sm:p-4">
              <BrowserImageTool key={mode} mode={mode} />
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
              />
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
