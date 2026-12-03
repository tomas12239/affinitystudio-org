export const runtime = "nodejs";

import { NextRequest, NextResponse } from "next/server";
import Replicate from "replicate";

import {
  analyzeVideoPrompt,
  buildVideoPromptOptimizerInstruction,
  normalizeVideoPromptOptimizationResult,
  type VideoPromptGenerationType,
  type VideoPromptOptimizationInput,
  type VideoPromptOptimizationResult,
} from "@/lib/video-prompt-optimizer";
import { hasVideoPromptOptimizerAccess } from "@/lib/video-prompt-optimizer-access";
import { getUserCredits } from "@/services/credit";
import { getUserUuid } from "@/services/user";

const MAX_OPTIMIZER_INPUT_LENGTH = 20_000;
const OPTIMIZER_TIMEOUT_MS = 45_000;
const SUPPORTED_MODEL_TYPES = new Set([
  "veo3",
  "veo3_fast",
  "veo3_lite",
  "bytedance/seedance-1.5-pro",
  "bytedance/seedance-2",
  "bytedance/seedance-2-fast",
]);

type EnforcedPromptLanguage = {
  code: "zh" | "ja" | "ko" | "ar" | "cyrillic";
  label: string;
  pattern: RegExp;
  minimumPromptCharacters: number;
};

const PROMPT_LANGUAGE_PATTERNS = {
  han: /[\u3400-\u9fff\uf900-\ufaff]/g,
  kana: /[\u3040-\u30ff\u31f0-\u31ff]/g,
  hangul: /[\uac00-\ud7af]/g,
  arabic: /[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff]/g,
  cyrillic: /[\u0400-\u052f]/g,
};

function countScriptCharacters(value: string, pattern: RegExp) {
  return value.match(pattern)?.length || 0;
}
function detectEnforcedPromptLanguage(
  prompt: string,
): EnforcedPromptLanguage | null {
  const kanaCount = countScriptCharacters(prompt, PROMPT_LANGUAGE_PATTERNS.kana);
  if (kanaCount >= 3) {
    return {
      code: "ja",
      label: "Japanese",
      pattern: PROMPT_LANGUAGE_PATTERNS.kana,
      minimumPromptCharacters: 3,
    };
  }

  const hangulCount = countScriptCharacters(
    prompt,
    PROMPT_LANGUAGE_PATTERNS.hangul,
  );
  if (hangulCount >= 3) {
    return {
      code: "ko",
      label: "Korean",
      pattern: PROMPT_LANGUAGE_PATTERNS.hangul,
      minimumPromptCharacters: 3,
    };
  }

  const arabicCount = countScriptCharacters(
    prompt,
    PROMPT_LANGUAGE_PATTERNS.arabic,
  );
  if (arabicCount >= 3) {
    return {
      code: "ar",
      label: "Arabic",
      pattern: PROMPT_LANGUAGE_PATTERNS.arabic,
      minimumPromptCharacters: 4,
    };
  }

  const cyrillicCount = countScriptCharacters(
    prompt,
    PROMPT_LANGUAGE_PATTERNS.cyrillic,
  );
  if (cyrillicCount >= 3) {
    return {
      code: "cyrillic",
      label: "the same Cyrillic-script language as the source",
      pattern: PROMPT_LANGUAGE_PATTERNS.cyrillic,
      minimumPromptCharacters: 4,
    };
  }

  const hanCount = countScriptCharacters(prompt, PROMPT_LANGUAGE_PATTERNS.han);
  if (hanCount >= 3) {
    return {
      code: "zh",
      label: "Chinese",
      pattern: PROMPT_LANGUAGE_PATTERNS.han,
      minimumPromptCharacters: 6,
    };
  }

  return null;
}

function resultMatchesPromptLanguage(
  result: VideoPromptOptimizationResult,
  language: EnforcedPromptLanguage | null,
) {
  if (!language) return true;
  if (
    countScriptCharacters(result.optimizedPrompt, language.pattern) <
    language.minimumPromptCharacters
  ) {
    return false;
  }

  return [...result.adjustments, ...result.warnings].every(
    (item) =>
      !item || countScriptCharacters(item, language.pattern) >= 1,
  );
}

