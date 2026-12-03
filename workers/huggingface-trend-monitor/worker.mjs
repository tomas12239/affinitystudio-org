import {
  buildFeishuPayloads,
  createEmptyState,
  normalizeModel,
  normalizeSpace,
  selectModelCandidates,
  selectSpaceCandidates,
} from "./analysis.mjs";

const STATE_KEY = "huggingface-trend-monitor-state-v1";
const API = "https://huggingface.co/api";
const MODEL_LISTS = [
  ["createdAt", ""],
  ["trendingScore", ""],
  ["downloads", ""],
  ["trendingScore", "text-to-image"],
  ["trendingScore", "image-to-image"],
  ["trendingScore", "text-to-video"],
  ["trendingScore", "image-to-video"],
  ["trendingScore", "video-to-video"],
  ["trendingScore", "image-to-3d"],
  ["trendingScore", "image-segmentation"],
];
const SPACE_SORTS = ["createdAt", "trendingScore", "likes"];

function headers() {
  return { Accept: "application/json", "User-Agent": "SeedImagine-HuggingFace-Trend-Monitor/1.0" };
}

async function fetchJson(url, fetchImpl = fetch) {
  const response = await fetchImpl(url, { headers: headers() });
  if (!response.ok) throw new Error(`${url} request failed: ${response.status}`);
  return response.json();
}

async function fetchModelList(sort, filter, fetchImpl) {
  const url = new URL(`${API}/models`);
  url.searchParams.set("sort", sort);
  url.searchParams.set("direction", "-1");
  url.searchParams.set("limit", "100");
  url.searchParams.set("full", "true");
  if (filter) url.searchParams.set("filter", filter);
  return fetchJson(url.toString(), fetchImpl);
}

async function fetchSpaceList(sort, fetchImpl) {
  const url = new URL(`${API}/spaces`);
  url.searchParams.set("sort", sort);
  url.searchParams.set("direction", "-1");
  url.searchParams.set("limit", "100");
  url.searchParams.set("full", "true");
  return fetchJson(url.toString(), fetchImpl);
}

function uniqueById(items) {
  return [...new Map(items.filter((item) => item?.id).map((item) => [item.id, item])).values()];
}

async function enrichModels(models, fetchImpl) {
  const output = [];
  for (let index = 0; index < models.length; index += 6) {
    const group = models.slice(index, index + 6);
    const enriched = await Promise.all(group.map(async (model) => {
      try { return await fetchJson(`${API}/models/${model.id}`, fetchImpl); }
      catch { return model; }
    }));
    output.push(...enriched);
  }
  return output;
}

async function loadState(env) {
  if (!env.MONITOR_STATE) throw new Error("Missing MONITOR_STATE KV binding");
  return (await env.MONITOR_STATE.get(STATE_KEY, "json")) ?? createEmptyState();
}

async function saveState(env, state) {
  await env.MONITOR_STATE.put(STATE_KEY, JSON.stringify(state));
}

export async function sendToFeishu(webhookUrl, payload, fetchImpl = fetch) {
  if (!webhookUrl) throw new Error("Missing FEISHU_WEBHOOK_URL secret");
  const response = await fetchImpl(webhookUrl, {
    method: "POST",
    headers: { "content-type": "application/json; charset=utf-8" },
    body: JSON.stringify(payload),
  });
  const body = await response.text();
  if (!response.ok) throw new Error(`Feishu webhook failed: ${response.status} ${body.slice(0, 300)}`);
  const result = JSON.parse(body);
  if ((result.code ?? result.StatusCode ?? 0) !== 0) throw new Error(`Feishu rejected payload: ${body.slice(0, 300)}`);
  return result;
}

export async function runMonitor(env, { fetchImpl = fetch, now = new Date(), push = true } = {}) {
  const nowMs = now.getTime();
  const state = await loadState(env);
  const baseline = !state.baselineComplete;
  const [modelPages, spacePages] = await Promise.all([
    Promise.all(MODEL_LISTS.map(([sort, filter]) => fetchModelList(sort, filter, fetchImpl))),
    Promise.all(SPACE_SORTS.map((sort) => fetchSpaceList(sort, fetchImpl))),
  ]);
  let rawModels = uniqueById(modelPages.flat());
  const rawSpaces = uniqueById(spacePages.flat());
  let models = rawModels.map((model) => normalizeModel(model, nowMs));
  const spaces = rawSpaces.map((space) => normalizeSpace(space, nowMs));

  // Enrich only the strongest preliminary candidates to stay below Workers subrequest limits.
  const preliminary = selectModelCandidates(models, state.models, { baseline, nowMs, maxItems: 24 });
  const detailed = await enrichModels(preliminary, fetchImpl);
  const detailsById = new Map(detailed.map((item) => [item.id, item]));
  rawModels = rawModels.map((item) => detailsById.get(item.id) ?? item);
  models = rawModels.map((model) => normalizeModel(model, nowMs));

  const selectedModels = selectModelCandidates(models, state.models, { baseline, nowMs, maxItems: 24 });
  const selectedSpaces = selectSpaceCandidates(spaces, state.spaces, { baseline, nowMs, maxItems: 10 });
  const payloads = buildFeishuPayloads(selectedModels, selectedSpaces, {
    generatedAt: now,
    baseline,
    modelCount: models.length,
    spaceCount: spaces.length,
  });
  if (push) for (const payload of payloads) await sendToFeishu(env.FEISHU_WEBHOOK_URL, payload, fetchImpl);

  for (const model of models) state.models[model.id] = model;
  for (const space of spaces) state.spaces[space.id] = space;
  state.baselineComplete = true;
  state.lastRunAt = nowMs;
  state.lastSelectedModels = selectedModels.map((item) => item.id);
  state.lastSelectedSpaces = selectedSpaces.map((item) => item.id);
  await saveState(env, state);
  return { baseline, modelCount: models.length, spaceCount: spaces.length, selectedModels: selectedModels.length, selectedSpaces: selectedSpaces.length, payloads: payloads.length };
}

function authorized(request, env) {
  return Boolean(env.MANUAL_TRIGGER_TOKEN) && request.headers.get("authorization") === `Bearer ${env.MANUAL_TRIGGER_TOKEN}`;
}

export default {
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(runMonitor(env));
  },
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/health") return Response.json({ ok: true, service: "huggingface-trend-monitor", schedule: "daily 06:20 Asia/Shanghai" });
    if (!authorized(request, env)) return new Response("Not found", { status: 404 });
    try {
      if (request.method === "POST" && url.pathname === "/run") return Response.json({ ok: true, ...(await runMonitor(env, { push: url.searchParams.get("push") !== "0" })) });
      if (request.method === "GET" && url.pathname === "/status") {
        const state = await loadState(env);
        return Response.json({ ok: true, baselineComplete: state.baselineComplete, modelCount: Object.keys(state.models).length, spaceCount: Object.keys(state.spaces).length, lastRunAt: state.lastRunAt || null, lastSelectedModels: state.lastSelectedModels ?? [], lastSelectedSpaces: state.lastSelectedSpaces ?? [] });
      }
    } catch (error) {
      return Response.json({ ok: false, error: error instanceof Error ? error.message : String(error) }, { status: 502 });
    }
    return new Response("Not found", { status: 404 });
  },
};
