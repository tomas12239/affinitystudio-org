import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const readSource = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("background removal selects a safe browser model tier", async () => {
  const source = await readSource("lib/browser-background-remover.ts");

  assert.match(source, /deviceMemory/);
  assert.match(source, /saveData/);
  assert.match(source, /slow-2g.*2g.*3g/);
  assert.match(source, /mobile_memory_unknown/);
  assert.match(source, /preferredModel:\s*"full"/);
  assert.match(source, /postMessage\(\{ id, source, \.\.\.modelPreference \}\)/);
});

test("full U2Net falls back to U2NetP before provider routing", async () => {
  const source = await readSource("public/workers/background-remover.js");

  assert.match(source, /byteLength:\s*175_997_641/);
  assert.match(source, /byteLength:\s*4_574_861/);
  assert.match(source, /FULL_MODEL_MAX_DOWNLOAD_MS\s*=\s*30_000/);
  assert.match(source, /projectedMs/);
  assert.match(source, /falling back to lite/);
  assert.match(source, /return createSession\("lite"\)/);
});

test("worker releases image and ONNX resources after every attempt", async () => {
  const source = await readSource("public/workers/background-remover.js");

  assert.match(source, /isOutOfMemoryError/);
  assert.match(source, /inputTensor\?\.dispose\?\.\(\)/);
  assert.match(source, /outputTensor\?\.dispose\?\.\(\)/);
  assert.match(source, /bitmap\?\.close\?\.\(\)/);
  assert.match(source, /canvas\.width\s*=\s*0/);
  assert.match(source, /canvas\.height\s*=\s*0/);
  assert.match(source, /await session\?\.release\?\.\(\)/);
});
