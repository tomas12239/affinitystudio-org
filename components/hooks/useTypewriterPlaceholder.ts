"use client";

import { useEffect, useState } from "react";

type TypewriterPlaceholderOptions = {
  enabled?: boolean;
  typingDelay?: number;
  deletingDelay?: number;
  holdDelay?: number;
  restartDelay?: number;
};

export function useTypewriterPlaceholder(
  text: string,
  {
    enabled = true,
    typingDelay = 42,
    deletingDelay = 22,
    holdDelay = 1800,
    restartDelay = 420,
  }: TypewriterPlaceholderOptions = {}
) {
  const [displayedText, setDisplayedText] = useState("");
  const [caretVisible, setCaretVisible] = useState(true);
  // Start with complete SSR text. Animate only after confirming a fine pointer.
  const [canAnimate, setCanAnimate] = useState(false);

  useEffect(() => {
    const mediaQuery = window.matchMedia(
      "(prefers-reduced-motion: reduce), (hover: none), (pointer: coarse)"
    );
    const updateAnimationPreference = () =>
      setCanAnimate(!mediaQuery.matches && document.visibilityState === "visible");

    updateAnimationPreference();
    mediaQuery.addEventListener("change", updateAnimationPreference);
    document.addEventListener("visibilitychange", updateAnimationPreference);

    return () => {
      mediaQuery.removeEventListener("change", updateAnimationPreference);
      document.removeEventListener("visibilitychange", updateAnimationPreference);
    };
  }, []);

  useEffect(() => {
    if (!enabled || !canAnimate || !text) {
      setDisplayedText(text);
      return;
    }

    let cancelled = false;
    let timeoutId: number | undefined;
    let characterIndex = 0;
    let isDeleting = false;

    setDisplayedText("");

    const schedule = (callback: () => void, delay: number) => {
      timeoutId = window.setTimeout(callback, delay);
    };

    const tick = () => {
      if (cancelled) return;

      if (!isDeleting) {
        characterIndex += 1;
        setDisplayedText(text.slice(0, characterIndex));

        if (characterIndex >= text.length) {
          schedule(() => {
            isDeleting = true;
            tick();
          }, holdDelay);
          return;
        }

        schedule(tick, typingDelay);
        return;
      }

      characterIndex -= 1;
      setDisplayedText(text.slice(0, Math.max(0, characterIndex)));

      if (characterIndex <= 0) {
        schedule(() => {
          isDeleting = false;
          tick();
        }, restartDelay);
        return;
      }

      schedule(tick, deletingDelay);
    };

    schedule(tick, restartDelay);

    return () => {
      cancelled = true;
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
    };
  }, [
    deletingDelay,
    enabled,
    holdDelay,
    canAnimate,
    restartDelay,
    text,
    typingDelay,
  ]);

  useEffect(() => {
    if (!enabled || !canAnimate) {
      setCaretVisible(false);
      return;
    }

    setCaretVisible(true);
    const intervalId = window.setInterval(
      () => setCaretVisible((visible) => !visible),
      480
    );

    return () => window.clearInterval(intervalId);
  }, [enabled, canAnimate]);

  if (!enabled || !canAnimate) return text;
  return `${displayedText}${caretVisible ? "|" : ""}`;
}
