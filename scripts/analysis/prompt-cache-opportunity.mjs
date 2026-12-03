import "dotenv/config";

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

async function fetchAll(name, select, configure = (query) => query) {
  const pageSize = 1000;
  const rows = [];
  for (let offset = 0; ; offset += pageSize) {
    let query = client
      .from(table(name))
      .select(select)
      .order("created_at", { ascending: true })
      .range(offset, offset + pageSize - 1);
    query = configure(query);
    const { data, error } = await query;
    if (error) throw new Error(`${name}: ${error.message}`);
    rows.push(...(data || []));
    if (!data || data.length < pageSize) break;
  }
  return rows;
}

function normalizedPrompt(value) {
  return String(value || "")
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function promptFrom(row) {
  const requestPrompt = row.request_params?.prompt;
  if (typeof requestPrompt === "string" && requestPrompt.trim()) {
    return requestPrompt;
  }
  return typeof row.elements === "string" ? row.elements : "";
}

function inferMode(row) {
  if (row.request_params?.mode === "edit") return "edit";
  if (row.request_params?.mode === "t2i") return "t2i";
  return row.original_image_url ? "edit" : "t2i";
}

function fullCacheKey(row) {
  const request = row.request_params;
  const prompt = normalizedPrompt(promptFrom(row));
  if (
    !request ||
    !prompt ||
    !request.requestedModel ||
    !request.aspectRatio ||
    !request.imageSize
  ) {
    return null;
  }
  return [
    prompt,
    request.mode,
    request.requestedModel,
    request.aspectRatio,
    request.imageSize,
  ].join("\u241f");
}

function operationalDedupeKey(row) {
  const prompt = normalizedPrompt(promptFrom(row));
  if (!prompt) return null;
  const mode = inferMode(row);
  const model =
    row.request_params?.requestedModel ||
    row.model ||
    row.actual_model ||
    "unknown";
  return [prompt, mode, model].join("\u241f");
}

function isSuccessful(row) {
  return (
    row.status === "completed" &&
    Boolean(row.r2_url || row.generated_image_url)
  );
}

function pct(numerator, denominator) {
  return denominator ? Number(((numerator / denominator) * 100).toFixed(2)) : 0;
}

function quantile(values, q) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = (sorted.length - 1) * q;
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  if (lower === upper) return sorted[lower];
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (index - lower);
}

function grams(prompt) {
  const compact = prompt.replace(/\s+/g, " ").trim();
  if (!compact) return new Set();
  const size = compact.length < 8 ? 2 : 3;
  if (compact.length <= size) return new Set([compact]);
  const output = new Set();
  for (let index = 0; index <= compact.length - size; index += 1) {
    output.add(compact.slice(index, index + size));
  }
  return output;
}

function jaccard(left, right) {
  if (!left.size || !right.size) return 0;
  const smaller = left.size <= right.size ? left : right;
  const larger = left.size <= right.size ? right : left;
  let intersection = 0;
  for (const item of smaller) {
    if (larger.has(item)) intersection += 1;
  }
  return intersection / (left.size + right.size - intersection);
}

function fnv1a64(value) {
  let hash = 0xcbf29ce484222325n;
  for (const character of value) {
    hash ^= BigInt(character.codePointAt(0));
    hash = BigInt.asUintN(64, hash * 0x100000001b3n);
  }
  return hash;
}

function simhash64(tokens) {
  const vector = Array.from({ length: 64 }, () => 0);
  for (const token of tokens) {
    const hash = fnv1a64(token);
    for (let bit = 0; bit < 64; bit += 1) {
      vector[bit] += (hash >> BigInt(bit)) & 1n ? 1 : -1;
    }
  }
  let output = 0n;
  for (let bit = 0; bit < 64; bit += 1) {
    if (vector[bit] >= 0) output |= 1n << BigInt(bit);
  }
  return output;
}

function bandKeys(hash, settings) {
  const mask = 0xffffn;
  return [0, 1, 2, 3].map((band) => {
    const value = Number((hash >> BigInt(band * 16)) & mask);
    return `${settings}\u241f${band}\u241f${value}`;
  });
}

