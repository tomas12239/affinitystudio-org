"use client";
import { useTranslations } from "next-intl";
import { TabsTrigger } from "@/components/ui/tabs";
import type { BrowserToolMode } from "./index";
export function isBrowserToolMode(value: string): value is BrowserToolMode {
  return value === "upscale" || value === "background" || value === "watermark";
}
export default function BrowserToolTabs({ value, onValueChange }: {
  value: string; onValueChange: (mode: BrowserToolMode) => void;
}) {
  const t = useTranslations("browser_tools");
  return <div role="group" aria-label="Free image tools" data-browser-tool-tabs className="mx-auto mb-4 grid w-full max-w-3xl grid-cols-3 gap-1.5 rounded-2xl border border-border bg-muted/60 p-1.5 sm:mb-6 sm:gap-2 sm:p-2">
    {(["upscale", "background", "watermark"] as const).map(mode => <button key={mode} type="button" aria-pressed={value === mode} onClick={() => onValueChange(mode)} className={`min-h-[48px] min-w-0 break-words whitespace-normal rounded-xl px-2 py-2 text-center text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-3 sm:text-sm ${value === mode ? "bg-primary text-primary-foreground" : "bg-card text-foreground hover:bg-accent hover:text-accent-foreground"}`}><span>{t(mode + "_tab")}</span></button>)}
  </div>;
}

// Render directly inside the shared tab list so all six tools share selection and keyboard navigation.
export function BrowserToolTabTriggers() {
  const t = useTranslations("browser_tools");
  return <>{(["upscale", "background", "watermark"] as const).map(mode => (
    <TabsTrigger key={mode} value={mode} data-browser-tool-tab
      className="h-auto min-h-12 min-w-0 whitespace-normal rounded-xl px-2 py-2 text-xs font-black leading-tight text-slate-400 transition-all data-[state=active]:bg-emerald-400 data-[state=active]:text-emerald-950 data-[state=active]:shadow-[0_10px_28px_rgba(52,211,153,0.22)] min-[380px]:text-sm">
      <span className="min-w-0 text-balance">{t(mode + "_tab")}</span>
    </TabsTrigger>
  ))}</>;
}
