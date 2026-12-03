const AI_TERMS = [
  /\bartificial intelligence\b/i,
  /\bgenerative ai\b/i,
  /\bagentic ai\b/i,
  /\bai[- ]powered\b/i,
  /\bai (?:agent|agents|platform|tool|tools|generator|assistant|model|models|software|startup|app|video|image|music|voice|search|automation)\b/i,
  /\blarge language model\b/i,
  /\bmachine learning\b/i,
  /\bllm(?:s)?\b/i,
  /\btext[- ]to[- ](?:image|video|speech|music)\b/i,
  /\bimage[- ]to[- ]video\b/i,
  /\bcomputer vision\b/i,
  /\bdeep learning\b/i,
];

const EXCLUDED_HOSTS = [
  "abnewswire.com", "einpresswire.com", "einnews.com", "accessnewswire.com", "accesswire.com",
  "globenewswire.com", "prnewswire.com", "openpr.com", "barchart.com", "yahoo.com",
  "facebook.com", "linkedin.com", "twitter.com", "x.com", "youtube.com", "youtu.be",
  "instagram.com", "tiktok.com", "google.com", "apple.com", "microsoft.com", "amazon.com",
  "wikipedia.org", "rackcdn.com", "cloudfront.net",
];

const CATEGORY_RULES = [
  ["AI视频", /video generator|text.to.video|image.to.video|video creation|video editing|avatar video|digital human/i],
  ["AI图片", /image generator|text.to.image|image editing|photo editor|product photo|virtual try.on|background remov/i],
  ["AI音频", /music generator|voice clon|text.to.speech|speech.to.text|audio generator|dubbing/i],
  ["AI电商", /e.?commerce|shopify|amazon seller|product listing|product photography|advertising creative|ugc ad/i],
  ["AI室内设计", /interior design|home design|floor plan|virtual staging|architecture/i],
  ["AI Agent", /agentic|ai agent|agent platform|agent orchestration|multi.agent/i],
  ["AI开发工具", /developer|coding|documentation|api|knowledge base|workflow|automation/i],
  ["企业AI", /enterprise|business|customer service|sales|marketing|compliance|analytics/i],
];

export function decodeHtml(value = "") {
  return String(value)
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)));
}

export function stripHtml(value = "") {
  return decodeHtml(String(value).replace(/<script\b[\s\S]*?<\/script>/gi, " ").replace(/<style\b[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ").trim();
}

export function getMeta(html, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [
    new RegExp(`<meta[^>]+(?:name|property)=["']${escaped}["'][^>]+content=["']([^"']*)["'][^>]*>`, "i"),
    new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:name|property)=["']${escaped}["'][^>]*>`, "i"),
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match) return decodeHtml(match[1]).trim();
  }
  return "";
}

export function normalizeUrl(value, base) {
  try {
    const url = new URL(decodeHtml(value), base);
    if (!/^https?:$/.test(url.protocol)) return null;
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_|ref$|source$|fbclid$|gclid$)/i.test(key)) url.searchParams.delete(key);
    }
    return url.toString();
  } catch {
    return null;
  }
}

export function domainOf(value) {
  try { return new URL(value).hostname.toLowerCase().replace(/^www\./, ""); } catch { return ""; }
}

export function parseIndex(html, source) {
  const found = new Map();
  const anchor = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  for (const match of html.matchAll(anchor)) {
    const url = normalizeUrl(match[1], source.indexUrl);
    if (!url || !source.articlePattern.test(url)) continue;
    const title = stripHtml(match[2]);
    if (!title || /continue reading|read more|image|permalink/i.test(title)) continue;
    const start = Math.max(0, (match.index ?? 0) - 120);
    const end = Math.min(html.length, (match.index ?? 0) + match[0].length + 700);
    const description = stripHtml(html.slice(start, end));
    if (!found.has(url) || title.length > found.get(url).title.length) found.set(url, { url, title, description, source: source.name });
  }
  return [...found.values()].slice(0, source.maxArticles ?? 50);
}

export function parseArticle(html, article) {
  const h1 = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i);
  const title = stripHtml(h1?.[1] || getMeta(html, "og:title") || article.title);
  const description = getMeta(html, "description") || getMeta(html, "og:description");
  const published = getMeta(html, "article:published_time") || html.match(/"datePublished"\s*:\s*"([^"]+)"/i)?.[1] || "";
  return { ...article, title, description, published, text: stripHtml(html).slice(0, 40000), html };
}

export function isAiRelated({ title = "", description = "", text = "" }) {
  const head = `${title} ${description}`;
  if (AI_TERMS.some((rule) => rule.test(head))) return true;
  let hits = 0;
  for (const rule of AI_TERMS) if (rule.test(text)) hits += 1;
  const aiTokens = (text.match(/\bAI\b/g) || []).length;
  return hits >= 2 || aiTokens >= 4;
}

function excludedDomain(domain, sourceDomain) {
  return !domain || domain === sourceDomain || domain.endsWith(`.${sourceDomain}`) || EXCLUDED_HOSTS.some((host) => domain === host || domain.endsWith(`.${host}`));
}