function isoDay(value) {
  return String(value || "").slice(0, 10);
}

function firstPaidAtByUser(orders) {
  const output = new Map();
  for (const order of orders) {
    if (order.status !== "paid" || !order.user_uuid) continue;
    const timestamp = Date.parse(order.paid_at || order.created_at);
    if (!Number.isFinite(timestamp)) continue;
    const previous = output.get(order.user_uuid);
    if (previous === undefined || timestamp < previous) {
      output.set(order.user_uuid, timestamp);
    }
  }
  return output;
}

function collapseLogicalSubmissions(rows) {
  const grouped = new Map();
  for (const row of rows) {
    const key = row.batch_id ? `batch:${row.batch_id}` : `task:${row.uuid}`;
    const previous = grouped.get(key);
    if (!previous) {
      grouped.set(key, { ...row, logical_task_count: 1 });
      continue;
    }
    previous.logical_task_count += 1;
    if (isSuccessful(row) && !isSuccessful(previous)) {
      const count = previous.logical_task_count;
      grouped.set(key, { ...row, logical_task_count: count });
    }
  }
  return [...grouped.values()].sort(
    (left, right) => Date.parse(left.created_at) - Date.parse(right.created_at),
  );
}

const generationSelect = [
  "uuid",
  "user_uuid",
  "status",
  "credits_used",
  "created_at",
  "updated_at",
  "provider",
  "model",
  "actual_provider",
  "actual_model",
  "cost_time",
  "batch_id",
  "batch_index",
  "request_params",
  "elements",
  "original_image_url",
  "generated_image_url",
  "r2_url",
  "refund_status",
  "refund_trans_no",
].join(",");

const [tasks, paidOrders] = await Promise.all([
  fetchAll("image_generations", generationSelect),
  fetchAll(
    "orders",
    "user_uuid,status,created_at,paid_at",
    (query) => query.eq("status", "paid"),
  ),
]);

const logical = collapseLogicalSubmissions(tasks);
const paidAt = firstPaidAtByUser(paidOrders);
const lastTimestamp = Math.max(...logical.map((row) => Date.parse(row.created_at)));

