import assert from "node:assert/strict";
import test from "node:test";

import {
  VIDEO_PROMPT_OPTIMIZER_MIN_CREDITS,
  hasVideoPromptOptimizerAccess,
} from "../lib/video-prompt-optimizer-access.ts";

test("video prompt optimizer requires at least 20 credits", () => {
  assert.equal(VIDEO_PROMPT_OPTIMIZER_MIN_CREDITS, 20);
  assert.equal(hasVideoPromptOptimizerAccess(undefined), false);
  assert.equal(hasVideoPromptOptimizerAccess(null), false);
  assert.equal(hasVideoPromptOptimizerAccess(0), false);
  assert.equal(hasVideoPromptOptimizerAccess(19), false);
  assert.equal(hasVideoPromptOptimizerAccess(20), true);
  assert.equal(hasVideoPromptOptimizerAccess(21), true);
});
