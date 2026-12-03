"use client";

import { useEffect } from "react";

const ALLOWED_EVENTS = new Set([
  "prompt_optimizer_hint_viewed",
  "prompt_optimizer_clicked",
  "prompt_optimizer_succeeded",
  "prompt_optimizer_failed",
  "prompt_optimizer_result_applied",
  "prompt_optimizer_result_dismissed",
  "prompt_optimizer_preflight_viewed",
  "prompt_optimizer_original_generated",
]);

type PlausibleWindow = Window & {
  plausible?: ((...args: any[]) => void) & { q?: any[][] };
};

export function VideoPromptOptimizerPlausible({ enabled }: { enabled: boolean }) {
  useEffect(() => {
    if (!enabled || process.env.NODE_ENV !== "production") return;
    const analyticsWindow = window as PlausibleWindow;
    analyticsWindow.plausible = analyticsWindow.plausible || function (...args: any[]) {
      analyticsWindow.plausible!.q = analyticsWindow.plausible!.q || [];
      analyticsWindow.plausible!.q!.push(args);
    };

    const listener = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      if (!detail || !ALLOWED_EVENTS.has(detail.name)) return;
      const rawProperties = detail.properties;
      if (!rawProperties || typeof rawProperties !== "object") return;
      const properties = Object.fromEntries(
        Object.entries(rawProperties).filter(([, value]) =>
          ["string", "number", "boolean"].includes(typeof value),
        ),
      );
      analyticsWindow.plausible?.(detail.name, { props: properties });
    };

    window.addEventListener("video_prompt_optimizer_analytics", listener);
    return () => window.removeEventListener("video_prompt_optimizer_analytics", listener);
  }, [enabled]);

  return null;
}
