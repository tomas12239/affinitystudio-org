const FILTER_HINTS = [
  "filter", "effect", "face", "photo", "video", "template", "capcut",
  "ai", "trend", "ghost", "matcha", "anime", "clay",
  "ghibli", "pixar", "yearbook", "dance", "hug", "kiss", "avatar",
  "meme", "edit", "transition", "preset", "style", "challenge",
];

const SPECIFIC_TREND_HINTS = [
  "matcha", "ghost", "clay", "ghibli", "pixar", "yearbook", "barbie",
  "anime", "lego", "manga", "cyberpunk", "retro", "polaroid", "passport",
  "baby", "old age", "gender swap", "dance", "hug", "kiss", "tattoo",
  "makeup", "hair color", "avatar", "capcut template",
];

const GENERIC_TOPICS = [
  /^ai filter(?: remover| online| free| app| video| from photo| from video)?$/,
  /^tiktok ai filter(?: remover| online| free| app)?$/,
  /^remove filter from (?:photo|video)(?: online| tiktok| free)?$/,
  /^video filter remover(?: online| tiktok| free)?$/,
  /^photo filter(?: online| remover)?$/,
  /^remove (?:photo|video|image) filter(?: online| free)?$/,
  /^(?:photo|video|image) filter remover(?: online| free)?$/,
  /^remove (?:ai|tiktok|viral) filter(?: online| free)?$/,
  /^viral ai filter$/,
];

const REMOVER_OK_HINTS = [
  "matcha", "makeup", "hair color", "green screen", "beauty", "snapchat",
];

const REMOVER_WORD_RE = /\b(remove|remover|undo|reverse)\b/;

const RISK_PATTERNS = [
  /\bnude\b/i,
  /\bnsfw\b/i,
  /\bdeepfake\b/i,
  /\bcelebrity\b/i,
  /\bprivate\b/i,
  /\bwithout consent\b/i,
];

const SEED_TOPICS = [
  "ai filter",
  "tiktok ai filter",
  "matcha filter",
  "ghost face filter",
  "ai ghost face",
  "capcut template ai",
  "ai hug video",
  "ai kiss video",
  "ai dance video",
  "clay filter",
  "ghibli filter",
  "pixar filter",
  "yearbook ai",
  "photo trend filter",
];

