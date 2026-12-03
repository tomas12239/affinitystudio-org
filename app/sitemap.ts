import { MetadataRoute } from "next";
import { BASE_URL } from "@/lib/seo";
import { PHASE_ONE_PUBLIC_PATHS } from "@/lib/phase-one-routes";

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = BASE_URL.replace(/\/+$/, "");

  // Do not emit lastModified until it can be sourced from reliable content
  // modification data. An inaccurate date is worse than omitting the field.
  return PHASE_ONE_PUBLIC_PATHS.map((pathname) => ({
    url: `${baseUrl}${pathname === "/" ? "" : pathname}/`,
  }));
}
