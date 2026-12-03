"use server";

import { getPortraitGallery, type BrowserGalleryHints } from "@/lib/portrait-gallery.server";
import { getUserEmail } from "@/services/user";
import { renderHomePresentation } from "./presentation.server";

export async function resolveHomePresentation(hints: BrowserGalleryHints) {
  return renderHomePresentation(getPortraitGallery(hints, await getUserEmail()));
}
