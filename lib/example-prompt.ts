export const APPLY_EXAMPLE_PROMPT_EVENT =
  "affinitystudio:apply-example-prompt";

export type ExamplePromptMedia = "image" | "video";

export type ExamplePromptDetail = {
  media: ExamplePromptMedia;
  prompt: string;
};

type ExamplePromptWindow = Window & {
  __affinityStudioPendingExamplePrompt?: ExamplePromptDetail;
};

function normalizeExamplePromptDetail(
  detail: Partial<ExamplePromptDetail> | undefined,
): ExamplePromptDetail | null {
  if (
    (detail?.media !== "image" && detail?.media !== "video") ||
    typeof detail.prompt !== "string" ||
    detail.prompt.trim().length === 0
  ) {
    return null;
  }

  return {
    media: detail.media,
    prompt: detail.prompt.trim(),
  };
}

export function readExamplePromptDetail(
  event: Event,
): ExamplePromptDetail | null {
  return normalizeExamplePromptDetail(
    (event as CustomEvent<Partial<ExamplePromptDetail>>).detail,
  );
}

export function consumePendingExamplePrompt(): ExamplePromptDetail | null {
  const promptWindow = window as ExamplePromptWindow;
  const detail = normalizeExamplePromptDetail(
    promptWindow.__affinityStudioPendingExamplePrompt,
  );
  delete promptWindow.__affinityStudioPendingExamplePrompt;
  return detail;
}

export function applyExamplePrompt(detail: ExamplePromptDetail) {
  (window as ExamplePromptWindow).__affinityStudioPendingExamplePrompt = detail;
  window.dispatchEvent(
    new CustomEvent<ExamplePromptDetail>(APPLY_EXAMPLE_PROMPT_EVENT, {
      detail,
    }),
  );

  const workspace = document.querySelector<HTMLElement>(
    "[data-model-generation-workspace]",
  );
  workspace?.scrollIntoView({ behavior: "smooth", block: "center" });

  window.setTimeout(() => {
    workspace?.querySelector<HTMLTextAreaElement>("textarea")?.focus();
  }, 550);
}
