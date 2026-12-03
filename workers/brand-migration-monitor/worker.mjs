import {
  buildFeishuPayloads, createEmptyState, dedupeInventory, detectInventoryRenames, detectMigration,
  eventFingerprint, mergeSourceInventories, parseHomepage, parseNavtools, parseToolify,
} from "./analysis.mjs";

const STATE_KEY = "brand-migration-monitor-state-v1";
const BATCH_SIZE = 35;
const SOURCE_REFRESH_MS = 20 * 60 * 60 * 1000;
const SOURCE_URLS = [
  "https://navtools.ai/best-ai-tools",
  "https://navtools.ai/best-ai-tools/visit-growth",
  "https://www.toolify.ai/zh/Best-AI-Tools-Category",
  "https://www.toolify.ai/zh/Best-AI-Tools-Category/Top-AI-image-generation-editing-Tools",
  "https://www.toolify.ai/zh/Best-AI-Tools-Category/Top-AI-video-animation-Tools",
];

function timeoutSignal(ms = 18000) {
  const controller = new AbortController();
  setTimeout(() => controller.abort("timeout"), ms);
  return controller.signal;
}

async function fetchText(url, fetchImpl = fetch, headers = {}) {
  const response = await fetchImpl(url, { headers: { Accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.7", "User-Agent": "SeedImagine-Brand-Migration-Monitor/1.0", ...headers }, redirect: "follow", signal: timeoutSignal() });
  if (!response.ok) throw new Error(`${url} returned ${response.status}`);
  return { text: await response.text(), response };
}

async function fetchToolify(sourceUrl, fetchImpl = fetch) {
  const source = new URL(sourceUrl);
  const paths = [source.pathname, source.pathname.replace(/^\/zh(?=\/)/, "")];
  const candidates = [...new Set(paths.flatMap((path) => [
    `https://r.jina.ai/http://${source.host}${path}`,
    `https://r.jina.ai/https://${source.host}${path}`,
  ]))];
  let lastError = "reader returned no tool rows";
  for (const candidate of candidates) {
    try {
      const { text } = await fetchText(candidate, fetchImpl, { Accept: "text/plain" });
      const items = parseToolify(text, sourceUrl);
      if (items.length) return items;
      lastError = text.includes("Just a moment") ? "Toolify challenge page" : `no rows in ${text.length} bytes`;
    } catch (error) { lastError = error instanceof Error ? error.message : String(error); }
  }
  throw new Error(lastError);
}

async function loadState(env, nowMs = Date.now()) {
  if (!env.MONITOR_STATE) throw new Error("Missing MONITOR_STATE KV binding");
  return (await env.MONITOR_STATE.get(STATE_KEY, "json")) ?? createEmptyState(nowMs);
}

async function saveState(env, state) { await env.MONITOR_STATE.put(STATE_KEY, JSON.stringify(state)); }

export async function refreshSources(env, { fetchImpl = fetch, now = new Date(), force = false } = {}) {
  const state = await loadState(env, now.getTime());
  if (!force && state.inventory.length && now.getTime() - state.lastSourceRefreshAt < SOURCE_REFRESH_MS) return { state, refreshed: false, errors: state.sourceErrors ?? [] };
  const groups = [];
  const errors = [];
  for (const sourceUrl of SOURCE_URLS) {
    try {
      if (sourceUrl.includes("navtools.ai")) {
        const { text } = await fetchText(sourceUrl, fetchImpl);
        groups.push(parseNavtools(text, sourceUrl));
      } else {
        // Toolify blocks simple server-side requests. Try the free text reader with both
        // canonical schemes and the equivalent non-localized path before declaring failure.
        groups.push(await fetchToolify(sourceUrl, fetchImpl));
      }
    } catch (error) {
      errors.push({ sourceUrl, error: error instanceof Error ? error.message : String(error) });
      // Keep the last known rows for this source so a temporary block cannot erase brands.
      groups.push(state.inventory.filter((item) => (item.sources ?? []).includes(sourceUrl)));
    }
  }
  const rawCount = groups.reduce((sum, group) => sum + group.length, 0);
  const inventory = mergeSourceInventories(groups);
  const inventoryEvents = state.inventory.length ? detectInventoryRenames(state.inventory, inventory, now.getTime()) : [];
  state.inventory = dedupeInventory(inventory);
  state.rawCount = rawCount;
  state.sourceCount = SOURCE_URLS.length;
  state.lastSourceRefreshAt = now.getTime();
  state.sourceErrors = errors;
  state.events.push(...inventoryEvents);
  state.cursor = state.inventory.length ? state.cursor % state.inventory.length : 0;
  await saveState(env, state);
  return { state, refreshed: true, errors };
}

async function inspectBrand(brand, fetchImpl, nowMs) {
  const { text, response } = await fetchText(brand.url, fetchImpl);
  return parseHomepage(text, { requestedUrl: brand.url, finalUrl: response.url, status: response.status, observedAt: nowMs });
}

export async function scan(env, { fetchImpl = fetch, now = new Date(), refresh = false, batchSize = BATCH_SIZE } = {}) {
  let { state, errors: sourceErrors } = await refreshSources(env, { fetchImpl, now, force: refresh });
  const resolvable = state.inventory.filter((item) => item.url && item.domain);
  if (!resolvable.length) {
    state.lastScanAt = now.getTime();
    await saveState(env, state);
    return { state, scanned: 0, failed: 0, sourceErrors, baseline: !state.baselineComplete };
  }
  const count = Math.min(Math.max(1, batchSize), BATCH_SIZE, resolvable.length);
  const selected = Array.from({ length: count }, (_, offset) => resolvable[(state.cursor + offset) % resolvable.length]);
  let scanned = 0;
  let failed = 0;
  for (let start = 0; start < selected.length; start += 7) {
    const chunk = selected.slice(start, start + 7);
    const results = await Promise.allSettled(chunk.map((brand) => inspectBrand(brand, fetchImpl, now.getTime())));
    results.forEach((result, index) => {
      const brand = chunk[index];
      if (result.status === "rejected") { failed += 1; return; }
      scanned += 1;
      const previous = state.snapshots[brand.domain];
      const events = detectMigration(previous, result.value, brand);
      state.events.push(...events);
      state.snapshots[brand.domain] = result.value;
    });
  }
  state.cursor = (state.cursor + count) % resolvable.length;
  state.lastScanAt = now.getTime();
  state.lastBatch = { scanned, failed, at: now.getTime() };
  await saveState(env, state);
  return { state, scanned, failed, sourceErrors, baseline: !state.baselineComplete };
}

export async function sendToFeishu(webhookUrl, payload, fetchImpl = fetch) {
  if (!webhookUrl) throw new Error("Missing FEISHU_WEBHOOK_URL secret");
  const response = await fetchImpl(webhookUrl, { method: "POST", headers: { "content-type": "application/json; charset=utf-8" }, body: JSON.stringify(payload) });
  const body = await response.text();
  if (!response.ok) throw new Error(`Feishu webhook failed: ${response.status} ${body.slice(0, 300)}`);
  const parsed = JSON.parse(body);
  if ((parsed.code ?? parsed.StatusCode ?? 0) !== 0) throw new Error(`Feishu rejected payload: ${body.slice(0, 300)}`);
  return parsed;
}

export async function report(env, { fetchImpl = fetch, now = new Date(), push = true, refresh = true } = {}) {
  const result = await scan(env, { fetchImpl, now, refresh });
  const state = result.state;
  const cutoff = now.getTime() - 8 * 24 * 60 * 60 * 1000;
  const unique = [];
  const seen = new Set();
  for (const event of state.events.filter((item) => item.detectedAt >= cutoff).sort((a, b) => b.score - a.score || b.detectedAt - a.detectedAt)) {
    const fingerprint = eventFingerprint(event);
    if (seen.has(fingerprint) || state.sentFingerprints[fingerprint]) continue;
    seen.add(fingerprint);
    unique.push(event);
  }
  const meta = {
    generatedAt: now, baseline: !state.baselineComplete, sourceCount: state.sourceCount, rawCount: state.rawCount,
    inventoryCount: state.inventory.length, resolvedCount: state.inventory.filter((item) => item.url).length,
    snapshotCount: Object.keys(state.snapshots).length, scanned: result.scanned, failed: result.failed, sourceErrorCount: result.sourceErrors?.length ?? 0,
  };
  const payloads = buildFeishuPayloads(unique, meta);
  if (push) for (const payload of payloads) await sendToFeishu(env.FEISHU_WEBHOOK_URL, payload, fetchImpl);
  if (push) for (const event of unique) state.sentFingerprints[eventFingerprint(event)] = now.getTime();
  state.sentFingerprints = Object.fromEntries(Object.entries(state.sentFingerprints).filter(([, at]) => at >= now.getTime() - 120 * 24 * 60 * 60 * 1000));
  state.events = state.events.filter((event) => event.detectedAt >= cutoff);
  state.baselineComplete = true;
  state.lastReportedAt = now.getTime();
  await saveState(env, state);
  return { inventoryCount: meta.inventoryCount, resolvedCount: meta.resolvedCount, rawCount: meta.rawCount, snapshots: meta.snapshotCount, scanned: result.scanned, failed: result.failed, selected: unique.length, payloads: payloads.length, sourceErrors: result.sourceErrors };
}

function authorized(request, env) {
  return Boolean(env.MANUAL_TRIGGER_TOKEN) && request.headers.get("authorization") === `Bearer ${env.MANUAL_TRIGGER_TOKEN}`;
}

export default {
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(report(env));
  },
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/health") return Response.json({ ok: true, service: "brand-migration-monitor", scans: "daily", report: "06:20 Asia/Shanghai", sources: SOURCE_URLS.length });
    if (!authorized(request, env)) return new Response("Not found", { status: 404 });
    try {
      if (request.method === "POST" && url.pathname === "/scan") return Response.json({ ok: true, ...(await scan(env, { refresh: url.searchParams.get("refresh") === "1" })) });
      if (request.method === "POST" && url.pathname === "/report") return Response.json({ ok: true, ...(await report(env, { push: url.searchParams.get("push") !== "0", refresh: url.searchParams.get("refresh") !== "0" })) });
      if (request.method === "GET" && url.pathname === "/status") {
        const state = await loadState(env);
        return Response.json({ ok: true, inventoryCount: state.inventory.length, resolvedCount: state.inventory.filter((item) => item.url).length, snapshots: Object.keys(state.snapshots).length, cursor: state.cursor, baselineComplete: state.baselineComplete, lastSourceRefreshAt: state.lastSourceRefreshAt, lastScanAt: state.lastScanAt, lastReportedAt: state.lastReportedAt, sourceErrors: state.sourceErrors ?? [] });
      }
    } catch (error) {
      return Response.json({ ok: false, error: error instanceof Error ? error.message : String(error) }, { status: 502 });
    }
    return new Response("Not found", { status: 404 });
  },
};
