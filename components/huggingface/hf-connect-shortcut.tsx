"use client";

import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

interface HuggingFaceConnectShortcutProps {
  connected: boolean;
  connectionId: string;
  connectLabel: string;
  connectedLabel: string;
  testId?: string;
  className?: string;
}

export default function HuggingFaceConnectShortcut({
  connected,
  connectionId,
  connectLabel,
  connectedLabel,
  testId,
  className,
}: HuggingFaceConnectShortcutProps) {
  const handleClick = () => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }

    const root = document.getElementById(connectionId);
    const connectButton = root?.querySelector<HTMLButtonElement>(
      "[data-hf-connect-button]",
    );

    if (connectButton && !connectButton.disabled) {
      connectButton.click();
      return;
    }

    root?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  if (connected) {
    return (
      <div
        data-testid={testId}
        className={cn(
          "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-emerald-300/25 bg-emerald-300/10 px-4 text-sm font-black text-emerald-200",
          className,
        )}
      >
        <Check className="size-4 shrink-0" aria-hidden="true" />
        <span>{connectedLabel}</span>
      </div>
    );
  }

  return (
    <button
      type="button"
      data-testid={testId}
      onClick={handleClick}
      className={cn(
        "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-amber-300/40 bg-amber-300/[0.09] px-4 text-sm font-black text-amber-200 transition-colors hover:border-amber-300/70 hover:bg-amber-300/[0.16]",
        className,
      )}
    >
      <span aria-hidden="true">🤗</span>
      <span>{connectLabel}</span>
    </button>
  );
}
