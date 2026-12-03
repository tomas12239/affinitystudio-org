import "server-only";

import { getLocale } from "next-intl/server";
import type { PortraitGalleryItem } from "@/lib/portrait-gallery.server";
import { getAffinityStudioHomeContent } from "@/lib/photo-tea-home-content";
import { faceSwapCopy } from "@/lib/face-swap/copy";
import { SelectedToolEntry } from "./selected-tool-entry";
import { FreeImageEntry } from "./free-image-entry";
import { ImageGallerySection } from "./image-gallery-section";
import type { HomePresentation } from "./presentation-context";
import selectedToolAsset from "@/.generated/selected-tool.json";

// One request owns both selections. Never serialize the policy, a group ID,
// the alternate tool, or the unselected portrait catalog into this response.
export async function renderHomePresentation(items: PortraitGalleryItem[] = []): Promise<HomePresentation> {
  const locale = await getLocale();
  const copy = await getAffinityStudioHomeContent();
  const messages = await import(`@/i18n/messages/AI-Image/Free-Image-Generator/${locale}.json`)
    .then(module => module.default)
    .catch(() => import("@/i18n/messages/AI-Image/Free-Image-Generator/en.json").then(module => module.default));
  return {
    tool: items.length
      ? { label: faceSwapCopy(locale).title, analyticsSource: "face-swap", content: <SelectedToolEntry src={selectedToolAsset.src} /> }
      : { label: messages.nav.short_title, analyticsSource: "free-image", content: <FreeImageEntry locale={locale} messages={{ generator: messages.generator }} /> },
    gallery: <ImageGallerySection copy={copy.gallery} items={items} />,
  };
}
