"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import BrowserImageTool, { type BrowserToolMode } from "./index";
export default function BrowserImageToolsTabs() {
  const [mode, setMode] = useState<BrowserToolMode>("upscale");
  const t = useTranslations("browser_tools");
  return <section className="w-full space-y-6">
    <div role="group" aria-label="Image tools" className="grid grid-cols-3 gap-2 rounded-xl bg-muted p-2">
      {(["upscale", "background", "watermark"] as const).map(value => <button key={value} type="button" aria-pressed={mode === value} onClick={() => setMode(value)} className={`min-h-[48px] rounded-lg px-2 py-3 text-xs font-semibold sm:text-base ${mode === value ? "bg-primary text-primary-foreground" : "bg-card text-foreground"}`}><span>{t(value + "_tab")}</span></button>)}
    </div>
    <BrowserImageTool key={mode} mode={mode} />
  </section>;
}