function analyzeWindow(name, startTimestamp) {
  const windowTasks = tasks.filter(
    (row) => Date.parse(row.created_at) >= startTimestamp,
  );
  const windowLogical = logical.filter(
    (row) => Date.parse(row.created_at) >= startTimestamp,
  );
  const statusCounts = {};
  for (const row of windowTasks) {
    statusCounts[row.status || "unknown"] =
      (statusCounts[row.status || "unknown"] || 0) + 1;
  }

  const completed = windowTasks.filter(isSuccessful);
  const terminal = windowTasks.filter(
    (row) => row.status === "completed" || row.status === "failed",
  );
  const refunded = windowTasks.filter(
    (row) => row.refund_status === "succeeded" || Boolean(row.refund_trans_no),
  );
  const latency = completed
    .map((row) => {
      const providerLatency = Number(row.cost_time);
      if (Number.isFinite(providerLatency) && providerLatency > 0) {
        return providerLatency;
      }
      const value =
        (Date.parse(row.updated_at) - Date.parse(row.created_at)) / 1000;
      return Number.isFinite(value) && value >= 0 ? value : null;
    })
    .filter((value) => value !== null);

  const promptRows = windowLogical
    .map((row) => ({ row, prompt: normalizedPrompt(promptFrom(row)) }))
    .filter(({ prompt }) => Boolean(prompt));
  const uniquePrompts = new Set(promptRows.map(({ prompt }) => prompt));
  const promptCounts = new Map();
  const promptUsers = new Map();
  for (const { prompt } of promptRows) {
    promptCounts.set(prompt, (promptCounts.get(prompt) || 0) + 1);
  }
  for (const { row, prompt } of promptRows) {
    const users = promptUsers.get(prompt) || new Set();
    users.add(row.user_uuid);
    promptUsers.set(prompt, users);
  }
  const repeatedPromptSubmissions = promptRows.filter(
    ({ prompt }) => (promptCounts.get(prompt) || 0) > 1,
  ).length;
  const excessExactPromptSubmissions = [...promptCounts.values()].reduce(
    (sum, count) => sum + Math.max(0, count - 1),
    0,
  );
  const repeatedPromptExcess = [...promptCounts.entries()]
    .map(([prompt, count]) => ({
      prompt,
      excess: Math.max(0, count - 1),
      users: promptUsers.get(prompt)?.size || 0,
    }))
    .filter(({ excess }) => excess > 0)
    .sort((left, right) => right.excess - left.excess);
  const topPromptExcess = repeatedPromptExcess[0]?.excess || 0;
  const topTenPromptExcess = repeatedPromptExcess
    .slice(0, 10)
    .reduce((sum, item) => sum + item.excess, 0);

  const strictEligible = logical
    .map((row) => ({ row, prompt: normalizedPrompt(promptFrom(row)) }))
    .filter(
      ({ row, prompt }) =>
        Boolean(prompt) &&
        inferMode(row) === "t2i" &&
        !row.batch_id &&
        Boolean(fullCacheKey(row)),
    );
  const operationalEligible = logical
    .map((row) => ({ row, prompt: normalizedPrompt(promptFrom(row)) }))
    .filter(
      ({ row, prompt }) =>
        Boolean(prompt) &&
        inferMode(row) === "t2i" &&
        !row.batch_id &&
        Boolean(operationalDedupeKey(row)),
    );
  const strictWindowEligible = strictEligible.filter(
    ({ row }) =>
      Date.parse(row.created_at) >= startTimestamp,
  );
  const operationalWindowEligible = operationalEligible.filter(
    ({ row }) => Date.parse(row.created_at) >= startTimestamp,
  );
  const priorGlobalSuccess = new Map();
  const priorUserSuccess = new Map();
  const priorPromptGlobalSuccess = new Map();
  const priorPromptUserSuccess = new Map();
  const priorOperationalTask = new Map();
  let safeGlobalHits = 0;
  let safeSameUserHits = 0;
  let promptOnlyGlobalHits = 0;
  let promptOnlySameUserHits = 0;
  let promptOnlyCrossUserHits = 0;
  let operationalDuplicateTenMinuteHits = 0;
  let operationalDuplicateDayHits = 0;
  let freeTrialPromptOnlyGlobalHits = 0;
  const strictHitUsers = new Map();

  const nearBuckets = new Map();
  const gramCache = new Map();
  let lexicalNearHits = 0;

  const strictSuccessEvents = strictEligible
    .filter(({ row }) => isSuccessful(row))
    .map((entry) => ({
      ...entry,
      readyAt: Date.parse(entry.row.updated_at),
    }))
    .filter(({ readyAt }) => Number.isFinite(readyAt))
    .sort((left, right) => left.readyAt - right.readyAt);
  let strictSuccessIndex = 0;
  const addStrictSuccess = ({ row, prompt }) => {
    const key = fullCacheKey(row);
    const userKey = `${row.user_uuid}\u241f${key}`;
    const settings = key.split("\u241f").slice(1).join("\u241f");
    let tokenSet = gramCache.get(prompt);
    if (!tokenSet) {
      tokenSet = grams(prompt);
      gramCache.set(prompt, tokenSet);
    }
    const hash = simhash64(tokenSet);
    if (!priorGlobalSuccess.has(key)) priorGlobalSuccess.set(key, true);
    if (!priorUserSuccess.has(userKey)) priorUserSuccess.set(userKey, true);
    const candidate = { prompt, grams: tokenSet };
    for (const bandKey of bandKeys(hash, settings)) {
      const bucket = nearBuckets.get(bandKey) || [];
      if (bucket.length < 200) bucket.push(candidate);
      nearBuckets.set(bandKey, bucket);
    }
  };

  for (const { row, prompt } of strictEligible) {
    const key = fullCacheKey(row);
    const timestamp = Date.parse(row.created_at);
    const userKey = `${row.user_uuid}\u241f${key}`;
    const inWindow = timestamp >= startTimestamp;
    while (
      strictSuccessIndex < strictSuccessEvents.length &&
      strictSuccessEvents[strictSuccessIndex].readyAt <= timestamp
    ) {
      addStrictSuccess(strictSuccessEvents[strictSuccessIndex]);
      strictSuccessIndex += 1;
    }

    if (inWindow && priorGlobalSuccess.has(key)) {
      safeGlobalHits += 1;
      strictHitUsers.set(
        row.user_uuid,
        (strictHitUsers.get(row.user_uuid) || 0) + 1,
      );
    }
    if (inWindow && priorUserSuccess.has(userKey)) safeSameUserHits += 1;

    const settings = key.split("\u241f").slice(1).join("\u241f");
    let tokenSet = gramCache.get(prompt);
    if (!tokenSet) {
      tokenSet = grams(prompt);
      gramCache.set(prompt, tokenSet);
    }
    const hash = simhash64(tokenSet);
    const candidates = new Set();
    for (const bandKey of bandKeys(hash, settings)) {
      for (const candidate of nearBuckets.get(bandKey) || []) {
        candidates.add(candidate);
      }
    }
    let foundNear = false;
    for (const candidate of candidates) {
      if (candidate.prompt === prompt) continue;
      if (jaccard(tokenSet, candidate.grams) >= 0.85) {
        foundNear = true;
        break;
      }
    }
    if (inWindow && foundNear) lexicalNearHits += 1;

  }

  const operationalSuccessEvents = operationalEligible
    .filter(({ row }) => isSuccessful(row))
    .map((entry) => ({
      ...entry,
      readyAt: Date.parse(entry.row.updated_at),
    }))
    .filter(({ readyAt }) => Number.isFinite(readyAt))
    .sort((left, right) => left.readyAt - right.readyAt);
  let operationalSuccessIndex = 0;
  for (const { row, prompt } of operationalEligible) {
    const timestamp = Date.parse(row.created_at);
    const inWindow = timestamp >= startTimestamp;
    const key = operationalDedupeKey(row);
    const userKey = `${row.user_uuid}\u241f${key}`;
    const promptUserKey = `${row.user_uuid}\u241f${prompt}`;
    while (
      operationalSuccessIndex < operationalSuccessEvents.length &&
      operationalSuccessEvents[operationalSuccessIndex].readyAt <= timestamp
    ) {
      const success = operationalSuccessEvents[operationalSuccessIndex];
      const successPrompt = success.prompt;
      const successUserKey =
        `${success.row.user_uuid}\u241f${successPrompt}`;
      if (!priorPromptGlobalSuccess.has(successPrompt)) {
        priorPromptGlobalSuccess.set(successPrompt, true);
      }
      if (!priorPromptUserSuccess.has(successUserKey)) {
        priorPromptUserSuccess.set(successUserKey, true);
      }
      operationalSuccessIndex += 1;
    }

    if (inWindow && priorPromptGlobalSuccess.has(prompt)) {
      promptOnlyGlobalHits += 1;
      if (!priorPromptUserSuccess.has(promptUserKey)) {
        promptOnlyCrossUserHits += 1;
      }
      const firstPaid = paidAt.get(row.user_uuid);
      if (firstPaid === undefined || timestamp < firstPaid) {
        freeTrialPromptOnlyGlobalHits += 1;
      }
    }
    if (inWindow && priorPromptUserSuccess.has(promptUserKey)) {
      promptOnlySameUserHits += 1;
    }

    const previousTaskAt = priorOperationalTask.get(userKey);
    if (inWindow && previousTaskAt !== undefined) {
      const delta = timestamp - previousTaskAt;
      if (delta >= 0 && delta <= 10 * 60 * 1000) {
        operationalDuplicateTenMinuteHits += 1;
      }
      if (delta >= 0 && delta <= 24 * 60 * 60 * 1000) {
        operationalDuplicateDayHits += 1;
      }
    }
    priorOperationalTask.set(userKey, timestamp);

  }

  const strictHitCounts = [...strictHitUsers.values()].sort((a, b) => b - a);
  const strictTopUserHits = strictHitCounts[0] || 0;
  const knownRefundCredits = refunded.reduce(
    (sum, row) => sum + (Number(row.credits_used) || 0),
    0,
  );
  const grossImageCredits = windowTasks.reduce(
    (sum, row) => sum + (Number(row.credits_used) || 0),
    0,
  );
  const knownNetImageCredits = grossImageCredits - knownRefundCredits;

  const minimalPrompts = promptRows.filter(({ prompt }) => {
    const compact = prompt.replace(/\s+/g, "");
    const words = prompt.split(" ").filter(Boolean);
    return compact.length <= 3 || words.length <= 1;
  }).length;
  const obviouslyInvalidPrompts = promptRows.filter(({ prompt }) => {
    const compact = prompt.replace(/\s+/g, "");
    return (
      /^\d+$/.test(compact) ||
      /^([\p{L}\p{N}])\1{2,}$/u.test(compact) ||
      compact.length === 0
    );
  }).length;

  const freeTrialRows = windowLogical.filter((row) => {
    const orderAt = paidAt.get(row.user_uuid);
    return orderAt === undefined || Date.parse(row.created_at) < orderAt;
  });

  return {
    name,
    window: {
      start: new Date(startTimestamp).toISOString(),
      end: new Date(lastTimestamp).toISOString(),
      timezone: "UTC",
    },
    tasks: {
      total: windowTasks.length,
      logical_submissions: windowLogical.length,
      batches_collapsed: windowTasks.length - windowLogical.length,
      status_counts: statusCounts,
      successful: completed.length,
      success_rate_pct: pct(completed.length, windowTasks.length),
      terminal_tasks: terminal.length,
      terminal_success_rate_pct: pct(completed.length, terminal.length),
      processing_under_24h: windowTasks.filter(
        (row) =>
          row.status === "processing" &&
          Date.now() - Date.parse(row.created_at) < 24 * 60 * 60 * 1000,
      ).length,
      processing_over_24h: windowTasks.filter(
        (row) =>
          row.status === "processing" &&
          Date.now() - Date.parse(row.created_at) >= 24 * 60 * 60 * 1000,
      ).length,
      refunded: refunded.length,
      refunded_rate_pct: pct(refunded.length, windowTasks.length),
      credits_charged_gross: windowTasks.reduce(
        (sum, row) => sum + (Number(row.credits_used) || 0),
        0,
      ),
      credits_per_success_gross: completed.length
        ? Number(
            (
              windowTasks.reduce(
                (sum, row) => sum + (Number(row.credits_used) || 0),
                0,
              ) / completed.length
            ).toFixed(2),
          )
        : null,
      known_refund_credits: knownRefundCredits,
      known_net_image_credits: knownNetImageCredits,
      known_net_image_credits_per_success: completed.length
        ? Number((knownNetImageCredits / completed.length).toFixed(2))
        : null,
      latency_seconds: {
        count: latency.length,
        p50: quantile(latency, 0.5),
        p90: quantile(latency, 0.9),
      },
    },
    audience: {
      free_or_trial_logical_submissions: freeTrialRows.length,
      free_or_trial_share_pct: pct(
        freeTrialRows.length,
        windowLogical.length,
      ),
    },
    prompts: {
      analyzed: promptRows.length,
      unique_normalized: uniquePrompts.size,
      unique_rate_pct: pct(uniquePrompts.size, promptRows.length),
      submissions_in_repeated_prompt_groups: repeatedPromptSubmissions,
      repeated_group_share_pct: pct(
        repeatedPromptSubmissions,
        promptRows.length,
      ),
      excess_exact_prompt_submissions: excessExactPromptSubmissions,
      excess_exact_prompt_share_pct: pct(
        excessExactPromptSubmissions,
        promptRows.length,
      ),
      top_prompt_share_of_exact_excess_pct: pct(
        topPromptExcess,
        excessExactPromptSubmissions,
      ),
      top_10_prompts_share_of_exact_excess_pct: pct(
        topTenPromptExcess,
        excessExactPromptSubmissions,
      ),
      minimal_prompt_count: minimalPrompts,
      minimal_prompt_share_pct: pct(minimalPrompts, promptRows.length),
      obviously_invalid_count: obviouslyInvalidPrompts,
      obviously_invalid_share_pct: pct(
        obviouslyInvalidPrompts,
        promptRows.length,
      ),
    },
    cache: {
      strict_eligible_submissions: strictWindowEligible.length,
      strict_coverage_of_prompt_submissions_pct: pct(
        strictWindowEligible.length,
        promptRows.length,
      ),
      strict_eligible_users: new Set(
        strictWindowEligible.map(({ row }) => row.user_uuid),
      ).size,
      strict_global_prior_success_hits: safeGlobalHits,
      strict_global_hit_rate_pct: pct(
        safeGlobalHits,
        strictWindowEligible.length,
      ),
      strict_same_user_prior_success_hits: safeSameUserHits,
      strict_same_user_hit_rate_pct: pct(
        safeSameUserHits,
        strictWindowEligible.length,
      ),
      strict_hit_users: strictHitUsers.size,
      strict_top_user_share_of_hits_pct: pct(
        strictTopUserHits,
        safeGlobalHits,
      ),
      strict_hits_excluding_top_user: safeGlobalHits - strictTopUserHits,
      prompt_only_eligible_submissions: operationalWindowEligible.length,
      prompt_only_global_prior_success_hits: promptOnlyGlobalHits,
      prompt_only_global_hit_upper_bound_pct: pct(
        promptOnlyGlobalHits,
        operationalWindowEligible.length,
      ),
      prompt_only_same_user_prior_success_hits: promptOnlySameUserHits,
      prompt_only_same_user_hit_upper_bound_pct: pct(
        promptOnlySameUserHits,
        operationalWindowEligible.length,
      ),
      prompt_only_cross_user_only_hits: promptOnlyCrossUserHits,
      prompt_only_cross_user_only_rate_pct: pct(
        promptOnlyCrossUserHits,
        operationalWindowEligible.length,
      ),
      free_trial_prompt_only_global_hits: freeTrialPromptOnlyGlobalHits,
      operational_same_user_duplicate_within_10m:
        operationalDuplicateTenMinuteHits,
      operational_same_user_duplicate_within_10m_rate_pct: pct(
        operationalDuplicateTenMinuteHits,
        operationalWindowEligible.length,
      ),
      operational_same_user_duplicate_within_24h:
        operationalDuplicateDayHits,
      operational_same_user_duplicate_within_24h_rate_pct: pct(
        operationalDuplicateDayHits,
        operationalWindowEligible.length,
      ),
      lexical_near_match_candidates: lexicalNearHits,
      lexical_near_match_candidate_rate_pct: pct(
        lexicalNearHits,
        strictWindowEligible.length,
      ),
      note:
        "Global and lexical metrics are opportunity estimates only; there is no public/consent flag for cross-user reuse.",
    },
  };
}

