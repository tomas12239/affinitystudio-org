"use client";

import { useEffect, useRef } from "react";
import { ArrowRight, Sparkles } from "lucide-react";
import { useSession } from "next-auth/react";

import { useAppContext } from "@/contexts/app";
import { trackShareAnalyticsEvent } from "@/lib/analytics";
import type { SharedMediaType } from "@/types/media-share";

type ShareLandingActionsProps = {
  mediaType: SharedMediaType;
  source: string;
  modelId?: string | null;
  aspectRatio?: string | null;
  createUrl: string;
  startUrl: string;
};

function getLandingUserType(
  user: ReturnType<typeof useAppContext>["user"],
  sessionStatus: "loading" | "authenticated" | "unauthenticated",
) {
  if (sessionStatus === "loading") return "unknown";
  if (!user) return sessionStatus === "authenticated" ? "signed_in" : "anonymous";
  if (user.credits?.is_recharged || user.credits?.is_pro) return "paid";
  return "free";
}

export default function ShareLandingActions({
  mediaType,
  source,
  modelId,
  aspectRatio,
  createUrl,
  startUrl,
}: ShareLandingActionsProps) {
  const { user } = useAppContext();
  const { status: sessionStatus } = useSession();
  const viewed = useRef(false);
  const userType = getLandingUserType(user, sessionStatus);
  const context = {
    mediaType,
    source,
    modelId,
    aspectRatio,
    userType,
    accountCountry: user?.country_code,
  };

  useEffect(() => {
    if (viewed.current || userType === "unknown") return;
    viewed.current = true;
    trackShareAnalyticsEvent("shared_page_viewed", context);
  }, [context]);

  return (
    <div className="space-y-3">
      <a
        href={createUrl}
        onClick={() =>
          trackShareAnalyticsEvent("create_your_version_clicked", context)
        }
        className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-lime-300 via-emerald-300 to-teal-300 px-5 text-sm font-black text-emerald-950 shadow-[0_18px_48px_rgba(110,231,183,.17)] transition hover:-translate-y-0.5 hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lime-200 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0c120f]"
      >
        <Sparkles className="size-4" />
        <span>Create your version</span>
        <ArrowRight className="size-4" />
      </a>
      <a
        href={startUrl}
        onClick={() =>
          trackShareAnalyticsEvent(
            "share_start_from_scratch_clicked",
            context,
          )
        }
        className="flex min-h-13 w-full items-center justify-center rounded-2xl border border-white/12 bg-white/[0.035] px-5 text-sm font-black text-white/82 transition hover:border-emerald-200/30 hover:bg-emerald-200/8 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-200"
      >
        <span>Start from scratch</span>
      </a>
    </div>
  );
}
