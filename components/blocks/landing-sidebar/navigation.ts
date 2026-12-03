import type { LucideIcon } from "lucide-react";
import {
  Aperture,
  BookOpen,
  Clapperboard,
  Eraser,
  Expand,
  Film,
  GalleryVerticalEnd,
  Home,
  ImageIcon,
  ImagePlus,
  Images,
  Layers3,
  Sparkles,
  Type,
  Video,
  Waves,
  WandSparkles,
} from "lucide-react";

export type SidebarCategory =
  | "core"
  | "image"
  | "video"
  | "platform"
  | "tool"
  | "model";

type LandingSidebarItemBase = {
  id: string;
  title: string;
  titleZh?: string;
  icon: LucideIcon;
  category: SidebarCategory;
  enabled?: boolean;
};

export type LandingSidebarLinkItem = LandingSidebarItemBase & {
  type: "link";
  translationKey?: "home" | "create" | "my_creations";
  href: string;
  authRequired?: boolean;
  matchQuery?: Record<string, string>;
  inactiveWhenQueryPresent?: string[];
  localizeFromHeader?: boolean;
};

export type LandingSidebarSubmenuItem = LandingSidebarItemBase & {
  type: "submenu";
  panelTitle: string;
  panelTitleZh?: string;
  panelDescription: string;
  panelDescriptionZh?: string;
  items: LandingSidebarLinkItem[];
};

export type LandingSidebarItem =
  | LandingSidebarLinkItem
  | LandingSidebarSubmenuItem;

export type LandingSidebarSection = {
  id: string;
  label?: string;
  labelZh?: string;
  icon?: LucideIcon;
  items: LandingSidebarItem[];
  enabled?: boolean;
};

const link = (
  item: Omit<LandingSidebarLinkItem, "type">,
): LandingSidebarLinkItem => ({ type: "link", ...item });

const submenu = (
  item: Omit<LandingSidebarSubmenuItem, "type">,
): LandingSidebarSubmenuItem => ({ type: "submenu", ...item });

/**
 * Capability-first navigation.
 *
 * Model and platform pages live under the task users are trying to complete.
 * Future Image to Video and Text to Video landing pages can be added to the
 * relevant submenu without changing the sidebar component hierarchy.
 */
