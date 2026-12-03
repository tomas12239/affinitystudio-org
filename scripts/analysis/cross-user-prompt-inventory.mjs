import "dotenv/config";

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const tablePrefix = (process.env.DB_TABLE_PREFIX || "").trim();
const tableSuffix = (process.env.DB_TABLE_SUFFIX || "").trim();

if (!supabaseUrl || !serviceRoleKey) {
  throw new Error("Supabase production credentials are not configured");
}

const client = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const table = (name) => `${tablePrefix}${name}${tableSuffix}`;

async function fetchAll(name, select) {
  const pageSize = 1000;
  const rows = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await client
      .from(table(name))
      .select(select)
      .order("created_at", { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (error) throw new Error(`${name}: ${error.message}`);
    rows.push(...(data || []));
    if (!data || data.length < pageSize) break;
  }
  return rows;
}

function normalizePrompt(value) {
  return String(value || "")
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function promptFrom(row) {
  if (
    typeof row.request_params?.prompt === "string" &&
    row.request_params.prompt.trim()
  ) {
    return row.request_params.prompt;
  }
  return typeof row.elements === "string" ? row.elements : "";
}

function modeFrom(row) {
  if (row.request_params?.mode === "edit") return "edit";
  if (row.request_params?.mode === "t2i") return "t2i";
  return row.original_image_url ? "edit" : "t2i";
}

function isSuccessful(row) {
  return (
    row.status === "completed" &&
    Boolean(row.r2_url || row.generated_image_url)
  );
}

const rows = await fetchAll(
  "image_generations",
  [
    "uuid",
    "user_uuid",
    "status",
    "created_at",
    "batch_id",
    "batch_index",
    "request_params",
    "elements",
    "original_image_url",
    "generated_image_url",
    "r2_url",
  ].join(","),
);

const lastTimestamp = Math.max(
  ...rows.map((row) => Date.parse(row.created_at)),
);
const queryStart = lastTimestamp - 30 * 24 * 60 * 60 * 1000;

const logical = new Map();
for (const row of rows) {
  const key = row.batch_id ? `batch:${row.batch_id}` : `task:${row.uuid}`;
  if (!logical.has(key)) logical.set(key, row);
}

const inventoryByUserPrompt = new Map();
for (const row of rows) {
  const prompt = normalizePrompt(promptFrom(row));
  if (
    !prompt ||
    !row.user_uuid ||
    modeFrom(row) !== "t2i" ||
    !isSuccessful(row)
  ) {
    continue;
  }
  const key = `${row.user_uuid}\u241f${prompt}`;
  if (!inventoryByUserPrompt.has(key)) {
    inventoryByUserPrompt.set(key, { user: row.user_uuid, prompt });
  }
}

const queries = [...logical.values()]
  .filter(
    (row) =>
      Date.parse(row.created_at) >= queryStart &&
      row.user_uuid &&
      modeFrom(row) === "t2i",
  )
  .map((row) => ({
    user: row.user_uuid,
    prompt: normalizePrompt(promptFrom(row)),
  }))
  .filter((row) => Boolean(row.prompt));

const pythonScript = path.resolve(
  process.cwd(),
  "scripts/analysis/cross-user-prompt-inventory.py",
);
const python = spawnSync("python3", [pythonScript], {
  input: JSON.stringify({
    inventory: [...inventoryByUserPrompt.values()],
    queries,
  }),
  encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024,
});

if (python.status !== 0) {
  throw new Error(
    `Local similarity analysis failed: ${python.stderr || python.stdout}`,
  );
}

const similarity = JSON.parse(python.stdout);
const output = {
  generated_at: new Date().toISOString(),
  privacy:
    "Raw prompts and user identifiers were passed only through local process memory. The saved artifact contains aggregate metrics only.",
  rule: {
    source_user: "must differ from query user",
    inventory_age_limit: "none",
    inventory_mode: "successful text-to-image only",
    query_proxy:
      "last 30 days of text-to-image submissions, used as a proxy for future prompt distribution",
  },
  window: {
    query_start: new Date(queryStart).toISOString(),
    query_end: new Date(lastTimestamp).toISOString(),
    timezone: "UTC",
  },
  ...similarity,
};

const outputPath = path.resolve(
  process.cwd(),
  "artifacts/cross-user-prompt-inventory-2026-07-31.json",
);
fs.writeFileSync(outputPath, `${JSON.stringify(output, null, 2)}\n`);
console.log(JSON.stringify({ outputPath, ...output }));
