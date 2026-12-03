"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  Check,
  CircleCheckBig,
  Copy,
  ExternalLink,
  Gift,
  Loader2,
  LockKeyhole,
  Share2,
  X,
} from "lucide-react";
import {
  FaFacebookF,
  FaRedditAlien,
  FaTelegramPlane,
  FaWhatsapp,
} from "react-icons/fa";
import { FaXTwitter } from "react-icons/fa6";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { useSession } from "next-auth/react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { copyText } from "@/lib/copy-text";
import { trackShareAnalyticsEvent } from "@/lib/analytics";
import {
  normalizeRedditPostUrl,
  REDDIT_REWARD_CREDITS,
} from "@/lib/reddit-reward-review";
import { useAppContext } from "@/contexts/app";
import type { CreateMediaShareInput, SharedMediaType } from "@/types/media-share";

type ShareEntryPoint = "active_button" | "post_download_nudge";
type ShareChannel = "x" | "facebook" | "whatsapp" | "telegram" | "copy_link" | "system";

type ShareCreationProps = {
  mediaType: SharedMediaType;
  mediaUrl: string;
  previewUrl?: string;
  modelId?: string;
  modelLabel?: string;
  aspectRatio?: string;
  source: string;
  downloadCompletedSignal?: number;
  buttonClassName?: string;
  buttonLabel?: string;
};

const SESSION_NUDGE_COUNT_KEY = "seed-imagine:share-nudge-count:v1";
const NUDGE_DURATION_MS = 8_000;

function shortHash(value: string) {
  let hash = 0;
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
  }
  return hash.toString(36);
}

function getUserType(
  user: ReturnType<typeof useAppContext>["user"],
  sessionStatus: "loading" | "authenticated" | "unauthenticated",
) {
  if (sessionStatus === "loading") return "unknown";
  if (!user) return sessionStatus === "authenticated" ? "signed_in" : "anonymous";
  if (user.credits?.is_recharged || user.credits?.is_pro) return "paid";
  return "free";
}

