"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useSession } from "next-auth/react";
import { resolveHomePresentation } from "./presentation-action";

export type HomePresentation = {
  tool: { label: string; content: ReactNode; analyticsSource: string };
  gallery: ReactNode;
};
const PresentationContext = createContext<HomePresentation | null>(null);
export const useHomePresentation = () => useContext(PresentationContext);

export function HomePresentationProvider({ children, initial }: { children: ReactNode; initial: HomePresentation }) {
  const { data: session } = useSession();
  const [content, setContent] = useState<HomePresentation>(initial);
  useEffect(() => {
    let active = true;
    setContent(initial);
    let timeZone: string | undefined;
    try { timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch {}
    const languages = [...navigator.languages, navigator.language].filter(Boolean);
    resolveHomePresentation({ timeZone, languages }).then(result => {
      if (active) setContent(result);
    }).catch(() => { /* Preserve the server-rendered public fallback on failure. */ });
    return () => { active = false; };
  }, [session?.user?.uuid, initial]);
  return <PresentationContext.Provider value={content}>{children}</PresentationContext.Provider>;
}
