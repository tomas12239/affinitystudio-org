import "server-only";
import { matchesRestrictedPresentation } from "./regional-presentation-policy";

import { getCloudflareContext } from "@opennextjs/cloudflare";
import { unstable_noStore as noStore } from "next/cache";
import assets from "@/data/portrait-gallery/assets.json";

export type PortraitGalleryItem = {
  src: string;
  width: number;
  height: number;
  alt: string;
  title: string;
  style: string;
};

const westernSelection = ["download-oct13-01", "download-oct13-02", "download-oct13-03", "download-oct13-04", "download-oct13-05", "download-oct13-06", "download-oct13-07", "download-oct13-08", "download-oct13-09", "download-oct13-10", "download-oct13-11", "download-oct13-12", "download-oct13-13", "download-oct13-14"] as const;

export type BrowserGalleryHints = { timeZone?: unknown; languages?: unknown };

function requestCountry(): string | undefined {
  try { return getCloudflareContext().cf?.country; }
  catch { return undefined; }
}

export function getPortraitGallery(hints: BrowserGalleryHints = {}, trustedEmail?: string): PortraitGalleryItem[] {
  noStore();
  const accountOverride = trustedEmail?.trim().toLowerCase() === "ruijiehua@gmail.com";
  if (!accountOverride && matchesRestrictedPresentation(requestCountry(), hints)) return [];
  return westernSelection.map(key => {
    const asset = assets[key];
    return { src: asset.src, width: asset.width, height: asset.height, alt: asset.alt,
      title: asset.title, style: asset.style };
  });
}
