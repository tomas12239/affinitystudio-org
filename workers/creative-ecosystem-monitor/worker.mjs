import {
  buildFeishuPayloads,
  createEmptyState,
  normalizeCivitai,
  normalizeComfy,
  selectCivitai,
  selectComfy,
} from "./analysis.mjs";

const STATE_KEY = "creative-ecosystem-monitor-state-v1";
const CIVITAI_API = "https://civitai.com/api/v1/models";
const COMFY_API = "https://api.comfy.org/nodes";
const COMFY_PAGES_PER_DAY = 24;

const CIVITAI_LISTS = [
  { label: "最新", sort: "Newest" },
  { label: "下载日榜", sort: "Most Downloaded", period: "Day" },
  { label: "评分日榜", sort: "Highest Rated", period: "Day" },
  { label: "下载周榜", sort: "Most Downloaded", period: "Week" },
  { label: "工作流最新", sort: "Newest", types: "Workflows" },
  { label: "工作流下载日榜", sort: "Most Downloaded", period: "Day", types: "Workflows" },
];

function headers() {
  return { Accept: "application/json", "User-Agent": "SeedImagine-Creative-Ecosystem-Monitor/1.0" };
}

async function fetchJson(url, fetchImpl = fetch) {
  let lastError;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetchImpl(url, { headers: headers() });
      if (!response.ok) throw new Error(`${url} request failed: ${response.status}`);
      return await response.json();
    } catch (error) {
      lastError = error;
      if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 800));
    }
  }
  throw lastError;
}

function mergeWithSources(pages) {
  const merged = new Map();
  for (const { label, items } of pages) {
    for (const item of items ?? []) {
      const existing = merged.get(String(item.id));
      if (existing) existing.sources.push(label);
      else merged.set(String(item.id), { raw: item, sources: [label] });
    }
  }
  return [...merged.values()];
}

async function fetchCivitai(fetchImpl) {
  const pages = await Promise.all(CIVITAI_LISTS.map(async (spec) => {
    const url = new URL(CIVITAI_API);
    url.searchParams.set("limit", "100");
    url.searchParams.set("sort", spec.sort);
    url.searchParams.set("nsfw", "false");
    if (spec.period) url.searchParams.set("period", spec.period);
    if (spec.types) url.searchParams.set("types", spec.types);
    const response = await fetchJson(url.toString(), fetchImpl);
    return { label: spec.label, items: response.items ?? [] };
  }));
  return mergeWithSources(pages);
}

async function fetchComfyPage(params, fetchImpl) {
  const url = new URL(COMFY_API);
  url.searchParams.set("limit", "100");
  url.searchParams.set("latest", "true");
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, String(value));
  return fetchJson(url.toString(), fetchImpl);
}

async function fetchComfy(state, now, fetchImpl) {
  const since = new Date(Math.max(state.lastRunAt || 0, now.getTime() - 3 * 86_400_000)).toISOString();
  const first = await fetchComfyPage({ page: 1 }, fetchImpl);
  const totalPages = Math.max(1, Number(first.totalPages) || 1);
  const rollingPages = Array.from({ length: Math.min(COMFY_PAGES_PER_DAY, totalPages) }, (_, offset) => ((state.comfyCursor - 1 + offset) % totalPages) + 1);
  const requests = [
    fetchComfyPage({ page: 1, timestamp: since }, fetchImpl),
    fetchComfyPage({ page: 1, sort: "github_stars;desc" }, fetchImpl),
    ...rollingPages.filter((page) => page !== 1).map((page) => fetchComfyPage({ page }, fetchImpl)),
  ];
  const pages = [first, ...(await Promise.all(requests))];
  state.comfyCursor = (rollingPages.at(-1) % totalPages) + 1;
  return { items: [...new Map(pages.flatMap((page) => page.nodes ?? []).map((item) => [item.id, item])).values()], totalPages };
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
  const response = await fetchImpl(webhookUrl, { method: "POST", headers: { "content-type": "application/json; charset=utf-8" }, body: JSON.stringify(payload) });
  const body = await response.text();
  if (!response.ok) throw new Error(`Feishu webhook failed: ${response.status} ${body.slice(0, 300)}`);
  const result = JSON.parse(body);
  if ((result.code ?? result.StatusCode ?? 0) !== 0) throw new Error(`Feishu rejected payload: ${body.slice(0, 300)}`);
  return result;
}

export async function runMonitor(env, { fetchImpl = fetch, now = new Date(), push = true } = {}) {
  const state = await loadState(env);
  const baseline = !state.baselineComplete;
  const nowMs = now.getTime();
  const [civitaiRaw, comfyResult] = await Promise.all([fetchCivitai(fetchImpl), fetchComfy(state, now, fetchImpl)]);
  const civitai = civitaiRaw.map(({ raw, sources }) => normalizeCivitai(raw, nowMs, sources));
  const comfy = comfyResult.items.map((item) => normalizeComfy(item, nowMs));
  const selectedCivitai = selectCivitai(civitai, state.civitai, { baseline, nowMs });
  const selectedComfy = selectComfy(comfy, state.comfy, { baseline, nowMs });
  const payloads = buildFeishuPayloads(selectedCivitai, selectedComfy, { generatedAt: now, baseline, civitaiCount: civitai.length, comfyCount: comfy.length });
  if (push) for (const payload of payloads) await sendToFeishu(env.FEISHU_WEBHOOK_URL, payload, fetchImpl);
  for (const item of civitai) state.civitai[item.id] = item;
  for (const item of comfy) state.comfy[item.id] = item;
  state.baselineComplete = true;
  state.lastRunAt = nowMs;
  state.lastSelectedCivitai = selectedCivitai.map((item) => item.id);
  state.lastSelectedComfy = selectedComfy.map((item) => item.id);
  state.comfyTotalPages = comfyResult.totalPages;
  await saveState(env, state);
  return { baseline, civitaiCount: civitai.length, comfyCount: comfy.length, selectedCivitai: selectedCivitai.length, selectedComfy: selectedComfy.length, comfyCursor: state.comfyCursor, comfyTotalPages: comfyResult.totalPages, payloads: payloads.length };
}

function authorized(request, env) {
  return Boolean(env.MANUAL_TRIGGER_TOKEN) && request.headers.get("authorization") === `Bearer ${env.MANUAL_TRIGGER_TOKEN}`;
}

export default {
  async scheduled(_controller, env, ctx) { ctx.waitUntil(runMonitor(env)); },
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/health") return Response.json({ ok: true, service: "creative-ecosystem-monitor", schedule: "daily 06:35 Asia/Shanghai" });
    if (!authorized(request, env)) return new Response("Not found", { status: 404 });
    try {
      if (request.method === "POST" && url.pathname === "/run") return Response.json({ ok: true, ...(await runMonitor(env, { push: url.searchParams.get("push") !== "0" })) });
      if (request.method === "GET" && url.pathname === "/status") {
        const state = await loadState(env);
        return Response.json({ ok: true, baselineComplete: state.baselineComplete, civitaiStored: Object.keys(state.civitai).length, comfyStored: Object.keys(state.comfy).length, comfyCursor: state.comfyCursor, comfyTotalPages: state.comfyTotalPages, lastRunAt: state.lastRunAt || null, lastSelectedCivitai: state.lastSelectedCivitai ?? [], lastSelectedComfy: state.lastSelectedComfy ?? [] });
      }
    } catch (error) {
      return Response.json({ ok: false, error: error instanceof Error ? error.message : String(error) }, { status: 502 });
    }
    return new Response("Not found", { status: 404 });
  },
};
