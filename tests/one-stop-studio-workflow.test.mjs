import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { createRequire } from "node:module";

const ROOT = process.cwd();
const require = createRequire(import.meta.url);
const ts = require("typescript");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

function loadTsModule(relativePath) {
  const source = read(relativePath);
  const code = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  }).outputText;
  const mod = { exports: {} };
  vm.runInNewContext(code, { module: mod, exports: mod.exports, require, console });
  return mod.exports;
}

test("buildQuantizedSvgFromRgba generates valid multi-layer SVG paths and skips transparent pixels", () => {
  const mod = loadTsModule("lib/client-svg-export.ts");
  // 2x2 image: row 0 = [red, red], row 1 = [transparent, blue]
  const rgba = new Uint8ClampedArray([
    240, 24, 24, 255, 240, 24, 24, 255,
    0, 0, 0, 0, 24, 24, 240, 255,
  ]);
  const svg = mod.buildQuantizedSvgFromRgba(rgba, 2, 2, { colorStep: 24 });
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 2 2"/);
  assert.match(svg, /<path fill="#f01818" d="M0 0h2v1h-2z"\/>/);
  assert.match(svg, /<path fill="#1818f0" d="M1 1h1v1h-1z"\/>/);
  assert.match(svg, /<\/svg>$/);
});

test("Homepage & UploadSection implement Edit-first dual mode, 3 sample photos, Before/After slider, and result chaining", () => {
  const upload = read("components/blocks/upload-section/index.tsx");
  const tabs = read("components/blocks/homepage-generator-tabs/index.tsx");
  const slider = read("components/sites/affinity-studio/result-before-after.tsx");

  assert.match(upload, /studioWorkflow\.modeEdit/);
  assert.match(upload, /studioWorkflow\.modeCreate/);
  assert.match(upload, /studioWorkflow\.dropPhotoTitle/);
  assert.match(upload, /studioWorkflow\.applyEditCta/);
  assert.match(upload, /<ResultBeforeAfter/);
  assert.match(upload, /handleChainEditResult/);
  assert.match(upload, /onOpenInPixelLab/);
  assert.match(upload, /handleExportVectorSvg/);
  assert.match(upload, /isCancelled\?\.\(\)/);
  assert.match(upload, /pendingInputPreviewRef\.current/);
  assert.match(upload, /clearExistingUploadedImages/);
  assert.match(upload, /!detail\.imageUrl\.startsWith\("\/\/"\)/);
  assert.match(upload, /detail\.imageUrl\.startsWith\("data:image\/"\)/);

  assert.match(tabs, /workflowPreset="default"/);
  assert.match(tabs, /defaultComposerMode="edit"/);
  assert.match(tabs, /pendingHandoff=\{pendingAiHandoff\}/);
  assert.match(tabs, /onHandoffConsumed=\{handleAiHandoffConsumed\}/);
  assert.match(tabs, /onOpenInPixelLab=\{handleOpenInPixelLab\}/);
  assert.match(tabs, /externalImageSrc=\{pixelLabImageSrc\}/);

  assert.match(slider, /clipPath:/);
  assert.match(slider, /type="range"/);
});

test("BrowserImageTool and PixelCanvasLab hand off real File blobs to AI Photo Editor", () => {
  const browserTool = read("components/blocks/browser-image-tools/index.tsx");
  const pixelLab = read("components/sites/affinity-studio/pixel-canvas-lab.tsx");

  assert.match(browserTool, /latestCompleted\?\.outputBlob/);
  assert.match(browserTool, /onContinueInAi\(suggestedPrompt, handoffFile\)/);
  assert.match(pixelLab, /externalImageSrc\?: string \| null/);
  assert.match(pixelLab, /gradedCanvas!?\.toBlob/);
  assert.match(pixelLab, /onSendToAi\(aiPrompt, gradedFile\)/);
});

test("Inner tool pages pass specialized workflow presets without touching SEO copy", () => {
  assert.match(
    read("app/[locale]/(default)/ai-photo-enhancer/page.tsx"),
    /workflowPreset="photo-enhancer"[\s\S]*defaultComposerMode="edit"/,
  );
  assert.match(
    read("app/[locale]/(default)/ai-product-photography/page.tsx"),
    /workflowPreset="product-studio"[\s\S]*defaultComposerMode="edit"/,
  );
  assert.match(
    read("app/[locale]/(default)/ai-vector-generator/page.tsx"),
    /workflowPreset="vector-studio"[\s\S]*defaultComposerMode="create"/,
  );
});

test("All 15 locales include complete studioWorkflow translations", () => {
  const requiredKeys = [
    "modeEdit",
    "modeCreate",
    "dropPhotoTitle",
    "dropPhotoHint",
    "trySampleLabel",
    "samplePortrait",
    "sampleProduct",
    "sampleEditorial",
    "applyEditCta",
    "beforeLabel",
    "afterLabel",
    "chainEditCta",
    "fineTunePixelLabCta",
    "upscale4kProCta",
    "exportSvgProCta",
    "presetRimLight",
    "enhancerPortrait",
    "productWhite",
    "vectorLogo",
  ];
  const localeFiles = [
    ["en", "i18n/messages/en.json"],
    ...["ar", "da", "de", "es", "fr", "it", "ja", "ko", "nl", "pl", "pt", "ru", "sv", "tr"].map(
      (loc) => [loc, `public/_i18n/${loc}.json`],
    ),
  ];

  for (const [loc, rel] of localeFiles) {
    const json = JSON.parse(read(rel));
    for (const key of requiredKeys) {
      assert.ok(
        typeof json?.studioWorkflow?.[key] === "string" &&
          json.studioWorkflow[key].trim().length > 0,
        `${loc}: missing studioWorkflow.${key}`,
      );
    }
  }
});
