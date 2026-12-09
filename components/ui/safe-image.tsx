"use client";

import { useState, useEffect, useRef } from "react";
import { useImageReload } from "@/lib/use-image-reload";
import { useTranslations } from "next-intl";
import Image from "next/image";
import { Loader2, ImageIcon } from "lucide-react";

interface SafeImageProps {
  src: string;
  alt: string;
  width?: number;
  height?: number;
  fill?: boolean;
  className?: string;
  loadingText?: string;
  sizes?: string;
  onError?: () => void;
  onLoad?: () => void;
}

export function SafeImage({
  src,
  alt,
  width,
  height,
  fill = false,
  className = "",
  loadingText = "Loading...",
  sizes,
  onError,
  onLoad,
}: SafeImageProps) {
  const reload = useImageReload(src);
  const imageRef = useRef<HTMLImageElement>(null);
  const t = useTranslations("mediaRecovery");
  const imageError = reload.failed;
  const [isLoading, setIsLoading] = useState(true);
  const timeoutRef = useRef<NodeJS.Timeout | null>(null);
  const LOAD_TIMEOUT = 10000; // 10秒超时

  useEffect(() => {
    // 重置状态当src改变时
    setIsLoading(true);

    // 设置超时，如果图片在10秒内没有加载完成，隐藏加载状态
    timeoutRef.current = setTimeout(() => {
      setIsLoading(false);
    }, LOAD_TIMEOUT);

    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, [src]);

  useEffect(() => {
    if (imageRef.current?.complete && imageRef.current.naturalWidth > 0) {
      reload.loaded();
      setIsLoading(false);
    }
  }, [src, reload.key]);
  const handleError = () => { reload.error(); };
  useEffect(() => { if (reload.failed) { setIsLoading(false); onError?.(); } }, [reload.failed]);

  const handleLoad = () => {
    reload.loaded();
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    setIsLoading(false);
    onLoad?.();
  };

  if (imageError) {
    return (
      <div className={`flex items-center justify-center bg-muted ${className}`}>
        <div className="text-center p-4">
          <ImageIcon className="w-8 h-8 mx-auto mb-2 text-muted-foreground" />
          <p className="text-xs text-muted-foreground"><span>{t("failed")}</span></p>
          <button type="button" onClick={() => { setIsLoading(true); reload.retry(); }} className="relative z-50 mt-2 rounded bg-primary px-3 py-2 text-sm text-primary-foreground focus-visible:outline"><span>{t("reload")}</span></button>
        </div>
      </div>
    );
  }

  // 判断是否应该使用unoptimized（静态资源、base64、blob等）
  const shouldUnoptimize = 
    src.startsWith("data:") || 
    src.startsWith("blob:") || 
    src.startsWith("/imgs/") ||
    src.startsWith("http://") ||
    src.startsWith("https://");

  // 对于静态资源，直接使用原生 img 标签，更可靠
  const useNativeImg = src.startsWith("/imgs/") || src.startsWith("http://") || src.startsWith("https://");

  return (
    <div className={fill ? "relative w-full h-full" : "relative"}>
      {isLoading && (
        <div className="absolute inset-0 flex items-center justify-center bg-muted/50 z-10">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
        </div>
      )}
      {useNativeImg ? (
        // 使用原生 img 标签，更可靠
        fill ? (
          <img ref={imageRef} key={reload.key}
            src={reload.src}
            alt={alt}
            className={className}
            onError={handleError}
            onLoad={handleLoad}
            style={{ 
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover'
            }}
            loading="lazy"
          />
        ) : (
          <img ref={imageRef} key={reload.key}
            src={reload.src}
            alt={alt}
            width={width}
            height={height}
            className={className}
            onError={handleError}
            onLoad={handleLoad}
            loading="lazy"
          />
        )
      ) : (
        // 使用 Next.js Image 组件处理其他情况
        fill ? (
          <Image ref={imageRef} key={reload.key}
            src={reload.src}
            alt={alt}
            fill
            className={className}
            sizes={sizes}
            onError={handleError}
            onLoad={handleLoad}
            unoptimized={reload.usedFallback ? true : shouldUnoptimize}
            priority={false}
          />
        ) : (
          <Image ref={imageRef} key={reload.key}
            src={reload.src}
            alt={alt}
            width={width}
            height={height}
            className={className}
            sizes={sizes}
            onError={handleError}
            onLoad={handleLoad}
            unoptimized={reload.usedFallback ? true : shouldUnoptimize}
            priority={false}
          />
        )
      )}
    </div>
  );
}