function parseJsonResponse(text: string) {
  const trimmed = text.trim();
  const withoutFence = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");

  try {
    return JSON.parse(withoutFence);
  } catch (directParseError) {
    const completeObjects: string[] = [];
    let objectStart = -1;
    let objectDepth = 0;
    let insideString = false;
    let escaped = false;

    for (let index = 0; index < withoutFence.length; index += 1) {
      const character = withoutFence[index];
      if (insideString) {
        if (escaped) {
          escaped = false;
        } else if (character === "\\") {
          escaped = true;
        } else if (character === '"') {
          insideString = false;
        }
        continue;
      }

      if (character === '"') {
        insideString = true;
      } else if (character === "{") {
        if (objectDepth === 0) objectStart = index;
        objectDepth += 1;
      } else if (character === "}" && objectDepth > 0) {
        objectDepth -= 1;
        if (objectDepth === 0 && objectStart >= 0) {
          completeObjects.push(withoutFence.slice(objectStart, index + 1));
          objectStart = -1;
        }
      }
    }

    let firstParsedObject: unknown;
    for (const candidate of completeObjects) {
      try {
        const parsed = JSON.parse(candidate);
        if (
          parsed &&
          typeof parsed === "object" &&
          "optimizedPrompt" in parsed
        ) {
          return parsed;
        }
        firstParsedObject ??= parsed;
      } catch {
        // Continue until a complete JSON object is found.
      }
    }
    if (firstParsedObject !== undefined) return firstParsedObject;
    throw directParseError;
  }
}

function readReplicateText(output: unknown) {
  if (typeof output === "string") return output;
  if (Array.isArray(output)) {
    return output
      .filter((item): item is string => typeof item === "string")
      .join("");
  }
  return "";
}

function parseGenerationType(value: unknown): VideoPromptGenerationType | null {
  if (value === "text_to_video" || value === "image_to_video") return value;
  return null;
}

function isRetryableOptimizerOutputError(error: unknown) {
  if (error instanceof SyntaxError) return true;
  const message = error instanceof Error ? error.message : String(error);
  return [
    "empty_optimizer_response",
    "invalid_optimizer_response",
    "missing_optimized_prompt",
    "optimized_prompt_exceeds_product_limit",
    "optimized_prompt_exceeds_provider_limit",
    "optimized_prompt_language_mismatch",
  ].includes(message);
}

