const PLATFORM_RULES = [
  ["tiktok shop", "TikTok Shop"], ["google maps", "Google Maps"],
  ["instagram", "Instagram"], ["youtube", "YouTube"], ["tiktok", "TikTok"],
  ["linkedin", "LinkedIn"], ["amazon", "Amazon"], ["shopify", "Shopify"],
  ["etsy", "Etsy"], ["facebook", "Facebook"], ["reddit", "Reddit"],
  ["pinterest", "Pinterest"], ["google", "Google"], ["clutch", "Clutch"],
  ["indeed", "Indeed"], ["zillow", "Zillow"], ["airbnb", "Airbnb"],
];

const JOB_RULES = [
  [/(review|comment).*(analy|sentiment)|sentiment.*(review|comment)/, "评论分析", "review analyzer", "评论分析器"],
  [/(review|comment).*(export|extract|scrap|collect)|(?:export|extract|scrap|collect).*(review|comment)/, "整理公开评论并进一步总结用户反馈", "comment analyzer", "评论分析器"],
  [/(influencer|creator).*(find|search|discover)/, "查找符合条件的达人或创作者", "influencer finder", "达人查找器"],
  [/(lead|company|business).*(find|extract|scrap|search)/, "查找并整理潜在客户或企业资料", "lead finder", "客户线索查找器"],
  [/(maps|places|directory).*(scrap|extract|search)/, "查找本地商家并整理市场信息", "local business finder", "本地商家查找器"],
  [/(product).*(research|trend|find|search)/, "发现并研究商品机会", "product research", "商品研究工具"],
  [/(price).*(track|monitor|history)/, "持续追踪价格变化", "price tracker", "价格追踪器"],
  [/(job).*(find|search|aggregat|scrap)/, "聚合并筛选招聘职位", "job finder", "职位查找器"],
  [/(ad|advert).*(analy|research|library|spy|monitor)/, "研究竞品广告和素材表现", "ad analyzer", "广告分析器"],
  [/(profile|account).*(analy|audit|track|scrap|extract)/, "分析账号资料和内容表现", "profile analyzer", "账号分析器"],
  [/(hashtag|keyword).*(analy|trend|discover|scrap|extract|search)/, "分析关键词、标签及其内容热度", "hashtag analyzer", "标签分析器"],
  [/(post|reel|short|video).*(analy|track|monitor|scrap|extract)/, "研究公开内容及其互动表现", "content analyzer", "内容分析器"],
  [/(trend|viral).*(find|discover|analy|track)/, "发现正在增长的热点和内容", "trend finder", "趋势查找器"],
  [/(product|listing).*(monitor|track)/, "监控商品、库存或Listing变化", "product tracker", "商品追踪器"],
  [/(real estate|property|rental|listing|zillow).*(find|search|analy|track|scrap|extract)/, "查找并分析房源数据", "property finder", "房源查找器"],
  [/(scrap|extract|crawl|data)/, "把公开网页信息整理为结构化数据", "data extractor", "数据整理工具"],
  [/(automat|workflow)/, "自动执行重复的网页工作流", "workflow automation", "工作流自动化工具"],
];

const RISK_RULES = [
  /download(?:er|ing)?/, /without watermark/, /no watermark/, /private (?:profile|account|data)/,
  /bypass/, /captcha/, /session(?:id)? cookie/, /login cookie/, /adult/, /onlyfans/,
];

const WEAK_RULES = [
  /test actor/, /hello world/, /example actor/, /template actor/, /boilerplate/,
];

function textOf(actor) {
  return `${actor.title ?? ""} ${actor.name ?? ""} ${actor.description ?? ""}`.toLowerCase();
}

function number(value) {
  return Number.isFinite(Number(value)) ? Number(value) : 0;
}