export function extractTargetLinks(article) {
  const sourceDomain = domainOf(article.url);
  const candidates = new Map();
  const anchor = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  for (const match of article.html.matchAll(anchor)) {
    const url = normalizeUrl(match[1], article.url);
    if (!url) continue;
    const domain = domainOf(url);
    if (excludedDomain(domain, sourceDomain)) continue;
    const anchorText = stripHtml(match[2]);
    const start = Math.max(0, (match.index ?? 0) - 260);
    const end = Math.min(article.html.length, (match.index ?? 0) + match[0].length + 260);
    const context = stripHtml(article.html.slice(start, end));
    let score = 1;
    if (/website|official|for more information|learn more|available at|visit us/i.test(context)) score += 10;
    if (/about (?:the )?(?:company|platform|product)|media contact/i.test(context)) score += 6;
    if (anchorText.includes(domain) || /^https?:\/\//i.test(anchorText)) score += 5;
    if (/according to|report|research|source:/i.test(context)) score -= 5;
    if (/\.pdf(?:$|\?)/i.test(url)) score -= 8;
    const previous = candidates.get(domain);
    const item = { domain, url, anchorText, context, score };
    if (!previous || score > previous.score) candidates.set(domain, item);
  }
  return [...candidates.values()].sort((a, b) => b.score - a.score).slice(0, 5);
}

export function categoryFor(text = "") {
  for (const [category, rule] of CATEGORY_RULES) if (rule.test(text)) return category;
  return "其他AI";
}

export function fallbackInsight(item) {
  const descriptions = {
    "AI视频": "用AI生成或编辑视频，可能涉及文生视频、图生视频、数字人或营销视频。",
    "AI图片": "用AI生成或编辑图片，可能涉及商品图、照片处理、设计素材或视觉内容。",
    "AI音频": "用AI生成或处理音乐、语音、配音或音频内容。",
    "AI电商": "面向电商卖家，用AI制作商品内容、广告素材或提升商品运营效率。",
    "AI室内设计": "用AI辅助室内设计、户型规划、空间渲染或虚拟布置。",
    "AI Agent": "提供AI智能体、任务编排或自动执行工作流能力。",
    "AI开发工具": "面向开发者或企业知识工作，用AI处理代码、文档、API或自动化流程。",
    "企业AI": "面向企业业务场景，用AI改善营销、客服、分析、合规或运营。",
    "其他AI": "这是一个在付费新闻稿中主动推广的AI相关产品或服务。",
  };
  const inspirations = {
    "AI视频": "检查它切入的是模型词、效果词还是行业工作流，并观察是否存在可做SEO的功能内页。",
    "AI图片": "重点拆解它解决的具体图片场景、批量能力以及对应的需求词。",
    "AI电商": "重点看它服务哪类卖家、输入是什么、最终交付商品图还是广告视频。",
    "AI室内设计": "关注是否按房间、职业、地产或家具场景切出高付费页面。",
    "AI Agent": "观察它是否把复杂Agent包装成用户可以直接搜索的单一任务。",
    "AI开发工具": "从它的API、文档和自动化任务中寻找已有搜索量的工具词。",
    "AI音频": "先验证搜索量和付费意愿，再判断是否值得进入音频方向。",
    "企业AI": "找出它具体替代了哪项人工工作，以及客户愿意为哪个结果付费。",
    "其他AI": "继续检查域名年龄、Google趋势、核心关键词和是否在多个媒体同步买稿。",
  };
  return { summary: descriptions[item.category], inspiration: inspirations[item.category] };
}

function safeText(value = "", max = 500) {
  return String(value).replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

export function buildFeishuPayloads(items, meta) {
  if (!items.length) {
    return [{ msg_type: "interactive", card: { header: { title: { tag: "plain_text", content: "AI付费发稿反查｜今日无新增" }, template: "grey" }, elements: [{ tag: "div", text: { tag: "lark_md", content: `机器人运行正常。已扫描 **${meta.articleCount ?? 0}** 篇最新稿件、${meta.sourceCount ?? 0} 个媒体源，没有发现新的AI产品网站。` } }] } }];
  }
  const payloads = [];
  for (let start = 0; start < items.length; start += 8) {
    const batch = items.slice(start, start + 8);
    const content = batch.map((item, index) => {
      const sourceLinks = item.articles.slice(0, 3).map((article) => `[${article.source}](${article.url})`).join("、");
      return `**${start + index + 1}. [${safeText(item.name, 80)}](${item.url})**\n` +
        `类型：${item.category}｜目标域名：\`${item.domain}\`\n` +
        `它做什么：${safeText(item.summary, 260)}\n` +
        `为什么值得看：它正在付费媒体发布新稿；本轮发现 ${item.articles.length} 篇。\n` +
        `对你的启发：${safeText(item.inspiration, 280)}\n` +
        `来源：${sourceLinks}`;
    }).join("\n\n---\n\n");
    payloads.push({ msg_type: "interactive", card: { header: { title: { tag: "plain_text", content: `AI付费发稿新站（${Math.floor(start / 8) + 1}/${Math.ceil(items.length / 8)}）` }, template: "purple" }, elements: [{ tag: "div", text: { tag: "lark_md", content } }, { tag: "note", elements: [{ tag: "plain_text", content: `扫描 ${meta.articleCount ?? 0} 篇｜AI稿件 ${meta.aiArticleCount ?? 0} 篇｜发现 ${items.length} 个AI站｜${meta.generatedAt.toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" })}` }] }] } });
  }
  return payloads;
}

export function mergeDiscoveries(items) {
  const grouped = new Map();
  for (const item of items) {
    const previous = grouped.get(item.domain);
    if (!previous) grouped.set(item.domain, { ...item, articles: [item.article] });
    else if (!previous.articles.some((article) => article.url === item.article.url)) previous.articles.push(item.article);
  }
  return [...grouped.values()];
}