export async function POST(request: NextRequest) {
  try {
    const userUuid = await getUserUuid();
    if (!userUuid) {
      return NextResponse.json(
        { success: false, error: "login_required" },
        { status: 401 },
      );
    }

    const userCredits = await getUserCredits(userUuid);
    if (!hasVideoPromptOptimizerAccess(userCredits.left_credits)) {
      return NextResponse.json(
        { success: false, error: "insufficient_credits" },
        { status: 402 },
      );
    }

    const body = await request.json();
    const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
    const modelType =
      typeof body?.modelType === "string" ? body.modelType.trim().toLowerCase() : "";
    const generationType = parseGenerationType(body?.generationType);
    const durationSeconds = Number(body?.durationSeconds);

    if (
      !prompt ||
      prompt.length > MAX_OPTIMIZER_INPUT_LENGTH ||
      !SUPPORTED_MODEL_TYPES.has(modelType) ||
      !generationType ||
      !Number.isFinite(durationSeconds) ||
      durationSeconds < 1 ||
      durationSeconds > 60
    ) {
      return NextResponse.json(
        { success: false, error: "invalid_prompt_optimizer_request" },
        { status: 400 },
      );
    }

    const input: VideoPromptOptimizationInput = {
      prompt,
      modelType,
      modelId: typeof body?.modelId === "string" ? body.modelId.slice(0, 80) : undefined,
      durationSeconds: Math.round(durationSeconds),
      generationType,
      hasReferenceImages: Boolean(body?.hasReferenceImages),
      firstAndLastFrames: Boolean(body?.firstAndLastFrames),
      audioEnabled: Boolean(body?.audioEnabled),
    };
    const analysis = analyzeVideoPrompt(input);
    const enforcedLanguage = detectEnforcedPromptLanguage(input.prompt);
    const replicateToken = process.env.REPLICATE_API_TOKEN;
    if (!replicateToken) {
      console.error("[VideoPromptOptimizer] Missing Replicate API token");
      return NextResponse.json(
        { success: false, error: "prompt_optimizer_unavailable" },
        { status: 503 },
      );
    }

    const abortController = new AbortController();
    const timeout = setTimeout(() => abortController.abort(), OPTIMIZER_TIMEOUT_MS);
    try {
      const replicate = new Replicate({ auth: replicateToken });
      const optimizerModel = (
        process.env.REPLICATE_VIDEO_PROMPT_OPTIMIZER_MODEL ||
        "google/gemini-3.5-flash"
      ) as `${string}/${string}`;
      const optimizerPayload = JSON.stringify({
        userPrompt: input.prompt,
        selectedSettings: {
          modelType: input.modelType,
          modelId: input.modelId,
          durationSeconds: input.durationSeconds,
          generationType: input.generationType,
          hasReferenceImages: input.hasReferenceImages,
          firstAndLastFrames: input.firstAndLastFrames,
          audioEnabled: input.audioEnabled,
        },
        detectedPromptState: analysis,
      });
      const baseInstruction = buildVideoPromptOptimizerInstruction(input, analysis);
      const runOptimizer = async (compactRetry: boolean) => {
        const retryCharacterLimit = modelType.includes("seedance-2")
          ? 3_500
          : 700;
        const languageInstruction = enforcedLanguage
          ? [
              `Detected source language: ${enforcedLanguage.label}.`,
              `Every user-facing JSON string value must remain in ${enforcedLanguage.label}, including optimizedPrompt, adjustments, and warnings.`,
              "English camera terms may appear only when no clear source-language equivalent exists.",
              "Never translate quoted dialogue, names, product text, or on-screen text from the source prompt.",
            ].join(" ")
          : [
              "Keep every user-facing JSON string value in the same primary language as the source prompt.",
              "Never translate quoted dialogue, names, product text, or on-screen text from the source prompt.",
            ].join(" ");
        const reliabilityInstruction = compactRetry
          ? [
              "RETRY: The previous response could not be parsed or validated.",
              "Return one compact JSON object on a single line and nothing else.",
              "Do not use Markdown fences or literal line breaks inside JSON strings.",
              `Keep optimizedPrompt below ${retryCharacterLimit} characters, adjustments to at most 3 short items, and warnings to at most 1 short item.`,
              modelType.includes("seedance-2")
                ? "Do not shorten or collapse a valid user-authored timeline merely to make the retry response smaller."
                : "Keep the retry response concise.",
              "All four required keys must be present: optimizedPrompt, structure, adjustments, warnings.",
            ].join(" ")
          : [
              "Response reliability requirement: return one compact JSON object and nothing else.",
              "Do not use Markdown fences or literal line breaks inside JSON strings.",
            ].join(" ");
        const output = await replicate.run(optimizerModel, {
          input: {
            prompt: optimizerPayload,
            system_instruction: `${baseInstruction}\n\n${languageInstruction}\n\n${reliabilityInstruction}`,
            thinking_level: "low",
            temperature: compactRetry ? 0 : 0.15,
            max_output_tokens: compactRetry ? 2400 : 3200,
          },
          wait: { mode: "block", timeout: OPTIMIZER_TIMEOUT_MS / 1000 },
          signal: abortController.signal,
        });
        const responseText = readReplicateText(output);
        if (!responseText) throw new Error("empty_optimizer_response");
        return responseText;
      };

      const parseAndValidateResult = (responseText: string) => {
        const normalizedResult = normalizeVideoPromptOptimizationResult(
          parseJsonResponse(responseText),
          analysis,
          modelType,
          input.modelId,
        );
        if (!resultMatchesPromptLanguage(normalizedResult, enforcedLanguage)) {
          throw new Error("optimized_prompt_language_mismatch");
        }
        return normalizedResult;
      };

      let result: VideoPromptOptimizationResult;
      try {
        const responseText = await runOptimizer(false);
        result = parseAndValidateResult(responseText);
      } catch (primaryError) {
        if (
          abortController.signal.aborted ||
          !isRetryableOptimizerOutputError(primaryError)
        ) {
          throw primaryError;
        }
        console.warn("[VideoPromptOptimizer] retrying invalid model output", {
          modelType,
          mode: analysis.mode,
          reason:
            primaryError instanceof Error
              ? primaryError.message
              : "unknown_output_error",
        });
        const retryResponseText = await runOptimizer(true);
        result = parseAndValidateResult(retryResponseText);
      }

      console.info("[VideoPromptOptimizer] completed", {
        userUuid,
        modelType,
        generationType,
        durationSeconds: input.durationSeconds,
        mode: result.mode,
        inputCharacters: analysis.characterCount,
        outputCharacters: Array.from(result.optimizedPrompt).length,
        structure: result.structure,
      });

      return NextResponse.json({
        success: true,
        data: {
          ...result,
          originalPrompt: prompt,
          analysis,
        },
      });
    } finally {
      clearTimeout(timeout);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[VideoPromptOptimizer] failed", { message });
    const isTimeout =
      message.toLowerCase().includes("abort") ||
      message.toLowerCase().includes("timeout");
    return NextResponse.json(
      {
        success: false,
        error: isTimeout
          ? "prompt_optimizer_timeout"
          : "prompt_optimizer_failed",
      },
      { status: isTimeout ? 504 : 500 },
    );
  }
}
