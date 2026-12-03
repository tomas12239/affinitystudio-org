"use client";

import { useState } from "react";
import { Check, Link2 } from "lucide-react";
import { toast } from "sonner";

import { trackShareAnalyticsEvent } from "@/lib/analytics";
import { copyText } from "@/lib/copy-text";
import type { SharedMediaType } from "@/types/media-share";

export default function SharedPageCopyLink({
  mediaType,
  source,
}: {
  mediaType: SharedMediaType;
  source: string;
}) {
  const [copied, setCopied] = useState(false);

  const copyLink = async () => {
    trackShareAnalyticsEvent("share_channel_clicked", {
      mediaType,
      source,
      entryPoint: "shared_page",
      channel: "copy_link",
    });
    try {
      await copyText(window.location.href);
      setCopied(true);
      toast.success(<span>Share link copied.</span>);
      trackShareAnalyticsEvent("share_link_copied", {
        mediaType,
        source,
        entryPoint: "shared_page",
        channel: "copy_link",
      });
      window.setTimeout(() => setCopied(false), 2_000);
    } catch {
      toast.error(<span>Could not copy the link.</span>);
    }
  };

  return (
    <button
      type="button"
      onClick={() => void copyLink()}
      className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.035] px-3.5 text-xs font-bold text-white/58 transition hover:border-white/20 hover:text-white"
    >
      {copied ? <Check className="size-3.5 text-emerald-300" /> : <Link2 className="size-3.5" />}
      <span>{copied ? "Copied" : "Copy link"}</span>
    </button>
  );
}
