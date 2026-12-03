export const VIDEO_PROMPT_OPTIMIZER_MIN_CREDITS = 20;

export function hasVideoPromptOptimizerAccess(
  leftCredits: number | null | undefined,
) {
  return (
    Number.isFinite(leftCredits) &&
    Number(leftCredits) >= VIDEO_PROMPT_OPTIMIZER_MIN_CREDITS
  );
}