const fullStart = Math.min(...logical.map((row) => Date.parse(row.created_at)));
const windows = [
  analyzeWindow("all_history", fullStart),
  analyzeWindow("last_90_days", lastTimestamp - 90 * 24 * 60 * 60 * 1000),
  analyzeWindow("last_30_days", lastTimestamp - 30 * 24 * 60 * 60 * 1000),
];

const userFirstGeneration = new Map();
for (const row of logical) {
  const timestamp = Date.parse(row.created_at);
  const previousFirst = userFirstGeneration.get(row.user_uuid);
  if (previousFirst === undefined || timestamp < previousFirst) {
    userFirstGeneration.set(row.user_uuid, timestamp);
  }
}

const matureCutoff = lastTimestamp - 14 * 24 * 60 * 60 * 1000;
const matureUsers = [...userFirstGeneration.entries()].filter(
  ([userUuid, firstGeneration]) =>
    firstGeneration <= matureCutoff &&
    (paidAt.get(userUuid) === undefined || paidAt.get(userUuid) >= firstGeneration),
);
const conversionRows = matureUsers.map(([userUuid, firstGeneration]) => {
  const firstPaid = paidAt.get(userUuid);
  const convertedWithin14Days =
    firstPaid !== undefined &&
    firstPaid >= firstGeneration &&
    firstPaid <= firstGeneration + 14 * 24 * 60 * 60 * 1000;
  const firstWindowRows = logical.filter(
    (row) =>
      row.user_uuid === userUuid &&
      Date.parse(row.created_at) >= firstGeneration &&
      Date.parse(row.created_at) <=
        firstGeneration + 14 * 24 * 60 * 60 * 1000,
  );
  const seenPrompts = new Set();
  let repeatedWithin14Days = false;
  for (const row of firstWindowRows) {
    const prompt = normalizedPrompt(promptFrom(row));
    if (!prompt) continue;
    if (seenPrompts.has(prompt)) repeatedWithin14Days = true;
    seenPrompts.add(prompt);
  }
  return {
    repeated: repeatedWithin14Days,
    convertedWithin14Days,
  };
});

