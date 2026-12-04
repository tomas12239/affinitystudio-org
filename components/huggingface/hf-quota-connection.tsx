"use client";

import { Loader2, LogOut } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { trackAnalyticsEvent } from "@/lib/analytics";

export type HuggingFaceAnalyticsSurface =
  | "free_video"
  | "free_image"
  | "free_music";

interface HuggingFaceConnectionStatus {
  connected: boolean;
  configured: boolean;
  username?: string;
  avatarUrl?: string;
  expiresAt?: number;
}

export default function HuggingFaceQuotaConnection({
  id,
  onConnectionChange,
  analyticsSurface,
}: {
  id?: string;
  onConnectionChange?: (connected: boolean) => void;
  analyticsSurface: HuggingFaceAnalyticsSurface;
}) {
  const t = useTranslations("generator");
  const [status, setStatus] = useState<HuggingFaceConnectionStatus>({
    connected: false,
    configured: true,
  });
  const [isStatusLoading, setIsStatusLoading] = useState(true);
  const [isConnecting, setIsConnecting] = useState(false);
  const popupRef = useRef<Window | null>(null);
  const popupWatcherRef = useRef<number | null>(null);
  const availableTrackedRef = useRef(false);

  const stopPopupWatcher = useCallback(() => {
    if (popupWatcherRef.current !== null) {
      window.clearInterval(popupWatcherRef.current);
      popupWatcherRef.current = null;
    }
  }, []);

  const refreshStatus = useCallback(async () => {
    try {
      const response = await fetch("/api/huggingface/oauth/status", {
        credentials: "same-origin",
        cache: "no-store",
      });
      const result = (await response.json()) as HuggingFaceConnectionStatus;
      setStatus(result);
      onConnectionChange?.(result.connected);
      if (result.connected && !availableTrackedRef.current) {
        availableTrackedRef.current = true;
        trackAnalyticsEvent("hf_connection_available", {
          surface: analyticsSurface,
          configured: result.configured,
        });
      }
    } catch {
      setStatus({ connected: false, configured: false });
      onConnectionChange?.(false);
      trackAnalyticsEvent("hf_connection_failed", {
        surface: analyticsSurface,
        stage: "status_check",
        errorCode: "status_unavailable",
      });
    } finally {
      setIsStatusLoading(false);
    }
  }, [analyticsSurface, onConnectionChange]);

  useEffect(() => {
    void refreshStatus();

    const handleExpiredSession = () => {
      setStatus({ connected: false, configured: true });
      onConnectionChange?.(false);
      availableTrackedRef.current = false;
      trackAnalyticsEvent("hf_connection_expired", {
        surface: analyticsSurface,
      });
      void fetch("/api/huggingface/oauth/disconnect", {
        method: "POST",
        credentials: "same-origin",
      });
    };

    const handleOAuthMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type !== "affinitystudio:hf-oauth") return;

      stopPopupWatcher();
      popupRef.current = null;
      setIsConnecting(false);
      if (event.data.status === "connected") {
        trackAnalyticsEvent("hf_connection_succeeded", {
          surface: analyticsSurface,
          method: "oauth_popup",
        });
        void refreshStatus();
        toast.success(<span>{t("hf.connected_success")}</span>);
      } else if (event.data.status === "error") {
        trackAnalyticsEvent("hf_connection_failed", {
          surface: analyticsSurface,
          stage: "oauth_callback",
          errorCode: "oauth_error",
        });
        toast.error(<span>{t("hf.connection_failed")}</span>);
      } else if (event.data.status === "cancelled") {
        trackAnalyticsEvent("hf_connection_failed", {
          surface: analyticsSurface,
          stage: "oauth_callback",
          errorCode: "user_cancelled",
        });
      }
    };

    window.addEventListener("message", handleOAuthMessage);
    window.addEventListener("affinitystudio:hf-session-expired", handleExpiredSession);
    return () => {
      window.removeEventListener("message", handleOAuthMessage);
      window.removeEventListener(
        "affinitystudio:hf-session-expired",
        handleExpiredSession,
      );
      stopPopupWatcher();
    };
  }, [analyticsSurface, onConnectionChange, refreshStatus, stopPopupWatcher, t]);

  function handleConnect() {
    if (isConnecting || isStatusLoading) return;
    if (!status.configured) {
      trackAnalyticsEvent("hf_connection_failed", {
        surface: analyticsSurface,
        stage: "connect_start",
        errorCode: "not_configured",
      });
      toast.error(<span>{t("hf.not_configured")}</span>);
      return;
    }

    const popup = window.open(
      "/api/huggingface/oauth/connect",
      "affinitystudio-hf-oauth",
      "popup=yes,width=560,height=720,resizable=yes,scrollbars=yes",
    );
    if (!popup) {
      trackAnalyticsEvent("hf_connection_failed", {
        surface: analyticsSurface,
        stage: "connect_start",
        errorCode: "popup_blocked",
      });
      toast.error(<span>{t("hf.popup_blocked")}</span>);
      return;
    }

    trackAnalyticsEvent("hf_connection_started", {
      surface: analyticsSurface,
      method: "oauth_popup",
    });
    popupRef.current = popup;
    setIsConnecting(true);
    stopPopupWatcher();
    popupWatcherRef.current = window.setInterval(() => {
      if (!popupRef.current || popupRef.current.closed) {
        stopPopupWatcher();
        popupRef.current = null;
        setIsConnecting(false);
        void refreshStatus();
      }
    }, 500);
  }

  async function handleDisconnect() {
    try {
      const response = await fetch("/api/huggingface/oauth/disconnect", {
        method: "POST",
        credentials: "same-origin",
      });
      if (!response.ok) throw new Error("hf_disconnect_failed");
      setStatus({ connected: false, configured: true });
      onConnectionChange?.(false);
      availableTrackedRef.current = false;
      trackAnalyticsEvent("hf_connection_disconnected", {
        surface: analyticsSurface,
      });
      toast.success(<span>{t("hf.disconnected_success")}</span>);
    } catch {
      trackAnalyticsEvent("hf_connection_failed", {
        surface: analyticsSurface,
        stage: "disconnect",
        errorCode: "disconnect_failed",
      });
      toast.error(<span>{t("hf.connection_failed")}</span>);
    }
  }

  return (
    <div
      id={id}
      data-hf-connection-root
      className="flex flex-col gap-3 rounded-xl border border-emerald-300/15 bg-emerald-300/[0.04] px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <span
          aria-hidden="true"
          className={`size-2 shrink-0 rounded-full ${
            status.connected
              ? "bg-amber-300 shadow-[0_0_14px_rgba(252,211,77,0.7)]"
              : "bg-emerald-400 shadow-[0_0_14px_rgba(52,211,153,0.55)]"
          }`}
        />
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-white">
            <span>
              {status.connected
                ? t("hf.connected_as", {
                    username: status.username || "HF user",
                  })
                : t("hf.guest_status")}
            </span>
          </p>
          <p className="text-xs leading-relaxed text-slate-400">
            <span>
              {status.connected
                ? t("hf.connected_summary")
                : t("hf.guest_summary")}
            </span>
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 self-start sm:self-auto">
        {status.connected ? (
          <>
            <div className="inline-flex h-9 items-center gap-2 rounded-lg border border-amber-300/30 bg-amber-300/10 px-3 text-xs font-black text-amber-200">
              <span aria-hidden="true">🤗</span>
              <span>{t("hf.connected_button")}</span>
            </div>
            <button
              type="button"
              onClick={handleDisconnect}
              className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs font-bold text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-white"
            >
              <LogOut className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{t("hf.disconnect")}</span>
            </button>
          </>
        ) : (
          <button
            type="button"
            data-hf-connect-button
            onClick={handleConnect}
            disabled={isConnecting || isStatusLoading}
            className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-amber-300/35 bg-amber-300/[0.08] px-3 text-xs font-black text-amber-200 transition-colors hover:border-amber-300/60 hover:bg-amber-300/[0.14] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isConnecting || isStatusLoading ? (
              <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden="true" />
            ) : (
              <span aria-hidden="true">🤗</span>
            )}
            <span>
              {isConnecting ? t("hf.connecting") : t("hf.connect_button")}
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
