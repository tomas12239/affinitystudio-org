import { buildPayloads, emptyState, normalizeShow, normalizeTrust, selectOpportunities } from "./analysis.mjs";

const KEY = "verified-revenue-seo-monitor-v1";
async function json(url, fetchImpl = fetch) { const response = await fetchImpl(url, { headers: { Accept: "application/json", "User-Agent": "SeedImagine-Revenue-Monitor/1.0" } }); if (!response.ok) throw new Error(`${url} failed: ${response.status}`); return response.json(); }
async function fetchItems(fetchImpl) {
  const [trust, show] = await Promise.all([json("https://trustmrr.com/api/ai", fetchImpl), json("https://showmrr.com/api/startups", fetchImpl)]);
  return [...(trust.recentlyListedStartups ?? []), ...(trust.bestDeals ?? [])].map(normalizeTrust).concat((show.data ?? []).map(normalizeShow));
}
async function load(env) { if (!env.REVENUE_SEO_STATE) throw new Error("Missing REVENUE_SEO_STATE KV binding"); return (await env.REVENUE_SEO_STATE.get(KEY, "json")) ?? emptyState(); }
async function send(url, payload, fetchImpl) { const response = await fetchImpl(url, { method: "POST", headers: { "content-type": "application/json; charset=utf-8" }, body: JSON.stringify(payload) }); const body = await response.text(); if (!response.ok) throw new Error(`Feishu failed: ${response.status} ${body.slice(0, 200)}`); const result = JSON.parse(body); if ((result.code ?? result.StatusCode ?? 0) !== 0) throw new Error(`Feishu rejected: ${body.slice(0, 200)}`); }

export async function runMonitor(env, { fetchImpl = fetch, now = new Date(), push = true } = {}) {
  const state = await load(env); const baseline = !state.baselineComplete;
  const raw = await fetchItems(fetchImpl); const selected = selectOpportunities(raw, state.items, { baseline });
  const payloads = buildPayloads(selected, { now, baseline, scanned: raw.length });
  if (push) for (const payload of payloads) await send(env.FEISHU_WEBHOOK_URL, payload, fetchImpl);
  for (const item of raw) state.items[item.id] = item;
  state.baselineComplete = true; state.lastRunAt = now.getTime(); state.lastSelected = selected.map((item) => item.id);
  await env.REVENUE_SEO_STATE.put(KEY, JSON.stringify(state));
  return { baseline, scanned: raw.length, selected: selected.length, payloads: payloads.length };
}

function auth(request, env) { return Boolean(env.MANUAL_TRIGGER_TOKEN) && request.headers.get("authorization") === `Bearer ${env.MANUAL_TRIGGER_TOKEN}`; }
export default { async scheduled(_controller, env, ctx) { ctx.waitUntil(runMonitor(env)); }, async fetch(request, env) { const url = new URL(request.url); if (request.method === "GET" && url.pathname === "/health") return Response.json({ ok: true, service: "verified-revenue-seo-monitor", schedule: "daily 07:05 Asia/Shanghai" }); if (!auth(request, env)) return new Response("Not found", { status: 404 }); try { if (request.method === "POST" && url.pathname === "/run") return Response.json({ ok: true, ...(await runMonitor(env, { push: url.searchParams.get("push") !== "0" })) }); if (request.method === "GET" && url.pathname === "/status") { const state = await load(env); return Response.json({ ok: true, baselineComplete: state.baselineComplete, tracked: Object.keys(state.items).length, lastRunAt: state.lastRunAt || null, lastSelected: state.lastSelected ?? [] }); } } catch (error) { return Response.json({ ok: false, error: error instanceof Error ? error.message : String(error) }, { status: 502 }); } return new Response("Not found", { status: 404 }); } };