export function slugify(value) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export function normalizeTopic(value) {
  return String(value || "")
    .replace(/^#/, "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function isRelevantTopic(topic) {
  const text = normalizeTopic(topic);
  if (!text || text.length < 3) return false;
  if (RISK_PATTERNS.some((rule) => rule.test(text))) return false;
  if (REMOVER_WORD_RE.test(text) && !isNamedRemoverTopic(text)) return false;
  return FILTER_HINTS.some((hint) => text.includes(hint));
}

export function isGenericTopic(topic) {
  const text = normalizeTopic(topic);
  return GENERIC_TOPICS.some((rule) => rule.test(text));
}

export function isSpecificTrend(topic) {
  const text = normalizeTopic(topic);
  if (isGenericTopic(text)) return false;
  return SPECIFIC_TREND_HINTS.some((hint) => text.includes(hint));
}

function shouldSuggestRemover(topic) {
  const text = normalizeTopic(topic);
  if (REMOVER_WORD_RE.test(text)) return isNamedRemoverTopic(text);
  if (!/\bfilter\b/.test(text)) return false;
  return REMOVER_OK_HINTS.some((hint) => text.includes(hint));
}

function isNamedRemoverTopic(topic) {
  const text = normalizeTopic(topic);
  if (!REMOVER_WORD_RE.test(text)) return false;
  if (isGenericTopic(text)) return false;
  return REMOVER_OK_HINTS.some((hint) => text.includes(hint))
    || SPECIFIC_TREND_HINTS.some((hint) => text.includes(hint));
}

export function candidateQueries(topic) {
  const t = normalizeTopic(topic);
  const base = t.replace(/\b(tiktok|viral|ai)\b/g, "").replace(/\s+/g, " ").trim() || t;
  const queries = new Set();
  queries.add(t);
  const hasFilter = /\bfilter\b/.test(base);
  const filterTerm = hasFilter ? base : `${base} filter`;
  queries.add(filterTerm);
  queries.add(`${filterTerm} online`);
  if (shouldSuggestRemover(t)) {
    queries.add(`remove ${filterTerm}`);
    queries.add(`${filterTerm} remover`);
  }
  queries.add(`how to do ${base} trend`);
  if (/template|capcut/.test(t)) {
    if (!/\bcapcut template\b/.test(base)) queries.add(`${base} capcut template`);
    queries.add(`${base} video template`);
  }
  return [...queries].map((item) => item.replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 7);
}

export function classifyPageIntent(query) {
  const q = normalizeTopic(query);
  if (/remove|remover|undo|reverse/.test(q)) return "滤镜去除 / 反向恢复";
  if (/template|capcut/.test(q)) return "模板页 / CapCut 玩法";
  if (/video|dance|hug|kiss/.test(q)) return "AI 视频玩法";
  if (/filter|effect|face|photo/.test(q)) return "AI 图片滤镜";
  return "TikTok 热点玩法";
}

export function buildPageIdeas(topic) {
  return candidateQueries(topic).map((query) => {
    const slug = slugify(query);
    return {
      query,
      slug: `/${slug}`,
      intent: classifyPageIntent(query),
      title: `${query.replace(/\b\w/g, (c) => c.toUpperCase())} Online`,
    };
  });
}

export function parseTikTokHashtagItems(body, sourceMeta = {}) {
  const raw = body?.data?.list || body?.data?.items || body?.list || body?.items || [];
  return raw
    .map((item, index) => {
      const name = item.hashtag_name || item.hashtagName || item.name || item.title || item.keyword || "";
      const rank = Number(item.rank || item.ranking || index + 1);
      const views = Number(item.video_views || item.views || item.view_count || item.publish_cnt || 0);
      const posts = Number(item.video_count || item.posts || item.item_count || 0);
      const trendScore = Number(item.trend_score || item.score || item.popularity || 0);
      return {
        id: `tiktok:${sourceMeta.country || "global"}:${sourceMeta.period || 7}:${normalizeTopic(name)}`,
        source: "TikTok Creative Center",
        country: sourceMeta.country || "global",
        period: sourceMeta.period || 7,
        topic: normalizeTopic(name),
        rawName: name ? `#${String(name).replace(/^#/, "")}` : "",
        rank,
        views,
        posts,
        trendScore,
      };
    })
    .filter((item) => isRelevantTopic(item.topic));
}

export function parseGoogleSuggest(body, seed) {
  const suggestions = Array.isArray(body) && Array.isArray(body[1]) ? body[1] : [];
  return suggestions
    .map((item, index) => ({
      id: `suggest:${normalizeTopic(item)}`,
      source: "Google Suggest",
      topic: normalizeTopic(item),
      rawName: item,
      rank: index + 1,
      seed,
      trendScore: Math.max(0, 30 - index * 2),
      views: 0,
      posts: 0,
    }))
    .filter((item) => isRelevantTopic(item.topic))
    .filter((item) => !REMOVER_WORD_RE.test(item.topic) || isNamedRemoverTopic(item.topic));
}

export function parseGoogleTrendsRss(xml) {
  const items = String(xml || "").match(/<item>[\s\S]*?<\/item>/g) || [];
  return items
    .map((item, index) => {
      const title = decodeXml((item.match(/<title><!\[CDATA\[([\s\S]*?)\]\]><\/title>/) || item.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || "");
      const approxTraffic = decodeXml((item.match(/<ht:approx_traffic>([\s\S]*?)<\/ht:approx_traffic>/) || [])[1] || "");
      return {
        id: `trends:${normalizeTopic(title)}`,
        source: "Google Trends RSS",
        topic: normalizeTopic(title),
        rawName: title,
        rank: index + 1,
        trendScore: Math.max(5, 60 - index * 2),
        approxTraffic,
        views: 0,
        posts: 0,
      };
    })
    .filter((item) => isRelevantTopic(item.topic));
}

function decodeXml(value) {
  return String(value)
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

export function mergeSignals(signals, previousTopics = {}, options = {}) {
  const byTopic = new Map();
  for (const signal of signals) {
    if (!signal?.topic || !isRelevantTopic(signal.topic)) continue;
    const key = normalizeTopic(signal.topic);
    const row = byTopic.get(key) || {
      topic: key,
      sources: [],
      sourceCount: 0,
      maxRank: 999,
      score: 0,
      views: 0,
      posts: 0,
      firstSeenAt: previousTopics[key]?.firstSeenAt || options.nowMs || Date.now(),
      previousSeen: Boolean(previousTopics[key]),
    };
    row.sources.push(signal.source);
    row.sourceCount = new Set(row.sources).size;
    row.maxRank = Math.min(row.maxRank, Number(signal.rank || 999));
    row.score += Number(signal.trendScore || 0) + Math.max(0, 50 - Number(signal.rank || 50));
    row.views = Math.max(row.views, Number(signal.views || 0));
    row.posts = Math.max(row.posts, Number(signal.posts || 0));
    byTopic.set(key, row);
  }
  return [...byTopic.values()]
    .map((row) => ({
      ...row,
      score: row.score
        + row.sourceCount * 25
        + (row.previousSeen ? 0 : 20)
        + (isSpecificTrend(row.topic) ? 45 : 0)
        + (row.sources.includes("TikTok Creative Center") ? 45 : 0)
        + (row.sources.includes("Google Trends RSS") ? 35 : 0)
        - (REMOVER_WORD_RE.test(row.topic) ? 55 : 0)
        - (isGenericTopic(row.topic) ? 120 : 0),
      pageIdeas: buildPageIdeas(row.topic).slice(0, 5),
    }))
    .sort((a, b) => b.score - a.score || a.maxRank - b.maxRank || a.topic.localeCompare(b.topic));
}

export function selectOpportunities(rows, options = {}) {
  const limit = options.limit ?? 5;
  const seenClusters = new Set();
  const selected = [];
  let removerCount = 0;
  for (const row of rows) {
    const sourceSet = new Set(row.sources);
    const hasStrongSource = sourceSet.has("TikTok Creative Center") || sourceSet.has("Google Trends RSS");
    const isRemover = REMOVER_WORD_RE.test(row.topic);
    if (isGenericTopic(row.topic)) continue;
    if (isRemover && !isNamedRemoverTopic(row.topic)) continue;
    if (isRemover && removerCount >= 1) continue;
    if (!hasStrongSource && row.sourceCount < 2 && !(isSpecificTrend(row.topic) && row.score >= 140)) continue;
    if (!isSpecificTrend(row.topic) && row.score < 105) continue;
    if (row.previousSeen && row.sourceCount < 2 && row.score < 130) continue;
    const mainIntent = row.pageIdeas[0]?.intent || "其他";
    const clusterKey = row.topic
      .replace(REMOVER_WORD_RE, "")
      .replace(/\b(ai|tiktok|viral|filter|effect|online|template|trend|capcut)\b/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .split(" ")
      .slice(0, 3)
      .join(" ") || mainIntent;
    if (seenClusters.has(clusterKey)) continue;
    seenClusters.add(clusterKey);
    if (isRemover) removerCount += 1;
    selected.push(row);
    if (selected.length >= limit) break;
  }
  return selected;
}

function md(value) {
  return String(value ?? "").replace(/([\\`*_{}\[\]()#+\-.!|>])/g, "\\$1");
}

function fmt(n) {
  const value = Number(n || 0);
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1)}B`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return value ? String(value) : "—";
}

export function buildFeishuPayloads(opportunities, meta = {}) {
  const generatedAt = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(meta.generatedAt || new Date());
  const chunks = [];
  for (let i = 0; i < opportunities.length; i += 6) chunks.push(opportunities.slice(i, i + 6));
  if (!chunks.length) chunks.push([]);

  return chunks.map((group, groupIndex) => ({
    msg_type: "interactive",
    card: {
      config: { wide_screen_mode: true },
      header: {
        template: groupIndex === 0 ? "green" : "wathet",
        title: { tag: "plain_text", content: `TikTok 热点内页雷达${chunks.length > 1 ? ` ${groupIndex + 1}/${chunks.length}` : ""}` },
      },
      elements: [
        ...(groupIndex === 0 ? [{
          tag: "div",
          text: {
            tag: "lark_md",
            content: `**${generatedAt}**｜扫描源：${md(meta.sourceSummary || "TikTok/Google")}\n本次候选：${opportunities.length} 个｜目标：发现可快速做成 SEO 内页的具体 TikTok 滤镜/模板/玩法词。\n规则：泛词只做种子不推送；优先具体玩法名 + \`filter online\`、\`CapCut template\`、\`how to do ... trend\`；只有明确存在还原/去除意图时才建议 \`remover\` 页。`,
          },
        }, { tag: "hr" }] : []),
        ...(group.length ? group.flatMap((item, index) => {
          const rank = groupIndex * 6 + index + 1;
          const ideas = item.pageIdeas.map((idea) => `\`${md(idea.query)}\` → ${md(idea.slug)}（${md(idea.intent)}）`).join("\n");
          return [{
            tag: "div",
            text: {
              tag: "lark_md",
              content: `**${rank}. ${md(item.topic)}**\n**为什么值得看：** 来源 ${[...new Set(item.sources)].map(md).join(" + ")}｜综合分 ${Math.round(item.score)}｜最高排名 ${fmt(item.maxRank)}｜播放/热度 ${fmt(item.views)}\n**可以做什么内页：**\n${ideas}\n**页面动作：** 上传图片/视频或输入提示词 → 生成/去除/复刻该 TikTok 玩法 → 下载或复制模板。`,
            },
          }, { tag: "hr" }];
        }).slice(0, -1) : [{
          tag: "div",
          text: { tag: "lark_md", content: "今天没有发现达到阈值的新 TikTok 玩法词；监控正常运行。" },
        }]),
      ],
    },
  }));
}

export function createEmptyState(nowMs = Date.now()) {
  return { version: 1, topics: {}, baselineComplete: false, firstSeenAt: nowMs, lastRunAt: 0, lastSelected: [] };
}

export { SEED_TOPICS };
