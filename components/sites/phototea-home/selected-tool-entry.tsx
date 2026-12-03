"use client";

import * as React from "react";
import * as jsxRuntime from "react/jsx-runtime";
import { useLocale } from "next-intl";
import { useAppContext } from "@/contexts/app";
import type { SelectedToolProps } from "@/types/selected-tool";

type Tool = React.ComponentType<SelectedToolProps>;
const runtime = { react: React, "react/jsx-runtime": jsxRuntime };

// The URL arrives only in the selected server response. A native module import
// deliberately keeps this separate build out of Next's global chunk registry.
export function SelectedToolEntry({ src }: { src: string }) {
  const locale = useLocale();
  const { user, setUser, setShowSignModal, setShowPricingModal } = useAppContext();
  const [loaded, setLoaded] = React.useState<{ src: string; Tool: Tool } | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [attempt, retry] = React.useReducer((n: number) => n + 1, 0);

  React.useEffect(() => {
    let active = true;
    setFailed(false);
    async function load() {
      if (!/^\/_tools\/[a-f0-9]{64}\.js$/.test(src)) throw new Error("invalid_tool_asset");
      const module = await import(/* webpackIgnore: true */ /* @vite-ignore */ (attempt ? `${src}?retry=${attempt}` : src));
      const Tool: Tool = module.createTool(runtime);
      if (typeof Tool !== "function") throw new Error("invalid_tool_module");
      if (active) setLoaded({ src, Tool });
    }
    load().catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [src, attempt]);

  if (loaded?.src === src) {
    return <loaded.Tool locale={locale} user={user} setUser={setUser}
      setShowSignModal={setShowSignModal} setShowPricingModal={setShowPricingModal} />;
  }
  if (failed) return <div role="alert" className="rounded-2xl border border-white/15 p-6 text-center">
    <p>{locale.startsWith("zh") ? "工具加载失败，请重试。" : "The tool could not load. Please try again."}</p>
    <button type="button" onClick={retry} className="mt-3 min-h-11 rounded-xl border border-white/20 px-4">
      <span>{locale.startsWith("zh") ? "重试" : "Try again"}</span>
    </button>
  </div>;
  return <div aria-busy="true" className="min-h-96 animate-pulse rounded-2xl bg-white/5" />;
}
