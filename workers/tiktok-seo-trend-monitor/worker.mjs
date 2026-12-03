import {
  SEED_TOPICS,
  buildFeishuPayloads,
  createEmptyState,
  mergeSignals,
  parseGoogleSuggest,
  parseGoogleTrendsRss,
  parseTikTokHashtagItems,
  selectOpportunities,
} from "./analysis.mjs";

const STATE_KEY = "tiktok-seo-trend-monitor-state-v1";
const COUNTRIES = ["US", "GB", "JP", "KR"];
const PERIODS = [7, 30];

async function fetchJson(url, fetchImpl = fetch, headers = {}) {
  const response = await fetchImpl(url, { headers: { accept: "application/json", "user-agent": "SeedImagine-TikTok-SEO-Trend-Monitor/1.0", ...headers } });
  if (!response.ok) throw new Error(`${url} failed: ${response.status}`);
  return response.json();
}

async function fetchText(url, fetchImpl = fetch, headers = {}) {
  const response = await fetchImpl(url, { headers: { accept: "text/html,application/xml,text/xml,*/*", "user-agent": "Mozilla/5.0 SeedImagine-TikTok-SEO-Trend-Monitor/1.0", ...headers } });
  if (!response.ok) throw new Error(`${url} failed: ${response.status}`);
  return response.text();
}

async function fetchTikTokCreativeCenter(fetchImpl) {
  const jobs = [];
  for (const country of COUNTRIES) {
    for (const period of PERIODS) {
      const url = new URL("https://ads.tiktok.com/creative_radar_api/v1/popular_trend/hashtag/list");
      url.searchParams.set("page", "1");
      url.searchParams.set("limit", "50");
      url.searchParams.set("period", String(period));
      url.searchParams.set("country_code", country);
      url.searchParams.set("filter_by", "0");
      url.searchParams.set("sort_by", "popular");
      jobs.push(
        fetchJson(url, fetchImpl, { referer: "https://ads.tiktok.com/business/creativecenter/inspiration/popular/hashtag/pc/en" })
          .then((body) => parseTikTokHashtagItems(body, { country, period }))
      );
    }
  }
  const settled = await Promise.allSettled(jobs);
  return settled.filter((item) => item.status === "fulfilled").flatMap((item) => item.value);
}

async function fetchSuggestSeeds(fetchImpl) {
  const jobs = SEED_TOPICS.flatMap((seed) => {
    const variants = [seed, `${seed} tiktok`, `${seed} online`, `${seed} trend`, `${seed} template`];
    return variants.map(async (query) => {
      const url = new URL("https://suggestqueries.google.com/complete/search");
      url.searchParams.set("client", "firefox");
      url.searchParams.set("hl", "en");
      url.searchParams.set("q", query);
      return parseGoogleSuggest(await fetchJson(url, fetchImpl), query);
    });
  });
  const settled = await Promise.allSettled(jobs);
  return settled.filter((item) => item.status === "fulfilled").flatMap((item) => item.value);
}

async function fetchGoogleTrends(fetchImpl) {
  const geos = ["US", "GB", "JP"];
  const settled = await Promise.allSettled(geos.map(async (geo) => {
    const url = new URL("https://trends.google.com/trending/rss");
    url.searchParams.set("geo", geo);
    return parseGoogleTrendsRss(await fetchText(url, fetchImpl));
  }));
  return settled.filter((item) => item.status === "fulfilled").flatMap((item) => item.value);
}

async function loadState(env) {
  if (!env.TREND_STATE) return createEmptyState();
  return (await env.TREND_STATE.get(STATE_KEY, "json")) ?? createEmptyState();
}

async function saveState(env, state) {
  if (env.TREND_STATE) await env.TREND_STATE.put(STATE_KEY, JSON.stringify(state));
}

async function sendToFeishu(webhookUrl, payload, fetchImpl = fetch) {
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
  const state = await loadState(env);
  const sourceErrors = [];
  const sourceResults = await Promise.allSettled([
    fetchTikTokCreativeCenter(fetchImpl),
    fetchSuggestSeeds(fetchImpl),
    fetchGoogleTrends(fetchImpl),
  ]);
  const signals = [];
  for (const result of sourceResults) {
    if (result.status === "fulfilled") signals.push(...result.value);
    else sourceErrors.push(result.reason instanceof Error ? result.reason.message : String(result.reason));
  }
  if (!signals.length) throw new Error(`No trend signals collected: ${sourceErrors.join("; ")}`);

  const rows = mergeSignals(signals, state.topics, { nowMs: now.getTime() });
  const opportunities = selectOpportunities(rows, { limit: 5 });
  const payloads = buildFeishuPayloads(opportunities, {
    generatedAt: now,
    sourceSummary: `TikTok Creative Center + Google Suggest + Google Trends RSS${sourceErrors.length ? `；部分源失败 ${sourceErrors.length} 个` : ""}`,
  });
  if (push) for (const payload of payloads) await sendToFeishu(env.FEISHU_WEBHOOK_URL, payload, fetchImpl);

  for (const row of rows) {
    state.topics[row.topic] = {
      topic: row.topic,
      firstSeenAt: row.firstSeenAt,
      lastSeenAt: now.getTime(),
      score: row.score,
      sources: [...new Set(row.sources)],
      pageIdeas: row.pageIdeas,
    };
  }
  state.baselineComplete = true;
  state.lastRunAt = now.getTime();
  state.lastSelected = opportunities.map((item) => item.topic);
  state.lastErrors = sourceErrors;
  await saveState(env, state);
  return { signalCount: signals.length, topicCount: rows.length, selected: opportunities.length, payloads: payloads.length, sourceErrors };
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
    if (request.method === "GET" && url.pathname === "/health") {
      return Response.json({ ok: true, service: "tiktok-seo-trend-monitor", schedule: "daily 09:30 Asia/Shanghai", sources: ["TikTok Creative Center", "Google Suggest", "Google Trends RSS"] });
    }
    if (!authorized(request, env)) return new Response("Not found", { status: 404 });
    try {
      if (request.method === "POST" && url.pathname === "/run") {
        return Response.json({ ok: true, ...(await runMonitor(env, { push: url.searchParams.get("push") !== "0" })) });
      }
      if (request.method === "GET" && url.pathname === "/status") {
        const state = await loadState(env);
        return Response.json({ ok: true, baselineComplete: state.baselineComplete, topicCount: Object.keys(state.topics || {}).length, lastRunAt: state.lastRunAt || null, lastSelected: state.lastSelected || [], lastErrors: state.lastErrors || [] });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      try {
        if (env.FEISHU_WEBHOOK_URL) {
          await sendToFeishu(env.FEISHU_WEBHOOK_URL, {
            msg_type: "text",
            content: { text: `TikTok 热点内页雷达运行失败\\n阶段：扫描/推送\\n错误：${message.slice(0, 800)}` },
          });
        }
      } catch {}
      return Response.json({ ok: false, error: message }, { status: 502 });
    }
    return new Response("Not found", { status: 404 });
  },
};