const conversionByRepeat = {};
for (const repeated of [false, true]) {
  const segment = conversionRows.filter((row) => row.repeated === repeated);
  const converted = segment.filter((row) => row.convertedWithin14Days).length;
  conversionByRepeat[repeated ? "has_exact_repeat" : "no_exact_repeat"] = {
    users: segment.length,
    converted_within_14d: converted,
    conversion_rate_pct: pct(converted, segment.length),
  };
}

const output = {
  generated_at: new Date().toISOString(),
  privacy:
    "Only aggregate metrics are written. Raw prompts, user identifiers, emails, image URLs, and provider payloads are excluded.",
  definitions: {
    logical_submission:
      "A batch is collapsed to one user submission; a single-image task remains one submission.",
    exact_prompt:
      "NFKC + lowercase + punctuation/whitespace normalization, then exact equality.",
    strict_cache_key:
      "Normalized prompt + mode + requested model + aspect ratio + image size; text-to-image, non-batch, and records with complete request_params only.",
    lexical_near_candidate:
      "A prior successful prompt with the same generation settings and character 2/3-gram Jaccard >= 0.85. This is not semantic equivalence.",
    free_or_trial:
      "No paid order existed at the generation timestamp.",
    conversion_14d:
      "Paid order within 14 days after the user's first image-generation submission; only users with a full 14-day observation window.",
  },
  coverage: {
    task_rows: tasks.length,
    logical_submissions: logical.length,
    users_with_generation: userFirstGeneration.size,
    paid_orders: paidOrders.length,
    first_generation_at: new Date(fullStart).toISOString(),
    last_generation_at: new Date(lastTimestamp).toISOString(),
  },
  windows,
  conversion: {
    observation_window_days: 14,
    mature_generating_users: conversionRows.length,
    converted_within_14d: conversionRows.filter(
      (row) => row.convertedWithin14Days,
    ).length,
    conversion_rate_pct: pct(
      conversionRows.filter((row) => row.convertedWithin14Days).length,
      conversionRows.length,
    ),
    by_exact_repeat_behavior: conversionByRepeat,
    warning:
      "This is observational correlation, not proof that repeated prompts cause conversion.",
  },
  unavailable_metrics: [
    "Download/acceptance rate: no ImageDownloaded or ResultAccepted event is currently emitted.",
    "Provider cost in USD: image_generations stores credits_used and latency-like cost_time, not provider invoice cost.",
    "Cross-user reuse consent: image_generations has no is_public/reuse_allowed field.",
  ],
};

const outputPath = path.resolve(
  process.cwd(),
  "artifacts/prompt-cache-opportunity-2026-07-31.json",
);
fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, `${JSON.stringify(output, null, 2)}\n`);
console.log(
  JSON.stringify({
    outputPath,
    coverage: output.coverage,
    windows: output.windows,
    conversion: output.conversion,
  }),
);