export function compactActor(actor, seenAt) {
  const stats = actor.stats ?? {};
  return {
    id: actor.id,
    title: actor.title || actor.name || actor.id,
    name: actor.name || "",
    username: actor.username || "",
    description: actor.description || "",
    categories: actor.categories || [],
    url: actor.url || `https://apify.com/${actor.username}/${actor.name}`,
    pricingModel: actor.currentPricingInfo?.pricingModel || "UNKNOWN",
    price: extractPrice(actor.currentPricingInfo),
    totalRuns: number(stats.totalRuns),
    totalUsers: number(stats.totalUsers),
    users7: number(stats.totalUsers7Days),
    users30: number(stats.totalUsers30Days),
    users90: number(stats.totalUsers90Days),
    success30: number(stats.publicActorRunStats30Days?.SUCCEEDED),
    failed30: number(stats.publicActorRunStats30Days?.FAILED),
    bookmarks: number(stats.bookmarkCount ?? actor.bookmarkCount),
    rating: number(stats.actorReviewRating ?? actor.actorReviewRating),
    reviews: number(stats.actorReviewCount ?? actor.actorReviewCount),
    lastRunStartedAt: stats.lastRunStartedAt || null,
    seenAt,
  };
}

function extractPrice(pricing = {}) {
  if (Number.isFinite(pricing.pricePerUnitUsd)) return `$${pricing.pricePerUnitUsd}/${pricing.unitName || "unit"}`;
  const events = Object.values(pricing.pricingPerEvent?.actorChargeEvents ?? {});
  const prices = events.flatMap((event) => [event.eventPriceUsd, ...Object.values(event.eventTieredPricingUsd ?? {}).map((tier) => tier?.tieredEventPriceUsd)]).filter(Number.isFinite);
  if (prices.length) return `from $${Math.min(...prices)}/event`;
  return pricing.pricingModel === "FREE" ? "免费Actor" : pricing.pricingModel || "价格未公开";
}

export function classifyRisk(actor) {
  const text = textOf(actor);
  if (RISK_RULES.some((rule) => rule.test(text))) return "exclude";
  if (/email|phone|contact|personal data|people search/.test(text)) return "review";
  return "normal";
}

export function explainActor(actor) {
  const text = textOf(actor);
  const platform = PLATFORM_RULES.find(([needle]) => text.includes(needle))?.[1] || "目标网站";
  const job = JOB_RULES.find(([rule]) => rule.test(text));
  if (job) {
    return {
      platform,
      job: job[1],
      keyword: `${platform.toLowerCase()} ${job[2]}`,
      keywordZh: `${platform} ${job[3]}`,
      what: `这是一个围绕 ${platform} 的工具，主要用于${job[1]}。`,
      site: `可做成面向普通用户的“${platform} ${job[3]}”：免费提供单次查询，付费提供批量处理、持续监控、筛选和报告导出。`,
    };
  }
  return {
    platform,
    job: "处理一个明确的网页数据任务",
    keyword: `${actor.title || actor.name} online`,
    keywordZh: `${actor.title || actor.name} 在线工具`,
    what: `这是一个网页数据/自动化工具：${String(actor.description || actor.title || "").replace(/\s+/g, " ").slice(0, 150)}。`,
    site: "先把它的输入和输出拆成普通用户任务；如果能形成查询、分析、监控或报告，再做成独立工具站。",
  };
}

export function scoreActor(current, previous, { baseline = false } = {}) {
  const risk = classifyRisk(current);
  if (risk === "exclude" || WEAK_RULES.some((rule) => rule.test(textOf(current)))) return null;
  const deltaRuns = previous ? Math.max(0, current.totalRuns - previous.totalRuns) : 0;
  const deltaUsers = previous ? Math.max(0, current.totalUsers - previous.totalUsers) : 0;
  const runRate = current.users30 > 0 ? (current.users7 * 4) / current.users30 : current.users7 > 0 ? 4 : 0;
  const recentUse = current.users7 * 8 + current.users30 * 2 + Math.log1p(current.success30) * 4;
  const growth = Math.log1p(deltaRuns) * 12 + deltaUsers * 15 + Math.max(0, runRate - 1) * 12;
  const trust = Math.log1p(current.bookmarks) * 3 + current.reviews * 2 + (current.pricingModel !== "FREE" ? 8 : 0);
  const commercial = /(lead|marketing|sales|ecommerce|retail|shopping|product|review|price|job|real estate|advert|influencer|creator)/.test(textOf(current)) ? 14 : 0;
  const clarity = JOB_RULES.some(([rule]) => rule.test(textOf(current))) ? 12 : 0;
  const score = recentUse + growth + trust + commercial + clarity - (risk === "review" ? 20 : 0);
  const eligible = baseline
    ? current.users7 >= 3 || current.success30 >= 100 || current.bookmarks >= 20
    : deltaUsers >= 2 || deltaRuns >= 20 || (current.users7 >= 3 && runRate >= 1.6);
  if (!eligible) return null;
  return { score, deltaRuns, deltaUsers, runRate, risk, baseline };
}

