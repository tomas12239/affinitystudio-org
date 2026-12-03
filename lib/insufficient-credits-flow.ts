export const INSUFFICIENT_CREDITS_FAKE_LOADING_MS = 60_000;

type FakeLoadingOptions = {
  setGenerationProgress: (value: string) => void;
  setProgressPercent?: (value: number) => void;
  onComplete: () => void;
  durationMs?: number;
};

const MESSAGES = [
  "Preparing your request…",
  "Initializing generation…",
  "Checking generation capacity…",
  "Preparing upgrade options…",
];

export function runInsufficientCreditsFakeLoading({
  setGenerationProgress,
  setProgressPercent,
  onComplete,
  durationMs = INSUFFICIENT_CREDITS_FAKE_LOADING_MS,
}: FakeLoadingOptions) {
  if (durationMs <= 0) {
    setGenerationProgress("");
    setProgressPercent?.(0);
    onComplete();
    return () => undefined;
  }
  const startedAt = Date.now();
  let messageIndex = 0;
  setGenerationProgress(MESSAGES[0]);
  setProgressPercent?.(8);
  const timer = window.setInterval(() => {
    const ratio = Math.min((Date.now() - startedAt) / durationMs, 1);
    setProgressPercent?.(Math.min(95, 8 + Math.round(ratio * 87)));
    const nextIndex = Math.min(MESSAGES.length - 1, Math.floor(ratio * MESSAGES.length));
    if (nextIndex !== messageIndex) {
      messageIndex = nextIndex;
      setGenerationProgress(MESSAGES[messageIndex]);
    }
    if (ratio >= 1) {
      window.clearInterval(timer);
      setGenerationProgress("");
      setProgressPercent?.(0);
      onComplete();
    }
  }, 1000);
  return () => window.clearInterval(timer);
}
