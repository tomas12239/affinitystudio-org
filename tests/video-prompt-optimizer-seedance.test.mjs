import assert from "node:assert/strict";
import test from "node:test";

import {
  analyzeVideoPrompt,
  normalizeVideoPromptOptimizationResult,
} from "../lib/video-prompt-optimizer.ts";

const ugcPrompt = `9:16 vertical video, 24fps, 15 seconds.
0–3s: A creator holds packaging with “Power Crunch,” “Cookies & Crème,” and “13g Protein” readable. No dialogue.
3–6s: She unwraps the product and says: “Thirteen grams of protein. Actually good.”
6–9s: She takes a bite while the camera moves closer. No dialogue, only a crisp crunch.
9–12s: Close-up. She taps “13g Protein” and “12 Bars,” then says: “Crispy and light.”
12–15s: Final product shot. She says: “Protein that tastes like cookies and cream.”`;

const baseInput = {
  prompt: ugcPrompt,
  durationSeconds: 15,
  generationType: "text_to_video",
  hasReferenceImages: false,
  firstAndLastFrames: false,
  audioEnabled: true,
};

test("preserves structured 15-second UGC across Seedance 2 variants", () => {
  for (const model of [
    { modelType: "bytedance/seedance-2", modelId: "seedance_2" },
    { modelType: "bytedance/seedance-2-fast", modelId: "seedance_2_fast" },
    { modelType: "bytedance/seedance-2-fast", modelId: "seedance_2_5" },
  ]) {
    const analysis = analyzeVideoPrompt({ ...baseInput, ...model });
    assert.equal(analysis.sceneMarkerCount, 5);
    assert.equal(analysis.dialogueLineCount, 3);
    assert.equal(analysis.maxShots, 5);
    assert.equal(analysis.mode, "polish");
  }
});

test("allows a detailed Seedance 2 optimized prompt without weakening Veo", () => {
  const seedanceAnalysis = analyzeVideoPrompt({
    ...baseInput,
    modelType: "bytedance/seedance-2-fast",
    modelId: "seedance_2_5",
  });
  assert.doesNotThrow(() =>
    normalizeVideoPromptOptimizationResult(
      {
        optimizedPrompt: "x".repeat(1_600),
        structure: "labeled_multishot",
        adjustments: [],
        warnings: [],
      },
      seedanceAnalysis,
      "bytedance/seedance-2-fast",
      "seedance_2_5",
    ),
  );
});