export default function ShareCreation({
  mediaType,
  mediaUrl,
  previewUrl,
  modelId,
  modelLabel,
  aspectRatio,
  source,
  downloadCompletedSignal = 0,
  buttonClassName,
  buttonLabel,
}: ShareCreationProps) {
  const t = useTranslations("share_creation");
  const defaultMessage = t("default_message");
  const { user, setShowSignModal } = useAppContext();
  const { status: sessionStatus } = useSession();
  const [mounted, setMounted] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [nudgeOpen, setNudgeOpen] = useState(false);
  const [message, setMessage] = useState(defaultMessage);
  const [messageEdited, setMessageEdited] = useState(false);
  const [shareUrl, setShareUrl] = useState("");
  const [creatingShare, setCreatingShare] = useState(false);
  const [copyComplete, setCopyComplete] = useState(false);
  const [entryPoint, setEntryPoint] = useState<ShareEntryPoint>("active_button");
  const [redditDialogOpen, setRedditDialogOpen] = useState(false);
  const [redditPostUrl, setRedditPostUrl] = useState("");
  const [redditSubmitting, setRedditSubmitting] = useState(false);
  const [redditSubmitted, setRedditSubmitted] = useState(false);
  const [redditError, setRedditError] = useState("");
  const [desktopNudgePosition, setDesktopNudgePosition] = useState<{
    left: number;
    top: number;
  } | null>(null);
  const shareButtonRef = useRef<HTMLButtonElement | null>(null);
  const previousDownloadSignal = useRef(0);
  const actionViewedFor = useRef("");
  const sharePromiseRef = useRef<Promise<string> | null>(null);
  const redditSubmitLockRef = useRef(false);
  const nudgeTimerRef = useRef<number | null>(null);

  const analyticsContext = useMemo(
    () => ({
      mediaType,
      source,
      modelId,
      aspectRatio,
      userType: getUserType(user, sessionStatus),
      accountCountry: user?.country_code,
    }),
    [aspectRatio, mediaType, modelId, sessionStatus, source, user],
  );

  const assetNudgeKey = useMemo(
    () => `seed-imagine:share-nudge:${mediaType}:${shortHash(mediaUrl)}`,
    [mediaType, mediaUrl],
  );

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!nudgeOpen) {
      setDesktopNudgePosition(null);
      return;
    }

    const updateDesktopNudgePosition = () => {
      const button = shareButtonRef.current;
      if (!button) return;

      const rect = button.getBoundingClientRect();
      const popoverWidth = 360;
      const viewportPadding = 12;
      setDesktopNudgePosition({
        left: Math.min(
          window.innerWidth - popoverWidth - viewportPadding,
          Math.max(viewportPadding, rect.right - popoverWidth),
        ),
        top: rect.bottom + 12,
      });
    };

    updateDesktopNudgePosition();
    window.addEventListener("resize", updateDesktopNudgePosition);
    window.addEventListener("scroll", updateDesktopNudgePosition, true);

    return () => {
      window.removeEventListener("resize", updateDesktopNudgePosition);
      window.removeEventListener("scroll", updateDesktopNudgePosition, true);
    };
  }, [nudgeOpen]);

  useEffect(() => {
    setDialogOpen(false);
    setNudgeOpen(false);
    setRedditDialogOpen(false);
    setShareUrl("");
    setMessage(defaultMessage);
    setMessageEdited(false);
    setCopyComplete(false);
    setRedditPostUrl("");
    setRedditSubmitted(false);
    setRedditError("");
    sharePromiseRef.current = null;
    if (nudgeTimerRef.current) window.clearTimeout(nudgeTimerRef.current);
  }, [defaultMessage, mediaUrl]);

  useEffect(() => {
    const assetKey = `${mediaType}:${mediaUrl}`;
    if (
      !mediaUrl ||
      analyticsContext.userType === "unknown" ||
      actionViewedFor.current === assetKey
    ) return;
    actionViewedFor.current = assetKey;
    trackShareAnalyticsEvent("share_action_viewed", analyticsContext);
  }, [analyticsContext, mediaType, mediaUrl]);

  const dismissNudge = useCallback(
    (reason: "not_now" | "close" | "auto" | "share") => {
      setNudgeOpen(false);
      if (nudgeTimerRef.current) clearTimeout(nudgeTimerRef.current);
      trackShareAnalyticsEvent("share_nudge_dismissed", {
        ...analyticsContext,
        reason,
      });
    },
    [analyticsContext],
  );

  useEffect(() => {
    if (
      !downloadCompletedSignal ||
      downloadCompletedSignal === previousDownloadSignal.current
    ) {
      return;
    }
    previousDownloadSignal.current = downloadCompletedSignal;
    trackShareAnalyticsEvent("download_completed", analyticsContext);

    try {
      const seenAsset = window.sessionStorage.getItem(assetNudgeKey) === "1";
      const sessionCount = Number(
        window.sessionStorage.getItem(SESSION_NUDGE_COUNT_KEY) || "0",
      );
      if (seenAsset || sessionCount >= 2) return;
      window.sessionStorage.setItem(assetNudgeKey, "1");
      window.sessionStorage.setItem(
        SESSION_NUDGE_COUNT_KEY,
        String(sessionCount + 1),
      );
    } catch {
      // Storage is best effort. The prompt still works in private browsing.
    }

    const showTimer = window.setTimeout(() => {
      setNudgeOpen(true);
      trackShareAnalyticsEvent("share_nudge_viewed", analyticsContext);
      nudgeTimerRef.current = window.setTimeout(
        () => dismissNudge("auto"),
        NUDGE_DURATION_MS,
      );
    }, 900);

    return () => window.clearTimeout(showTimer);
  }, [
    analyticsContext,
    assetNudgeKey,
    dismissNudge,
    downloadCompletedSignal,
  ]);

  useEffect(
    () => () => {
      if (nudgeTimerRef.current) clearTimeout(nudgeTimerRef.current);
    },
    [],
  );

  const ensureShareUrl = useCallback(async (requestedEntryPoint?: ShareEntryPoint) => {
    if (shareUrl) return shareUrl;
    if (sharePromiseRef.current) return sharePromiseRef.current;

    const payload: CreateMediaShareInput = {
      mediaType,
      mediaUrl,
      previewUrl,
      modelId,
      modelLabel,
      aspectRatio,
      source,
    };
    const startedAt = performance.now();
    setCreatingShare(true);

    const promise = fetch("/api/shares", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    })
      .then(async (response) => {
        const result = (await response.json().catch(() => null)) as {
          success?: boolean;
          data?: { shareUrl?: string };
          error?: string;
        } | null;
        if (!response.ok || !result?.success || !result.data?.shareUrl) {
          throw new Error(result?.error || "share_create_failed");
        }
        setShareUrl(result.data.shareUrl);
        trackShareAnalyticsEvent("share_link_created", {
          ...analyticsContext,
          entryPoint: requestedEntryPoint || entryPoint,
          latencyMs: Math.round(performance.now() - startedAt),
        });
        return result.data.shareUrl;
      })
      .catch((error) => {
        sharePromiseRef.current = null;
        trackShareAnalyticsEvent("share_link_create_failed", {
          ...analyticsContext,
          entryPoint: requestedEntryPoint || entryPoint,
          errorCode: error instanceof Error ? error.message : "unknown",
        });
        throw error;
      })
      .finally(() => setCreatingShare(false));

    sharePromiseRef.current = promise;
    return promise;
  }, [
    analyticsContext,
    aspectRatio,
    entryPoint,
    mediaType,
    mediaUrl,
    modelId,
    modelLabel,
    previewUrl,
    shareUrl,
    source,
  ]);

  const openDialog = (nextEntryPoint: ShareEntryPoint) => {
    setEntryPoint(nextEntryPoint);
    setDialogOpen(true);
    setCopyComplete(false);
    trackShareAnalyticsEvent("share_dialog_opened", {
      ...analyticsContext,
      entryPoint: nextEntryPoint,
    });
    void ensureShareUrl(nextEntryPoint).catch(() => {
      toast.error(<span>{t("prepare_failed")}</span>);
    });
  };

  const handleDialogChange = (open: boolean) => {
    setDialogOpen(open);
    if (!open) {
      trackShareAnalyticsEvent("share_dialog_closed", {
        ...analyticsContext,
        entryPoint,
        messageEdited,
      });
    }
  };

  const getChannelUrl = (channel: Exclude<ShareChannel, "copy_link" | "system">, url: string) => {
    const encodedUrl = encodeURIComponent(url);
    const encodedMessage = encodeURIComponent(message.trim() || defaultMessage);
    if (channel === "x") {
      return `https://twitter.com/intent/tweet?text=${encodedMessage}&url=${encodedUrl}`;
    }
    if (channel === "facebook") {
      return `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}&quote=${encodedMessage}`;
    }
    if (channel === "whatsapp") {
      return `https://wa.me/?text=${encodeURIComponent(`${message.trim() || defaultMessage} ${url}`)}`;
    }
    return `https://t.me/share/url?url=${encodedUrl}&text=${encodedMessage}`;
  };

  const handleChannel = async (channel: ShareChannel) => {
    trackShareAnalyticsEvent("share_channel_clicked", {
      ...analyticsContext,
      entryPoint,
      channel,
      messageEdited,
    });

    try {
      const url = await ensureShareUrl();
      if (channel === "copy_link") {
        await copyText(url);
        setCopyComplete(true);
        toast.success(<span>{t("share_link_copied")}</span>);
        trackShareAnalyticsEvent("share_link_copied", {
          ...analyticsContext,
          entryPoint,
          channel,
        });
        return;
      }

      if (channel === "system" && navigator.share) {
        try {
          await navigator.share({
            title: t("dialog_title"),
            text: message.trim() || defaultMessage,
            url,
          });
          trackShareAnalyticsEvent("share_native_sheet_completed", {
            ...analyticsContext,
            entryPoint,
            channel,
          });
        } catch (error) {
          trackShareAnalyticsEvent("share_native_sheet_cancelled", {
            ...analyticsContext,
            entryPoint,
            channel,
            reason:
              error instanceof DOMException && error.name === "AbortError"
                ? "cancelled"
                : "failed",
          });
        }
        return;
      }

      if (channel === "system") return;
      const targetUrl = getChannelUrl(channel, url);
      const opened = window.open(targetUrl, "_blank", "noopener,noreferrer");
      if (!opened) window.location.assign(targetUrl);
      trackShareAnalyticsEvent("share_channel_opened", {
        ...analyticsContext,
        entryPoint,
        channel,
        openMode: opened ? "new_tab" : "same_tab_fallback",
      });
    } catch {
      toast.error(<span>{t("sharing_unavailable")}</span>);
    }
  };

  const openRedditTask = () => {
    if (sessionStatus !== "authenticated") {
      setDialogOpen(false);
      setShowSignModal(true);
      toast.error(<span>{t("reddit.sign_in_required")}</span>);
      return;
    }

    setDialogOpen(false);
    setRedditDialogOpen(true);
    setRedditPostUrl("");
    setRedditSubmitted(false);
    setRedditError("");
    void ensureShareUrl().catch(() => {
      toast.error(<span>{t("prepare_failed")}</span>);
    });
  };

  const handleOpenReddit = () => {
    if (!shareUrl) return;
    const target = new URL("https://www.reddit.com/submit");
    target.searchParams.set("url", shareUrl);
    target.searchParams.set("title", t("reddit.post_title"));
    const opened = window.open(target.toString(), "_blank", "noopener,noreferrer");
    if (!opened) window.location.assign(target.toString());
  };

  const handleCopyRedditShareText = async () => {
    try {
      const url = await ensureShareUrl();
      await copyText(`${message.trim() || defaultMessage} ${url}`);
      toast.success(<span>{t("reddit.share_text_copied")}</span>);
    } catch {
      toast.error(<span>{t("prepare_failed")}</span>);
    }
  };

  const normalizedRedditUrl = normalizeRedditPostUrl(redditPostUrl);

  const handleRedditSubmit = async () => {
    if (redditSubmitLockRef.current) return;
    if (!normalizedRedditUrl) {
      setRedditError(t("reddit.url_invalid"));
      return;
    }

    redditSubmitLockRef.current = true;
    setRedditSubmitting(true);
    setRedditError("");
    try {
      const preparedShareUrl = await ensureShareUrl();
      const response = await fetch("/api/reddit-reward-review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          redditUrl: normalizedRedditUrl,
          shareUrl: preparedShareUrl,
          mediaType,
          modelLabel,
          source,
        }),
      });
      const result = (await response.json().catch(() => null)) as
        | { success?: boolean; error?: string }
        | null;

      if (!response.ok || !result?.success) {
        if (response.status === 401) {
          setRedditDialogOpen(false);
          setShowSignModal(true);
          toast.error(<span>{t("reddit.sign_in_required")}</span>);
          return;
        }
        if (response.status === 429) {
          throw new Error("rate_limited");
        }
        if (response.status === 503) {
          throw new Error("service_unavailable");
        }
        throw new Error(result?.error || "submission_failed");
      }

      setRedditSubmitted(true);
    } catch (error) {
      const message = error instanceof Error ? error.message : "submission_failed";
      setRedditError(
        message === "rate_limited"
          ? t("reddit.rate_limited")
          : message === "service_unavailable"
            ? t("reddit.service_unavailable")
            : t("reddit.submission_failed"),
      );
    } finally {
      redditSubmitLockRef.current = false;
      setRedditSubmitting(false);
    }
  };

  const channelButtonClass =
    "group flex min-h-16 min-w-0 flex-col items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/[0.035] px-2 py-3 text-[11px] font-bold text-white/65 transition hover:border-emerald-300/35 hover:bg-emerald-300/10 hover:text-emerald-100 disabled:cursor-wait disabled:opacity-45";

  const handleNudgeShare = () => {
    trackShareAnalyticsEvent("share_nudge_clicked", analyticsContext);
    dismissNudge("share");
    openDialog("post_download_nudge");
  };

  const desktopNudge = nudgeOpen && desktopNudgePosition ? (
    <div
      className="fixed z-[2147483647] hidden w-[360px] animate-in rounded-[20px] border border-emerald-200/20 bg-[#111915]/[0.98] p-4 text-left text-white shadow-[0_24px_72px_rgba(0,0,0,.62)] fade-in-0 slide-in-from-top-2 backdrop-blur-xl duration-200 md:block"
      style={desktopNudgePosition}
      role="status"
      aria-live="polite"
    >
      <span className="absolute -top-2 right-7 size-4 rotate-45 border-l border-t border-emerald-200/20 bg-[#111915]" aria-hidden="true" />
      <button
        type="button"
        onClick={() => dismissNudge("close")}
        className="absolute right-2.5 top-2.5 grid size-8 place-items-center rounded-full text-white/40 transition hover:bg-white/10 hover:text-white"
        aria-label={t("close_share_suggestion")}
      >
        <X className="size-4" />
      </button>
      <div className="flex items-center gap-2 text-xs font-bold text-white/48">
        <Check className="size-4" />
        <span>{t("download_complete")}</span>
      </div>
      <p className="mt-2 pr-7 text-base font-black leading-6 text-emerald-200">
        <span>{t("nudge_title")}</span>
      </p>
      <p className="mt-1 pr-7 text-xs leading-5 text-white/58">
        <span>{t("nudge_description")}</span>
      </p>
      <div className="mt-3 flex items-center gap-3">
        <button
          type="button"
          onClick={handleNudgeShare}
          className="min-h-10 rounded-xl bg-gradient-to-r from-lime-300 to-emerald-300 px-4 text-xs font-black text-emerald-950 shadow-[0_10px_28px_rgba(110,231,183,.15)] transition hover:brightness-105"
        >
          <Share2 className="mr-1.5 inline size-3.5" />
          <span>{t("nudge_primary")}</span>
        </button>
        <button
          type="button"
          onClick={() => dismissNudge("not_now")}
          className="min-h-10 px-1 text-xs font-bold text-white/45 transition hover:text-white"
        >
          <span>{t("not_now")}</span>
        </button>
      </div>
    </div>
  ) : null;

  const nudge = nudgeOpen ? (
    <div
      className="fixed inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-[2147483647] mx-auto flex max-w-[390px] items-center gap-3 rounded-[20px] border border-emerald-200/15 bg-[#111915]/95 p-3.5 text-white shadow-[0_22px_70px_rgba(0,0,0,.58)] backdrop-blur-xl md:hidden"
      role="status"
      aria-live="polite"
    >
      <div className="size-14 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-black/45">
        {mediaType === "image" ? (
          <img src={previewUrl || mediaUrl} alt="" className="size-full object-cover" />
        ) : (
          <video src={previewUrl || mediaUrl} muted playsInline preload="metadata" className="size-full object-cover" />
        )}
      </div>
      <div className="min-w-0 flex-1 pr-6">
        <p className="text-[11px] font-bold text-white/48">
          <span>{t("download_complete")}</span>
        </p>
        <p className="mt-0.5 text-sm font-black leading-5 text-emerald-200">
          <span>{t("nudge_mobile_title")}</span>
        </p>
        <p className="mt-0.5 text-xs leading-5 text-white/60">
          <span>{t("nudge_mobile_description")}</span>
        </p>
        <div className="mt-2 flex items-center gap-3">
          <button
            type="button"
            onClick={handleNudgeShare}
            className="min-h-9 rounded-xl bg-emerald-300 px-4 text-xs font-black text-emerald-950 transition hover:bg-emerald-200"
          >
            <span>{t("nudge_mobile_primary")}</span>
          </button>
          <button
            type="button"
            onClick={() => dismissNudge("not_now")}
            className="min-h-9 px-1 text-xs font-bold text-white/55 transition hover:text-white"
          >
            <span>{t("not_now")}</span>
          </button>
        </div>
      </div>
      <button
        type="button"
        onClick={() => dismissNudge("close")}
        className="absolute right-2.5 top-2.5 grid size-8 place-items-center rounded-full text-white/45 transition hover:bg-white/10 hover:text-white"
        aria-label={t("close_share_suggestion")}
      >
        <X className="size-4" />
      </button>
    </div>
  ) : null;

  return (
    <>
      <div className="relative inline-flex min-w-0">
        <button
          ref={shareButtonRef}
          type="button"
          onClick={() => openDialog("active_button")}
          className={cn(
            "inline-flex min-h-10 min-w-0 items-center justify-center gap-1.5 rounded-xl border border-emerald-300/25 bg-emerald-300/10 px-2.5 text-sm font-black text-emerald-100 transition hover:border-emerald-300/45 hover:bg-emerald-300/15 sm:px-4",
            nudgeOpen &&
              "border-emerald-200/70 bg-emerald-300/20 text-emerald-50 ring-2 ring-emerald-300/25 shadow-[0_0_0_5px_rgba(110,231,183,.06),0_12px_30px_rgba(16,185,129,.18)]",
            buttonClassName,
          )}
        >
          <Share2 className="size-4 shrink-0" />
          <span className="whitespace-nowrap">{buttonLabel || t("button_label")}</span>
          <span
            className="absolute right-1 top-1 z-10 inline-flex min-h-5 shrink-0 items-center gap-0.5 whitespace-nowrap rounded-full border border-lime-300/45 bg-emerald-950 px-1.5 py-0.5 text-[10px] font-black leading-none text-lime-200 shadow-[0_3px_10px_rgba(0,0,0,.38)] sm:static sm:min-h-7 sm:rounded-lg sm:px-2 sm:py-1 sm:text-xs"
            aria-label={t("reward_badge")}
            title={t("reward_badge")}
          >
            <Gift className="size-3 shrink-0" aria-hidden="true" />
            <span translate="no">+1</span>
          </span>
        </button>
      </div>

      <Dialog open={dialogOpen} onOpenChange={handleDialogChange}>
        <DialogContent
          className="!bottom-2 left-2 right-2 !top-auto !flex !max-h-[calc(100dvh-1rem)] w-auto translate-x-0 !translate-y-0 flex-col gap-0 overflow-hidden rounded-[24px] border-white/10 bg-[#101713] p-0 text-white shadow-[0_32px_110px_rgba(0,0,0,.72)] sm:!bottom-auto sm:left-1/2 sm:right-auto sm:!top-1/2 sm:!max-h-[calc(100dvh-2rem)] sm:w-[min(620px,calc(100vw-2rem))] sm:max-w-none sm:-translate-x-1/2 sm:!-translate-y-1/2 sm:rounded-[26px]"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (event.currentTarget as HTMLElement | null)?.focus({ preventScroll: true });
          }}
        >
          <div className="shrink-0 border-b border-white/8 px-5 py-4 pr-14 sm:px-7 sm:py-6 sm:pr-14">
            <DialogTitle className="text-xl font-black tracking-[-0.02em] sm:text-2xl">
              <span>{t("dialog_title")}</span>
            </DialogTitle>
            <DialogDescription className="mt-1.5 text-sm text-white/50">
              <span>{t("dialog_description")}</span>
            </DialogDescription>
          </div>

          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-4 sm:p-7">
            <div
              data-testid="share-reward-card"
              data-reward-tone="gold"
              className="relative overflow-hidden rounded-[20px] border border-amber-100/70 bg-[linear-gradient(115deg,#f8dc87_0%,#edbe58_58%,#dca03a_100%)] px-4 py-4 text-[#241a06] shadow-[0_14px_38px_rgba(218,158,52,.18),inset_0_1px_0_rgba(255,255,255,.5)] sm:px-5"
            >
              <span
                className="pointer-events-none absolute -right-8 -top-12 size-36 rounded-full bg-amber-50/25 blur-2xl"
                aria-hidden="true"
              />
              <div className="relative flex items-center gap-3.5 sm:gap-4">
                <span className="grid size-12 shrink-0 place-items-center rounded-full border border-[#5d420f]/20 bg-[#241a06]/90 text-amber-200 shadow-[0_8px_20px_rgba(80,52,5,.2)]">
                  <Gift className="size-6" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[10px] font-black uppercase tracking-[0.16em] text-[#5d420f]">
                    {t("reward_eyebrow")}
                  </span>
                  <span className="mt-0.5 block text-xl font-black leading-tight tracking-[-0.02em] text-[#241a06] sm:text-2xl">
                    {t("reward_title")}
                  </span>
                  <span className="mt-1 block text-xs font-semibold leading-5 text-[#5d420f]">
                    {t("reward_description")}
                  </span>
                </span>
                <span className="hidden shrink-0 rounded-full bg-[#241a06] px-3 py-2 text-xs font-black text-amber-200 shadow-[0_6px_18px_rgba(58,38,5,.16)] sm:inline-flex">
                  {t("reward_after_sharing")}
                </span>
              </div>
              <span className="relative ml-[3.875rem] mt-3 inline-flex rounded-full bg-[#241a06] px-3 py-1.5 text-[11px] font-black text-amber-200 shadow-[0_6px_18px_rgba(58,38,5,.16)] sm:hidden">
                {t("reward_after_sharing")}
              </span>
            </div>

            <div className="flex items-center gap-3 rounded-2xl border border-white/8 bg-black/25 p-3">
              <div className="size-16 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-black">
                {mediaType === "image" ? (
                  <img src={previewUrl || mediaUrl} alt={t("creation_preview")} className="size-full object-cover" />
                ) : (
                  <video src={previewUrl || mediaUrl} muted playsInline preload="metadata" className="size-full object-cover" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-sm font-black text-emerald-200">
                  {creatingShare ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
                  <span>{creatingShare ? t("preparing_link") : t("ready_to_share")}</span>
                </div>
                <div className="mt-1 flex flex-wrap gap-2 text-xs text-white/45">
                  <span>{t(mediaType === "image" ? "media_image" : "media_video")}</span>
                  {modelLabel ? <span translate="no">· {modelLabel}</span> : null}
                  {aspectRatio ? <span translate="no">· {aspectRatio}</span> : null}
                </div>
              </div>
            </div>

            <label className="block">
              <span className="text-xs font-black uppercase tracking-[0.13em] text-white/45">{t("message_label")}</span>
              <textarea
                value={message}
                onChange={(event) => {
                  setMessage(event.target.value.slice(0, 240));
                  if (!messageEdited) {
                    setMessageEdited(true);
                    trackShareAnalyticsEvent("share_message_edited", {
                      ...analyticsContext,
                      entryPoint,
                    });
                  }
                }}
                rows={3}
                className="mt-2 min-h-24 w-full resize-none rounded-2xl border border-white/10 bg-black/30 px-4 py-3 text-sm leading-6 text-white outline-none transition placeholder:text-white/25 focus:border-emerald-300/50 focus:ring-2 focus:ring-emerald-300/10"
                aria-label={t("message_aria")}
              />
            </label>

            <div>
              <p className="text-xs font-black uppercase tracking-[0.13em] text-white/45"><span>{t("share_via")}</span></p>
              <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
                <button disabled={creatingShare} type="button" onClick={() => void handleChannel("x")} className={channelButtonClass} aria-label={t("share_on_x")}>
                  <FaXTwitter className="size-5" /><span translate="no">X</span>
                </button>
                <button disabled={creatingShare} type="button" onClick={() => void handleChannel("facebook")} className={channelButtonClass} aria-label={t("share_on_facebook")}>
                  <FaFacebookF className="size-5 text-[#73a9ff]" /><span translate="no">Facebook</span>
                </button>
                <button disabled={creatingShare} type="button" onClick={() => void handleChannel("whatsapp")} className={channelButtonClass} aria-label={t("share_on_whatsapp")}>
                  <FaWhatsapp className="size-5 text-[#5ee68b]" /><span translate="no">WhatsApp</span>
                </button>
                <button disabled={creatingShare} type="button" onClick={() => void handleChannel("telegram")} className={channelButtonClass} aria-label={t("share_on_telegram")}>
                  <FaTelegramPlane className="size-5 text-[#55b8ea]" /><span translate="no">Telegram</span>
                </button>
                <button disabled={creatingShare} type="button" onClick={() => void handleChannel("copy_link")} className={channelButtonClass} aria-label={t("copy_share_link")}>
                  {copyComplete ? <Check className="size-5 text-emerald-300" /> : <Copy className="size-5" />}
                  <span>{copyComplete ? t("copied") : t("copy_link")}</span>
                </button>
              </div>
            </div>

            {mounted && typeof navigator !== "undefined" && "share" in navigator ? (
              <button
                type="button"
                disabled={creatingShare}
                onClick={() => void handleChannel("system")}
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-lime-300 to-emerald-300 px-4 text-sm font-black text-emerald-950 shadow-[0_12px_34px_rgba(110,231,183,.13)] transition hover:brightness-105 disabled:opacity-50 sm:hidden"
              >
                <Share2 className="size-4" />
                <span>{t("more_sharing_options")}</span>
              </button>
            ) : null}
          </div>

          <div
            data-testid="reddit-reward-sticky-footer"
            className="z-10 shrink-0 border-t border-white/8 bg-[#101713] px-3 pb-[max(.75rem,env(safe-area-inset-bottom))] pt-2.5 shadow-[0_-18px_34px_rgba(5,10,7,.72)] sm:px-7 sm:pb-5 sm:pt-3"
          >
            <button
              type="button"
              data-testid="reddit-reward-entry"
              disabled={creatingShare || sessionStatus === "loading"}
              onClick={openRedditTask}
              className="group flex min-h-[76px] w-full items-center gap-3 overflow-hidden rounded-[18px] border border-[#ff6838]/45 bg-[linear-gradient(112deg,rgba(255,91,40,.19),rgba(255,91,40,.07))] px-3 py-3 text-left shadow-[0_12px_28px_rgba(255,91,40,.08)] transition hover:border-[#ff7b50]/70 hover:bg-[linear-gradient(112deg,rgba(255,91,40,.24),rgba(255,91,40,.09))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff8b65]/70 disabled:cursor-wait disabled:opacity-55 sm:px-4"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#fff7f2] text-[#ff5b28] shadow-[0_8px_20px_rgba(255,91,40,.18)]">
                <FaRedditAlien className="size-5" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[9px] font-black uppercase tracking-[0.15em] text-[#ff9d7c]">
                  {t("reddit.featured_reward")}
                </span>
                <span className="mt-0.5 block text-sm font-black leading-5 text-white sm:text-base">
                  {t("reddit.card_title", { credits: REDDIT_REWARD_CREDITS })}
                </span>
                <span className="mt-0.5 hidden text-[11px] leading-4 text-white/48 min-[360px]:block">
                  {t("reddit.card_description")}
                </span>
              </span>
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#ff5b28] text-[#271008] transition group-hover:translate-x-0.5 sm:hidden">
                <ArrowLeft className="size-4 rotate-180" aria-hidden="true" />
              </span>
              <span className="hidden min-h-10 shrink-0 items-center gap-1 rounded-xl bg-[#ff5b28] px-3 text-xs font-black text-[#271008] sm:inline-flex">
                {t("reddit.start_task")}
                <ArrowLeft className="size-3.5 rotate-180" aria-hidden="true" />
              </span>
            </button>
            <div className="mt-2 flex items-center justify-center gap-2 text-[11px] text-white/35">
              <LockKeyhole className="size-3.5" aria-hidden="true" />
              <span>{t("prompt_hidden")}</span>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={redditDialogOpen} onOpenChange={setRedditDialogOpen}>
        <DialogContent
          data-testid="reddit-reward-dialog"
          className="!bottom-2 left-2 right-2 !top-auto !flex !max-h-[calc(100dvh-1rem)] w-auto translate-x-0 !translate-y-0 flex-col gap-0 overflow-hidden rounded-[24px] border-white/10 bg-[#101713] p-0 text-white shadow-[0_32px_110px_rgba(0,0,0,.75)] sm:!bottom-auto sm:left-1/2 sm:right-auto sm:!top-1/2 sm:!max-h-[calc(100dvh-2rem)] sm:w-[min(560px,calc(100vw-2rem))] sm:max-w-none sm:-translate-x-1/2 sm:!-translate-y-1/2 sm:rounded-[26px]"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (event.currentTarget as HTMLElement | null)?.focus({ preventScroll: true });
          }}
        >
          <div className="flex shrink-0 items-center gap-3 border-b border-white/8 px-4 py-3.5 pr-12 sm:px-6 sm:py-5 sm:pr-14">
            {!redditSubmitted ? (
              <button
                type="button"
                onClick={() => {
                  setRedditDialogOpen(false);
                  setDialogOpen(true);
                }}
                className="grid size-10 shrink-0 place-items-center rounded-full bg-white/[0.06] text-white/65 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                aria-label={t("reddit.back_to_share")}
              >
                <ArrowLeft className="size-4" aria-hidden="true" />
              </button>
            ) : null}
            <div className="min-w-0 flex-1">
              <DialogTitle className="text-lg font-black tracking-[-0.025em] sm:text-xl">
                <span>
                  {redditSubmitted
                    ? t("reddit.success_title")
                    : t("reddit.dialog_title", { credits: REDDIT_REWARD_CREDITS })}
                </span>
              </DialogTitle>
              <DialogDescription className="mt-1 text-xs text-white/45 sm:text-sm">
                <span>{t("reddit.dialog_description")}</span>
              </DialogDescription>
            </div>
            {!redditSubmitted ? (
              <span className="hidden shrink-0 rounded-full border border-[#ff6b3c]/30 bg-[#ff5b28]/15 px-3 py-2 text-xs font-black text-[#ffac91] min-[380px]:inline-flex">
                {t("reddit.credit_badge", { credits: REDDIT_REWARD_CREDITS })}
              </span>
            ) : null}
          </div>

          {redditSubmitted ? (
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-7 text-center sm:px-8 sm:py-9">
              <span className="mx-auto grid size-16 place-items-center rounded-full border border-emerald-300/30 bg-emerald-300/10 text-emerald-200 shadow-[0_0_0_9px_rgba(110,231,183,.04)]">
                <CircleCheckBig className="size-8" aria-hidden="true" />
              </span>
              <h3 className="mt-5 text-xl font-black tracking-[-0.025em] sm:text-2xl">
                <span>{t("reddit.success_title")}</span>
              </h3>
              <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-white/52">
                <span>{t("reddit.success_description", { credits: REDDIT_REWARD_CREDITS })}</span>
              </p>
              <div className="mx-auto mt-6 max-w-sm rounded-2xl border border-white/8 bg-black/25 p-4 text-left text-xs">
                <div className="flex items-center justify-between gap-4 text-white/42">
                  <span>{t("reddit.status")}</span>
                  <strong className="text-[#ffad92]">{t("reddit.pending_review")}</strong>
                </div>
                <div className="mt-3 flex items-center justify-between gap-4 text-white/42">
                  <span>{t("reddit.reward")}</span>
                  <strong className="text-white/80">{t("reddit.credit_badge", { credits: REDDIT_REWARD_CREDITS }).replace("+", "")}</strong>
                </div>
                <div className="mt-3 flex items-center justify-between gap-4 text-white/42">
                  <span>{t("reddit.reddit_post")}</span>
                  <a className="max-w-[60%] truncate font-bold text-white/75 underline decoration-white/20 underline-offset-2" href={normalizedRedditUrl || undefined} target="_blank" rel="noopener noreferrer">
                    <span translate="no">reddit.com/…</span>
                  </a>
                </div>
                <div className="mt-3 flex items-center justify-between gap-4 text-white/42">
                  <span>{t("reddit.review_time")}</span>
                  <strong className="text-right text-white/80">{t("reddit.review_timing")}</strong>
                </div>
              </div>
              <p className="mt-4 text-xs leading-5 text-white/35">
                <span>{t("reddit.keep_public")}</span>
              </p>
            </div>
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6 sm:py-5">
              <div className="flex items-center gap-3 rounded-2xl border border-[#ff6838]/40 bg-[#ff5b28]/[0.10] p-3.5 sm:p-4">
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[#fff7f2] text-[#ff5b28]">
                  <FaRedditAlien className="size-6" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-black text-white sm:text-base">{t("reddit.hero_title")}</span>
                  <span className="mt-1 block text-xs leading-5 text-white/48">{t("reddit.hero_description")}</span>
                </span>
              </div>

              <div className="mt-5 grid grid-cols-[28px_minmax(0,1fr)] gap-3">
                <span className="grid size-7 place-items-center rounded-lg border border-[#ff6838]/30 bg-[#ff5b28]/10 text-xs font-black text-[#ffad92]">1</span>
                <div className="min-w-0">
                  <h3 className="text-sm font-black"><span>{t("reddit.step_post_title")}</span></h3>
                  <p className="mt-1 text-xs leading-5 text-white/42"><span>{t("reddit.step_post_description")}</span></p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={!shareUrl || creatingShare}
                      onClick={handleOpenReddit}
                      className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#ff6838]/45 bg-[#ff5b28]/10 px-3 text-xs font-black text-[#ffb198] transition hover:bg-[#ff5b28]/15 disabled:cursor-wait disabled:opacity-45"
                    >
                      {creatingShare ? <Loader2 className="size-4 animate-spin" /> : <ExternalLink className="size-4" />}
                      <span>{t("reddit.open_reddit")}</span>
                    </button>
                    <button
                      type="button"
                      disabled={creatingShare}
                      onClick={() => void handleCopyRedditShareText()}
                      className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.035] px-3 text-xs font-bold text-white/60 transition hover:bg-white/[0.07] hover:text-white disabled:cursor-wait disabled:opacity-45"
                    >
                      <Copy className="size-4" />
                      <span>{t("reddit.copy_share_text")}</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="mt-5 grid grid-cols-[28px_minmax(0,1fr)] gap-3">
                <span className="grid size-7 place-items-center rounded-lg border border-[#ff6838]/30 bg-[#ff5b28]/10 text-xs font-black text-[#ffad92]">2</span>
                <label className="min-w-0">
                  <span className="block text-sm font-black">{t("reddit.step_paste_title")}</span>
                  <span className="mt-1 block text-xs leading-5 text-white/42">{t("reddit.step_paste_description")}</span>
                  <input
                    data-testid="reddit-post-url-input"
                    type="url"
                    inputMode="url"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={redditPostUrl}
                    onChange={(event) => {
                      setRedditPostUrl(event.target.value.slice(0, 2_048));
                      setRedditError("");
                    }}
                    onBlur={() => {
                      if (redditPostUrl && !normalizeRedditPostUrl(redditPostUrl)) {
                        setRedditError(t("reddit.url_invalid"));
                      }
                    }}
                    placeholder={t("reddit.url_placeholder")}
                    className={cn(
                      "mt-3 h-12 w-full rounded-xl border bg-black/30 px-3 text-sm text-white outline-none transition placeholder:text-white/22 focus:ring-2",
                      redditError
                        ? "border-red-400/55 focus:border-red-400/70 focus:ring-red-400/10"
                        : normalizedRedditUrl
                          ? "border-emerald-300/45 focus:border-emerald-300/60 focus:ring-emerald-300/10"
                          : "border-white/10 focus:border-[#ff7b50]/55 focus:ring-[#ff5b28]/10",
                    )}
                    aria-invalid={Boolean(redditError)}
                  />
                  {normalizedRedditUrl && !redditError ? (
                    <span className="mt-2 flex items-center gap-1.5 text-xs font-bold text-emerald-300">
                      <Check className="size-3.5" aria-hidden="true" />
                      <span>{t("reddit.url_valid")}</span>
                    </span>
                  ) : null}
                  {redditError ? (
                    <span role="alert" className="mt-2 block text-xs font-semibold leading-5 text-red-300">
                      {redditError}
                    </span>
                  ) : null}
                </label>
              </div>
            </div>
          )}

          <div
            data-testid="reddit-submit-sticky-footer"
            className="z-10 shrink-0 border-t border-white/8 bg-[#101713] px-4 pb-[max(.75rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-18px_34px_rgba(5,10,7,.72)] sm:px-6 sm:pb-5"
          >
            {redditSubmitted ? (
              <button
                type="button"
                onClick={() => setRedditDialogOpen(false)}
                className="min-h-12 w-full rounded-xl bg-gradient-to-r from-lime-300 to-emerald-300 px-4 text-sm font-black text-emerald-950 transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-200/70"
              >
                <span>{t("reddit.done")}</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  data-testid="reddit-submit-button"
                  disabled={redditSubmitting || creatingShare}
                  onClick={() => void handleRedditSubmit()}
                  className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#ff5b28] px-4 text-sm font-black text-[#271008] shadow-[0_12px_30px_rgba(255,91,40,.20)] transition hover:bg-[#ff7042] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffad92] disabled:cursor-wait disabled:opacity-55"
                >
                  {redditSubmitting ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
                  <span>{redditSubmitting ? t("reddit.submitting") : t("reddit.submit")}</span>
                  {!redditSubmitting ? <ArrowLeft className="size-4 rotate-180" aria-hidden="true" /> : null}
                </button>
                <p className="mt-2 text-center text-[10px] leading-4 text-white/30 sm:text-[11px]">
                  <span>{t("reddit.terms")}</span>
                </p>
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {mounted && desktopNudge
        ? createPortal(desktopNudge, document.body)
        : null}
      {mounted && nudge ? createPortal(nudge, document.body) : null}
    </>
  );
}
