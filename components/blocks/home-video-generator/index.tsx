"use client";

import UploadSectionVideo from "@/components/blocks/upload-section-video";
import { SEED_FAST_VIDEO_MODEL_ID } from "@/lib/video-model-config";

export default function HomeVideoGenerator({
  mode = "text_to_video",
  initialModelId = SEED_FAST_VIDEO_MODEL_ID,
  initialReferenceUrl,
  initialPrompt = "",
  initialAspectRatio = "16:9",
  honorRouteParams = true,
  appliedPrompt,
  onSwitchToTextToImage,
  redirectToCreateOnStart = true,
  onGenerationStarted,
  errorMessages,
  creditsLabel,
}: {
  mode?: "text_to_video" | "image_to_video";
  initialModelId?: string;
  initialReferenceUrl?: string;
  initialPrompt?: string;
  initialAspectRatio?: string;
  honorRouteParams?: boolean;
  appliedPrompt?: {
    prompt: string;
    requestId: number;
  } | null;
  onSwitchToTextToImage?: () => void;
  redirectToCreateOnStart?: boolean;
  onGenerationStarted?: () => void;
  errorMessages?: Record<string, string>;
  creditsLabel?: string;
}) {
  return (
    <div className="home-seedream-video-generator" data-generation-workspace>
      <UploadSectionVideo
        initialModelId={initialModelId}
        initialMode={mode}
        initialReferenceUrl={initialReferenceUrl}
        initialPrompt={initialPrompt}
        initialAspectRatio={initialAspectRatio}
        honorRouteParams={honorRouteParams}
        appliedPrompt={appliedPrompt}
        onSwitchToTextToImage={onSwitchToTextToImage}
        compactSettings
        redirectToCreateOnStart={redirectToCreateOnStart}
        onGenerationStarted={onGenerationStarted}
        errorMessages={errorMessages}
        creditsLabel={creditsLabel}
      />
    </div>
  );
}