function fingerprint(opportunity) {
  const explanation = opportunity.explanation;
  return `${explanation.platform}|${explanation.job}`.toLowerCase();
}

export function selectOpportunities(currentActors, previousById = {}, options = {}) {
  const baseline = options.baseline ?? false;
  const maxItems = options.maxItems ?? 30;
  const candidates = [];
  for (const actor of currentActors) {
    const signal = scoreActor(actor, previousById[actor.id], { baseline });
    if (!signal) continue;
    candidates.push({ actor, signal, explanation: explainActor(actor) });
  }
  candidates.sort((a, b) => b.signal.score - a.signal.score || b.actor.users7 - a.actor.users7 || b.actor.totalRuns - a.actor.totalRuns);
  const seen = new Set();
  const selected = [];
  for (const candidate of candidates) {
    const key = fingerprint(candidate);
    if (seen.has(key)) continue;
    seen.add(key);
    selected.push(candidate);
    if (selected.length >= maxItems) break;
  }
  return selected;
}

function fmt(value) {
  const n = number(value);
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function md(value) {
  return String(value ?? "").replace(/([\\`*_{}\[\]()#+\-.!|>])/g, "\\$1");
}

function detailElements(opportunity, index) {
  const { actor, signal, explanation } = opportunity;
  const growth = signal.baseline
    ? `近期用户：7天 ${fmt(actor.users7)}｜30天 ${fmt(actor.users30)}`
    : `本轮新增：运行 +${fmt(signal.deltaRuns)}｜用户 +${fmt(signal.deltaUsers)}｜用户加速度 ${signal.runRate.toFixed(1)}x`;
  const risk = signal.risk === "review" ? "\n⚠️ 涉及联系方式/个人数据，只适合公开或经授权数据。" : "";
  return {
    tag: "div",
    text: {
      tag: "lark_md",
      content: `**${index}. [${md(actor.title)}](${actor.url})**\n**它做什么：** ${md(explanation.what)}\n**需求信号：** ${growth}｜累计运行 ${fmt(actor.totalRuns)}｜收藏 ${fmt(actor.bookmarks)}｜${md(actor.pricingModel)} ${md(actor.price)}\n**你能做什么：** ${md(explanation.site)}\n**可验证关键词：** \`${md(explanation.keyword)}\`（${md(explanation.keywordZh)}）${risk}`,
    },
  };
}

export function buildFeishuPayloads(opportunities, meta = {}) {
  const date = new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", dateStyle: "long", timeStyle: "short" }).format(meta.generatedAt || new Date());
  const mode = meta.baseline ? "当前高潜需求（首次基线）" : "新增与加速需求";
  const payloads = [];
  const groups = [];
  for (let i = 0; i < opportunities.length; i += 6) groups.push(opportunities.slice(i, i + 6));
  if (!groups.length) groups.push([]);
  groups.forEach((group, groupIndex) => {
    const elements = group.length
      ? group.flatMap((item, index) => [detailElements(item, groupIndex * 6 + index + 1), { tag: "hr" }]).slice(0, -1)
      : [{ tag: "div", text: { tag: "lark_md", content: "今天没有达到阈值的新需求。系统仍在保存数据，弱信号不会打扰你。" } }];
    payloads.push({
      msg_type: "interactive",
      card: {
        config: { wide_screen_mode: true },
        header: { template: groupIndex === 0 ? "blue" : "wathet", title: { tag: "plain_text", content: `Apify 需求雷达｜${mode}${groups.length > 1 ? ` ${groupIndex + 1}/${groups.length}` : ""}` } },
        elements: groupIndex === 0
          ? [{ tag: "div", text: { tag: "lark_md", content: `**${date}**｜监控 ${fmt(meta.inventoryCount)} 个 Actor｜本次筛出 ${opportunities.length} 个可研究任务\n排序依据：近期真实用户、运行增量、收费信号和是否能翻译成普通用户搜索词。高风险下载/绕过类已自动排除。` } }, { tag: "hr" }, ...elements]
          : elements,
      },
    });
  });
  return payloads;
}

export function createEmptyState(nowMs = Date.now()) {
  return { version: 1, actors: {}, cursor: 0, firstSeenAt: nowMs, lastReportedAt: 0, inventoryCount: 0 };
}
