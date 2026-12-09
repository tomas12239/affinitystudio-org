"use client";
import React from "react";
import Image, { type ImageProps } from "next/image";
import { useTranslations } from "next-intl";
import { useImageReload } from "@/lib/use-image-reload";

type Extra = { onReady?: () => void; manualRetry?: boolean; onRetryExhausted?: () => void };
function ReloadButton({ retry }: { retry: () => void }) {
  const t = useTranslations("mediaRecovery");
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        retry();
      }}
      className="relative z-50 my-2 rounded-md border border-current bg-background px-3 py-2 text-sm text-foreground focus-visible:outline focus-visible:outline-2"
      title={t("failed")}
    >
      <span>{t("reload")}</span>
    </button>
  );
}
export function RetryImage({
  manualRetry = true,
  onRetryExhausted,
  onReady,
  onError,
  onLoad,
  ...props
}: Omit<React.ImgHTMLAttributes<HTMLImageElement>, "src"> & {
  src?: string;
} & Extra) {
  const state = useImageReload(props.src || "");
  const image = React.useRef<HTMLImageElement>(null);
  const readyKey = React.useRef<string | null>(null);
  const readyCallback = React.useRef(onReady); readyCallback.current = onReady;
  const ready = () => {
    state.loaded();
    if (readyKey.current !== state.key) { readyKey.current = state.key; readyCallback.current?.(); }
  };
  React.useEffect(() => {
    if (image.current?.complete && image.current.naturalWidth > 0) ready();
  }, [state.key]);
  const failureCallback = React.useRef(onRetryExhausted);
  failureCallback.current = onRetryExhausted;
  React.useEffect(() => {
    if (state.failed) failureCallback.current?.();
  }, [state.failed]);
  return (
    <>
      <img
        {...props}
        src={state.src}
        ref={image}
        key={state.key}
        onError={(event) => {
          state.error();
          onError?.(event);
        }}
        onLoad={(event) => {
          ready();
          onLoad?.(event);
        }}
      />
      {state.failed && manualRetry && <ReloadButton retry={state.retry} />}
    </>
  );
}
export function RetryNextImage({
  manualRetry = true,
  onRetryExhausted,
  onReady,
  onError,
  onLoad,
  ...props
}: ImageProps & Extra) {
  const src =
    typeof props.src === "string"
      ? props.src
      : "default" in props.src
        ? props.src.default.src
        : props.src.src;
  const state = useImageReload(src);
  const failureCallback = React.useRef(onRetryExhausted);
  failureCallback.current = onRetryExhausted;
  React.useEffect(() => {
    if (state.failed) failureCallback.current?.();
  }, [state.failed]);
  return (
    <>
      <Image
        {...props}
        src={typeof props.src === "string" ? state.src : props.src}
        unoptimized={state.usedFallback ? true : props.unoptimized}
        key={state.key}
        onError={(event) => {
          state.error();
          onError?.(event);
        }}
        onLoad={(event) => {
          state.loaded();
          onReady?.();
          onLoad?.(event);
        }}
      />
      {state.failed && manualRetry && <ReloadButton retry={state.retry} />}
    </>
  );
}
