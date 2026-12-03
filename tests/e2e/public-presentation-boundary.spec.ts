import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";
import { expect, test } from "@playwright/test";

function load(file: string): any {
  const module = { exports: {} };
  const source = fs.readFileSync(file, "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, require: (id: string) => {
    if (id === "server-only") return {};
    const target = id.startsWith("@/") ? id.slice(2) : path.join(path.dirname(file), id);
    return load(target.endsWith(".ts") ? target : `${target}.ts`);
  } });
  return module.exports;
}

test("public standard pricing stays correct and carries no alternate feature configuration", () => {
  const { standardImageCreditCost } = load("lib/standard-image-credit-cost.ts");
  const { imageCreditCost, FACE_SWAP_CREDITS } = load("lib/image-credit-cost.ts");
  for (const [model, credits] of [[undefined, 10], ["qwen-image", 10], ["seedream-5-flash", 15], ["other", 10]] as const) {
    expect(standardImageCreditCost(model)).toBe(credits);
    expect(imageCreditCost(model)).toBe(credits);
  }
  expect(imageCreditCost("face-swap")).toBe(20);
  expect(FACE_SWAP_CREDITS).toBe(20);
  const source = fs.readFileSync("lib/standard-image-credit-cost.ts", "utf8");
  expect(source).not.toMatch(/face[ _-]?swap|FACE_SWAP|\b20\b/i);
  expect(fs.readFileSync("lib/image-credit-cost.ts", "utf8")).toContain('import "server-only"');
  for (const file of ["components/blocks/upload-section/index.tsx", "components/create/create-workspace.tsx", "components/image-history/image-card.tsx"]) {
    expect(fs.readFileSync(file, "utf8"), file).not.toMatch(/face[ _-]?swap|FACE_SWAP|@\/lib\/image-credit-cost/i);
  }
});

test("per-record server metadata preserves labels, retry controls and status routing", () => {
  const { presentImageGeneration } = load("lib/image-history-presentation.server.ts");
  expect(presentImageGeneration({ model: "face-swap" }).presentation).toMatchObject({ modelLabel: "Face Swap", modeLabel: "Face Swap", hideRegenerate: true, statusEndpoint: "/api/face-swap/status" });
  for (const model of ["face-swap", "qwen-image", "seedream-5-flash", "other"]) {
    const record = { uuid: "owned-record", user_uuid: "owner", credits_used: model === "face-swap" ? 20 : 10, request_params: { requestedModel: model, mode: "edit" } };
    const result = presentImageGeneration(record);
    expect(result.uuid).toBe(record.uuid);
    expect(result.credits_used).toBe(record.credits_used);
    expect(record).not.toHaveProperty("presentation");
    expect(result.presentation.hideRegenerate).toBe(model === "face-swap");
    expect(result.presentation.modelLabel).toBe(model === "face-swap" ? "Face Swap" : model);
    expect(result.presentation.modeLabel).toBe(model === "face-swap" ? "Face Swap" : "Edit");
    expect(result.presentation.statusEndpoint).toBe(model === "face-swap" ? "/api/face-swap/status" : model === "other" ? "/api/image-generation-status" : `/api/${model}/status`);
    if (model !== "face-swap") expect(JSON.stringify(result)).not.toMatch(/face[ _-]?swap/i);
  }
});
