import {
  buildFeishuPayloads, categoryFor, domainOf, extractTargetLinks, fallbackInsight,
  getMeta, isAiRelated, mergeDiscoveries, parseArticle, parseIndex, stripHtml,
} from "./analysis.mjs";

const STATE_KEY = "ai-pr-discovery-monitor-state-v1";
const SOURCES = [
  { name: "ABNewswire", indexUrl: "https://www.abnewswire.com/pressreleases/", articlePattern: /abnewswire\.com\/pressreleases\/.+_\d+\.html$/i, maxArticles: 35 },
  { name: "EIN Presswire", indexUrl: "https://www.einpresswire.com/all-press-releases", articlePattern: /einpresswire\.com\/article\/\d+\//i, maxArticles: 45 },
  { name: "ACCESS Newswire", indexUrl: "https://www.accessnewswire.com/newsroom", articlePattern: /accessnewswire\.com\/newsroom\/en\/.+-\d+$/i, maxArticles: 35 },
];

function createState() {
  return { seenArticles: {}, sentFingerprints: {}, lastScanAt: null, lastReportAt: null };
}

function timeoutSignal(ms = 18000) {
  const controller = new AbortController();
  setTimeout(() => controller.abort("timeout"), ms);
  return controller.signal;
}

async function fetchText(url, fetchImpl = fetch) {
  const response = await fetchImpl(url, { headers: { Accept: "text/html,application/xhtml+xml", "User-Agent": "SeedImagine-AI-PR-Discovery-Monitor/1.0" }, redirect: "follow", signal: timeoutSignal() });
  if (!response.ok) throw new Error(`${url} returned ${response.status}`);
  return { text: await response.text(), finalUrl: response.url };
}

async function loadState(env) {
  if (!env.MONITOR_STATE) throw new Error("Missing MONITOR_STATE KV binding");
  return (await env.MONITOR_STATE.get(STATE_KEY, "json")) ?? createState();
}

async function saveState(env, state) {
  await env.MONITOR_STATE.put(STATE_KEY, JSON.stringify(state));
}

function pruneState(state, nowMs) {
  const articleCutoff = nowMs - 45 * 24 * 60 * 60 * 1000;
  const sentCutoff = nowMs - 180 * 24 * 60 * 60 * 1000;
  state.seenArticles = Object.fromEntries(Object.entries(state.seenArticles).filter(([, at]) => at >= articleCutoff));
  state.sentFingerprints = Object.fromEntries(Object.entries(state.sentFingerprints).filter(([, at]) => at >= sentCutoff));
}

async function summarizeWithAi(env, item) {
  const fallback = fallbackInsight(item);
  if (!env.AI) return fallback;
  try {
    const result = await env.AI.run("@cf/meta/llama-3.1-8b-instruct", { messages: [
      { role: "system", content: "你是SEO产品研究员。只输出JSON，不要Markdown。用简洁中文解释AI产品。" },
      { role: "user", content: `请根据以下信息输出 {"summary":"用一句中文具体说明产品给谁用、输入什么、得到什么结果","inspiration":"用一句中文说明可研究的SEO切入口"}。网站:${item.domain}\n分类:${item.category}\n新闻标题:${item.article.title}\n新闻摘要:${item.article.description}\n官网摘要:${item.homeDescription}` },
    ], max_tokens: 300, temperature: 0.2 });
    const raw = String(result.response ?? "").replace(/^```json\s*|\s*```$/g, "").trim();
    const parsed = JSON.parse(raw);
    return { summary: String(parsed.summary || fallback.summary).slice(0, 300), inspiration: String(parsed.inspiration || fallback.inspiration).slice(0, 320) };
  } catch {
    return fallback;
  }
}

async function inspectTarget(link, article, fetchImpl) {
  try {
    const { text, finalUrl } = await fetchText(link.url, fetchImpl);
    const title = getMeta(text, "og:title") || stripHtml(text.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "") || link.domain;
    const description = getMeta(text, "description") || getMeta(text, "og:description");
    if (!isAiRelated({ title, description, text: stripHtml(text).slice(0, 18000) })) return null;
    const domain = domainOf(finalUrl) || link.domain;
    return { domain, url: new URL(finalUrl).origin, name: title.split(/[|–—]/)[0].trim().slice(0, 100) || domain, homeDescription: description.slice(0, 800), article };
  } catch {
    return null;
  }
}

async function inspectArticle(candidate, fetchImpl) {
  const { text } = await fetchText(candidate.url, fetchImpl);
  const article = parseArticle(text, candidate);
  if (!isAiRelated(article)) return { article, ai: false, discoveries: [] };
  const links = extractTargetLinks(article);
  const discoveries = [];
  for (const link of links.slice(0, 3)) {
    const target = await inspectTarget(link, article, fetchImpl);
    if (target) discoveries.push(target);
  }
  return { article, ai: true, discoveries };
}

export async function scan(env, { fetchImpl = fetch, now = new Date(), includeSeen = false } = {}) {
  const state = await loadState(env);
  const errors = [];
  const candidates = [];
  for (const source of SOURCES) {
    try {
      const { text } = await fetchText(source.indexUrl, fetchImpl);
      candidates.push(...parseIndex(text, source));
    } catch (error) {
      errors.push({ source: source.name, error: error instanceof Error ? error.message : String(error) });
    }
  }
  const unique = [...new Map(candidates.map((item) => [item.url, item])).values()]
    // The newsroom index already exposes titles/snippets. Pre-filtering here keeps
    // the daily Worker comfortably below Cloudflare's outbound subrequest limit.
    .filter((item) => isAiRelated({ title: item.title, description: item.description }));
  const selected = includeSeen ? unique : unique.filter((item) => !state.seenArticles[item.url]);
  const results = [];
  for (let start = 0; start < selected.length; start += 6) {
    const chunk = selected.slice(start, start + 6);
    const settled = await Promise.allSettled(chunk.map((item) => inspectArticle(item, fetchImpl)));
    settled.forEach((result, index) => {
      state.seenArticles[chunk[index].url] = now.getTime();
      if (result.status === "fulfilled") results.push(result.value);
      else errors.push({ source: chunk[index].source, article: chunk[index].url, error: result.reason instanceof Error ? result.reason.message : String(result.reason) });
    });
  }
  const rawDiscoveries = results.flatMap((result) => result.discoveries);
  const enriched = [];
  for (const item of rawDiscoveries) {
    const joined = `${item.article.title} ${item.article.description} ${item.homeDescription}`;
    item.category = categoryFor(joined);
    Object.assign(item, await summarizeWithAi(env, item));
    enriched.push(item);
  }
  pruneState(state, now.getTime());
  state.lastScanAt = now.getTime();
  await saveState(env, state);
  return { state, articleCount: selected.length, aiArticleCount: results.filter((item) => item.ai).length, discoveries: mergeDiscoveries(enriched), errors };
}

async function sendToFeishu(webhookUrl, payload, fetchImpl = fetch) {
  if (!webhookUrl) throw new Error("Missing FEISHU_WEBHOOK_URL secret");
  const response = await fetchImpl(webhookUrl, { method: "POST", headers: { "content-type": "application/json; charset=utf-8" }, body: JSON.stringify(payload) });
  const body = await response.text();
  if (!response.ok) throw new Error(`Feishu webhook failed: ${response.status} ${body.slice(0, 300)}`);
  const parsed = JSON.parse(body);
  if ((parsed.code ?? parsed.StatusCode ?? 0) !== 0) throw new Error(`Feishu rejected payload: ${body.slice(0, 300)}`);
  return parsed;
}

export async function report(env, { fetchImpl = fetch, now = new Date(), push = true, includeSeen = false } = {}) {
  const result = await scan(env, { fetchImpl, now, includeSeen });
  const fresh = result.discoveries.filter((item) => item.articles.some((article) => !result.state.sentFingerprints[`${item.domain}|${article.url}`]));
  const payloads = buildFeishuPayloads(fresh, { generatedAt: now, sourceCount: SOURCES.length, articleCount: result.articleCount, aiArticleCount: result.aiArticleCount });
  if (push) for (const payload of payloads) await sendToFeishu(env.FEISHU_WEBHOOK_URL, payload, fetchImpl);
  if (push) for (const item of fresh) for (const article of item.articles) result.state.sentFingerprints[`${item.domain}|${article.url}`] = now.getTime();
  result.state.lastReportAt = now.getTime();
  await saveState(env, result.state);
  return { sources: SOURCES.length, scanned: result.articleCount, aiArticles: result.aiArticleCount, discovered: result.discoveries.length, pushed: fresh.length, payloads: payloads.length, errors: result.errors };
}

function authorized(request, env) {
  const token = String(env.MANUAL_TRIGGER_TOKEN ?? "").trim();
  return Boolean(token) && request.headers.get("authorization")?.trim() === `Bearer ${token}`;
}

export default {
  async scheduled(controller, env, ctx) { ctx.waitUntil(report(env)); },
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/health") return Response.json({ ok: true, service: "ai-pr-discovery-monitor", sources: SOURCES.map((item) => item.name), schedule: "daily 06:40 Asia/Shanghai" });
    if (!authorized(request, env)) return new Response("Not found", { status: 404 });
    try {
      if (request.method === "POST" && url.pathname === "/report") return Response.json({ ok: true, ...(await report(env, { push: url.searchParams.get("push") !== "0", includeSeen: url.searchParams.get("includeSeen") === "1" })) });
      if (request.method === "GET" && url.pathname === "/status") {
        const state = await loadState(env);
        return Response.json({ ok: true, seenArticles: Object.keys(state.seenArticles).length, sent: Object.keys(state.sentFingerprints).length, lastScanAt: state.lastScanAt, lastReportAt: state.lastReportAt });
      }
    } catch (error) {
      return Response.json({ ok: false, error: error instanceof Error ? error.message : String(error) }, { status: 502 });
    }
    return new Response("Not found", { status: 404 });
  },
};
