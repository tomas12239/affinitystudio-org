"use client";

import { useHomePresentation } from "./presentation-context";

export function PersonalizedGallery() {
  return useHomePresentation()?.gallery ?? null;
}