export const LANDING_SIDEBAR_SECTIONS: LandingSidebarSection[] = [
  {
    id: "core",
    items: [
      link({
        id: "home",
        title: "Home",
        titleZh: "首页",
        translationKey: "home",
        href: "/",
        icon: Home,
        category: "core",
      }),
      link({
        id: "create",
        title: "Create",
        titleZh: "创作",
        translationKey: "create",
        href: "/create",
        icon: WandSparkles,
        category: "core",
        authRequired: true,
        enabled: false,
      }),
    ],
  },
  {
    id: "ai-video",
    enabled: false,
    label: "AI Video",
    labelZh: "AI 视频",
    icon: Video,
    items: [
      submenu({
        id: "image-to-video",
        title: "Image to Video",
        titleZh: "图片生成视频",
        panelTitle: "Image to Video",
        panelTitleZh: "图片生成视频",
        panelDescription:
          "Animate a reference image with an AI video workflow.",
        panelDescriptionZh: "使用 AI 视频工作流让参考图片动起来。",
        icon: Images,
        category: "video",
        items: [
          link({
            id: "domo-ai",
            title: "Domo AI",
            href: "/domo-ai",
            icon: Clapperboard,
            category: "platform",
          }),
          link({
            id: "dola-ai-video",
            title: "Dola AI Video",
            href: "/dola-ai-video",
            icon: Video,
            category: "platform",
          }),
          link({
            id: "gemini-video-generator",
            title: "Gemini Video",
            titleZh: "Gemini 视频",
            href: "/gemini-video-generator",
            icon: Video,
            category: "video",
          }),
          link({
            id: "vivago-ai-video",
            title: "Vivago AI Video",
            href: "/vivago-ai-video",
            icon: Film,
            category: "platform",
          }),
          link({
            id: "dreamface-ai",
            title: "DreamFace AI",
            href: "/dreamface-ai",
            icon: Video,
            category: "platform",
          }),
          link({
            id: "dreamina-ai",
            title: "Dreamina AI",
            href: "/dreamina-ai",
            icon: Sparkles,
            category: "platform",
          }),
          link({
            id: "luma-dream-machine",
            title: "Luma Dream Machine",
            href: "/luma-dream-machine",
            icon: Clapperboard,
            category: "platform",
          }),
          link({
            id: "lumina-ai",
            title: "Lumina AI",
            href: "/lumina-ai",
            icon: Film,
            category: "platform",
          }),
          link({
            id: "pika-labs",
            title: "Pika Labs",
            href: "/pika-labs",
            icon: WandSparkles,
            category: "platform",
          }),
          link({
            id: "vibes-ai",
            title: "Vibes AI",
            href: "/vibes-ai",
            icon: Waves,
            category: "platform",
          }),
          link({
            id: "deevid-ai",
            title: "DeeVid AI",
            href: "/deevid-ai",
            icon: Film,
            category: "platform",
          }),
          link({
            id: "jimeng-ai",
            title: "Jimeng AI",
            href: "/jimeng-ai",
            icon: Sparkles,
            category: "platform",
          }),
          link({
            id: "pixverse-ai-video",
            title: "PixVerse AI Video",
            href: "/pixverse-ai-video",
            icon: WandSparkles,
            category: "platform",
          }),
          link({
            id: "viewmax-ai",
            title: "ViewMax AI",
            href: "/viewmax-ai",
            icon: Layers3,
            category: "platform",
          }),
          link({
            id: "vidu-ai",
            title: "Vidu AI",
            href: "/vidu-ai",
            icon: Clapperboard,
            category: "platform",
          }),
          link({
            id: "viggle-ai",
            title: "Viggle AI",
            href: "/viggle-ai",
            icon: Video,
            category: "platform",
          }),
          link({
            id: "openart-ai",
            title: "OpenArt AI",
            href: "/openart-ai",
            icon: Aperture,
            category: "platform",
          }),
          link({
            id: "digen-ai",
            title: "Digen AI",
            href: "/digen-ai",
            icon: Film,
            category: "platform",
          }),
          link({
            id: "snapgen-ai",
            title: "SnapGen AI",
            href: "/snapgen-ai",
            icon: Video,
            category: "platform",
          }),
          link({
            id: "higgsfield-ai",
            title: "Higgsfield AI",
            href: "/higgsfield-ai",
            icon: Aperture,
            category: "platform",
          }),
          link({
            id: "creen-ai",
            title: "Creen AI",
            href: "/creen-ai",
            icon: Layers3,
            category: "platform",
          }),
          link({
            id: "seedance-2-5",
            title: "Seedance 2.5",
            href: "/seedance-2-5",
            icon: Film,
            category: "model",
          }),
          link({
            id: "seedance-2-0",
            title: "Seedance 2.0",
            href: "/seedance-2-0",
            icon: Clapperboard,
            category: "model",
          }),
          link({
            id: "hailuo-03",
            title: "Hailuo 03",
            href: "/hailuo-03",
            icon: Waves,
            category: "model",
          }),
          link({
            id: "kling-3-5",
            title: "Kling 3.5",
            href: "/kling-3-5",
            icon: Film,
            category: "model",
          }),
          link({
            id: "flow-ai-video",
            title: "Flow AI Video",
            titleZh: "Flow AI 视频",
            href: "/flow-ai-video",
            icon: Waves,
            category: "video",
          }),
        ],
      }),
      submenu({
        id: "text-to-video",
        title: "Text to Video",
        titleZh: "文本生成视频",
        panelTitle: "Text to Video",
        panelTitleZh: "文本生成视频",
        panelDescription:
          "Choose a video model and turn a written scene into motion.",
        panelDescriptionZh: "选择视频模型，将文字场景转换成动态视频。",
        icon: Type,
        category: "video",
        items: [
          link({
            id: "seedance-2-5",
            title: "Seedance 2.5",
            href: "/seedance-2-5",
            icon: Film,
            category: "model",
          }),
          link({
            id: "seedance-2-0",
            title: "Seedance 2.0",
            href: "/seedance-2-0",
            icon: Clapperboard,
            category: "model",
          }),
          link({
            id: "hailuo-03",
            title: "Hailuo 03",
            href: "/hailuo-03",
            icon: Waves,
            category: "model",
          }),
          link({
            id: "kling-3-5",
            title: "Kling 3.5",
            href: "/kling-3-5",
            icon: Film,
            category: "model",
          }),
          link({
            id: "flow-ai-video",
            title: "Flow AI Video",
            titleZh: "Flow AI 视频",
            href: "/flow-ai-video",
            icon: Waves,
            category: "video",
          }),
          link({
            id: "creen-ai",
            title: "Creen AI",
            href: "/creen-ai",
            icon: Layers3,
            category: "platform",
          }),
          link({
            id: "dreamface-ai",
            title: "DreamFace AI",
            href: "/dreamface-ai",
            icon: Video,
            category: "platform",
          }),
          link({
            id: "dreamina-ai",
            title: "Dreamina AI",
            href: "/dreamina-ai",
            icon: Sparkles,
            category: "platform",
          }),
          link({
            id: "luma-dream-machine",
            title: "Luma Dream Machine",
            href: "/luma-dream-machine",
            icon: Clapperboard,
            category: "platform",
          }),
          link({
            id: "pika-labs",
            title: "Pika Labs",
            href: "/pika-labs",
            icon: WandSparkles,
            category: "platform",
          }),
          link({
            id: "deevid-ai",
            title: "DeeVid AI",
            href: "/deevid-ai",
            icon: Film,
            category: "platform",
          }),
          link({
            id: "jimeng-ai",
            title: "Jimeng AI",
            href: "/jimeng-ai",
            icon: Sparkles,
            category: "platform",
          }),
          link({
            id: "pixverse-ai-video",
            title: "PixVerse AI Video",
            href: "/pixverse-ai-video",
            icon: WandSparkles,
            category: "platform",
          }),
          link({
            id: "viewmax-ai",
            title: "ViewMax AI",
            href: "/viewmax-ai",
            icon: Layers3,
            category: "platform",
          }),
          link({
            id: "vidu-ai",
            title: "Vidu AI",
            href: "/vidu-ai",
            icon: Clapperboard,
            category: "platform",
          }),
          link({
            id: "openart-ai",
            title: "OpenArt AI",
            href: "/openart-ai",
            icon: Aperture,
            category: "platform",
          }),
          link({
            id: "magic-light-ai",
            title: "Magic Light AI",
            href: "/magic-light-ai",
            icon: Film,
            category: "platform",
          }),
          link({
            id: "vibes-ai",
            title: "Vibes AI",
            href: "/vibes-ai",
            icon: Waves,
            category: "platform",
          }),
          link({
            id: "pippit-ai",
            title: "Pippit AI",
            href: "/pippit-ai",
            icon: Clapperboard,
            category: "platform",
          }),
          link({
            id: "toonbee-ai",
            title: "ToonBee AI",
            href: "/toonbee-ai",
            icon: Sparkles,
            category: "platform",
          }),
          link({
            id: "kira-ai",
            title: "Kira AI",
            href: "/kira-ai",
            icon: WandSparkles,
            category: "platform",
          }),
        ],
      }),
      link({
        id: "free-ai-video",
        title: "Free AI Video",
        titleZh: "免费 AI 视频",
        href: "/tools/free-video-generator",
        icon: Film,
        category: "video",
      }),
    ],
  },
  {
    id: "ai-image",
    enabled: false,
    label: "AI Image",
    labelZh: "AI 图片",
    icon: ImageIcon,
    items: [
      submenu({
        id: "text-to-image",
        title: "Text to Image",
        titleZh: "文本生成图片",
        panelTitle: "Text to Image",
        panelTitleZh: "文本生成图片",
        panelDescription:
          "Generate an image from a prompt with a focused image model.",
        panelDescriptionZh: "选择图片模型，将文字描述生成图片。",
        icon: Type,
        category: "image",
        items: [
          link({
            id: "nano-banana",
            title: "Nano Banana",
            href: "/nano-banana",
            icon: Sparkles,
            category: "model",
          }),
          link({
            id: "nano-banana-2-5",
            title: "Nano Banana 2.5",
            href: "/nano-banana-2-5",
            icon: Sparkles,
            category: "model",
          }),
          link({
            id: "gpt-image-2",
            title: "GPT Image 2",
            href: "/gpt-image-2",
            icon: ImageIcon,
            category: "model",
          }),
          link({
            id: "deepai-image-generator",
            title: "Deep AI Image Generator",
            href: "/deepai-image-generator",
            icon: Sparkles,
            category: "platform",
          }),
          link({
            id: "leonardo-ai-image-generator",
            title: "Leonardo AI Image Generator",
            href: "/leonardo-ai-image-generator",
            icon: ImageIcon,
            category: "platform",
          }),
        ],
      }),
      submenu({
        id: "image-to-image",
        title: "Image to Image",
        titleZh: "图片编辑与转换",
        panelTitle: "Image to Image",
        panelTitleZh: "图片编辑与转换",
        panelDescription:
          "Edit, transform, and restyle an existing image with AI.",
        panelDescriptionZh: "使用 AI 编辑、转换和重塑现有图片。",
        icon: ImagePlus,
        category: "image",
        items: [
          link({
            id: "gemini-ai-photo-editor",
            title: "Gemini AI Photo Editor",
            titleZh: "Gemini AI 图片编辑器",
            href: "/gemini-ai-photo-editor",
            icon: ImagePlus,
            category: "image",
          }),
          link({
            id: "picsart-photo-editor",
            title: "Picsart Photo Editor",
            href: "/picsart-photo-editor",
            icon: ImagePlus,
            category: "platform",
          }),
          link({
            id: "creen-ai",
            title: "Creen AI",
            href: "/creen-ai",
            icon: Layers3,
            category: "platform",
          }),
        ],
      }),
      submenu({
        id: "image-upscaler",
        title: "Image Upscaler",
        titleZh: "图片放大",
        panelTitle: "Image Upscaler",
        panelTitleZh: "图片放大",
        panelDescription:
          "Increase image resolution for ecommerce, print, and design.",
        panelDescriptionZh: "提升图片分辨率，用于电商、印刷和设计。",
        icon: Expand,
        category: "tool",
        items: [
          link({
            id: "upscayl",
            title: "Upscayl",
            href: "/upscayl",
            icon: Expand,
            category: "model",
          }),
          link({
            id: "upscale-media",
            title: "Upscale Media",
            href: "/upscale-media",
            icon: Expand,
            category: "model",
          }),
        ],
      }),
      link({
        id: "background-remover",
        title: "Background Remover",
        titleZh: "去背景",
        href: "/background-remover",
        icon: Eraser,
        category: "tool",
      }),
      link({
        id: "watermark-remover",
        title: "Watermark Remover",
        titleZh: "去水印",
        href: "/watermark-remover",
        icon: Eraser,
        category: "tool",
      }),
      link({
        id: "free-ai-image",
        title: "Free AI Image",
        titleZh: "免费 AI 图片",
        href: "/tools/free-image-generator",
        icon: ImageIcon,
        category: "image",
      }),
    ],
  },
  {
    id: "learn",
    enabled: false,
    label: "Learn",
    labelZh: "学习",
    items: [link({id: "blog", title: "Blog · English", titleZh: "博客 · English", href: "/blog/", icon: BookOpen, category: "core"})],
  },
  {
    id: "account",
    items: [
      link({
        id: "my-creations",
        title: "My Creations",
        titleZh: "我的创作",
        translationKey: "my_creations",
        href: "/my-images",
        icon: GalleryVerticalEnd,
        category: "core",
        authRequired: true,
      }),
    ],
  },
];

export function getEnabledSidebarSections() {
  return LANDING_SIDEBAR_SECTIONS.filter(
    (section) => section.enabled !== false,
  )
    .map((section) => ({
      ...section,
      items: section.items
        .filter((item) => item.enabled !== false)
        .map((item) =>
          item.type === "submenu"
            ? {
                ...item,
                items: item.items.filter((child) => child.enabled !== false),
              }
            : item,
        )
        .filter(
          (item) => item.type === "link" || item.items.length > 0,
        ),
    }))
    .filter((section) => section.items.length > 0);
}

export function getSidebarSubmenus() {
  return getEnabledSidebarSections().flatMap((section) =>
    section.items.filter(
      (item): item is LandingSidebarSubmenuItem => item.type === "submenu",
    ),
  );
}
