"use client";
import { useEffect, useRef, useState } from "react";
import { getFallbackImagePreviewUrl } from "@/lib/image-preview-proxy";

/**
 * Reload a failed image without creating a new generation task or mutating signed URLs.
 * Attempt 0 always loads the original URL directly (zero overhead for normal users).
 * On retry (revision >= 1), unsigned allowlisted R2 bucket URLs switch to same-origin
 * streaming /api/image-preview fallback to rescue networks where *.r2.dev is blocked.
 */
export function useImageReload(src: string, maxRetries = 2, retryDelay = 2000) {
  const [revision, setRevision] = useState(0);
  const [failed, setFailed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const attempts = useRef(0);
  const active = useRef(src);
  const mounted = useRef(true);
  const clear = () => { if (timer.current !== null) clearTimeout(timer.current); timer.current = null; };
  useEffect(() => {
    active.current = src; mounted.current = true; attempts.current = 0; setRevision(0); setFailed(false);
    return () => { mounted.current = false; clear(); };
  }, [src]);
  const current = () => mounted.current && active.current === src;
  const loaded = () => { if (current()) { clear(); setFailed(false); } };
  const error = () => {
    if (!current() || timer.current !== null || failed) return;
    if (attempts.current >= maxRetries) { setFailed(true); return; }
    const delay = retryDelay * (attempts.current === 0 ? 1 : 2.5);
    attempts.current += 1;
    timer.current = setTimeout(() => {
      timer.current = null;
      if (current()) setRevision(value => value + 1);
    }, delay);
  };
  const retry = () => {
    clear(); attempts.current = 0; setFailed(false); setRevision(value => value + 1);
  };
  const fallbackSrc = revision > 0 ? getFallbackImagePreviewUrl(src) : null;
  const activeSrc = fallbackSrc ?? src;
  return {
    key: `${activeSrc}:${revision}`,
    src: activeSrc,
    usedFallback: Boolean(fallbackSrc),
    failed,
    loaded,
    error,
    retry,
  };
}
