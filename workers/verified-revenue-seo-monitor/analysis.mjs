function num(value) { return Number.isFinite(Number(value)) ? Number(value) : 0; }
function text(value) { return String(value ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim(); }
function money(value) { const n = num(value); return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: n >= 1000 ? 0 : 2 }).format(n); }
function compact(value) { const n = num(value); if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`; if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`; return String(Math.round(n)); }

const NEED_WORDS = /generator|editor|converter|builder|maker|finder|tracker|monitor|remover|enhancer|upscaler|compressor|transcri|caption|invoice|resume|video|image|photo|pdf|seo|email|scraper|download|analytics|automation|short|design|tool/i;

function host(url) { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } }
function domainType(item) { const domain = host(item.website); const stem = domain.split(".")[0].replace(/[-_]/g, " "); return NEED_WORDS.test(`${stem} ${item.name}`) ? "需求词/半需求词域名" : "品牌域名"; }
function chineseDescription(item) {
  const value = `${item.name} ${item.description} ${item.category}`.toLowerCase();
  if (/video|short|caption/.test(value)) return "视频生成、剪辑或短视频内容工具";
  if (/image|photo|design|creative/.test(value)) return "图片生成、编辑或设计工具";
  if (/seo|keyword|search/.test(value)) return "SEO、关键词或搜索增长工具";
  if (/invoice|finance|revenue|payment/.test(value)) return "财务、收款或经营数据工具";
  if (/email|marketing|social|lead/.test(value)) return "营销、获客或社交内容工具";
  if (/automation|workflow|agent/.test(value)) return "自动化、工作流或Agent工具";
  if (/resume|job|career/.test(value)) return "求职、简历或职业效率工具";
  return item.description || `${item.category || "SaaS"} 产品`;
}

export function normalizeTrust(item) {
  return { id: `trustmrr:${item.slug}`, source: "TrustMRR", sourceUrl: item.url, name: item.name, website: item.website, description: text(item.description), category: item.category, provider: item.paymentProvider || "未披露", mrr: num(item.revenue?.mrr), revenue30d: num(item.revenue?.last30Days), totalRevenue: num(item.revenue?.total), growth: num(item.growthMRR30d || item.growth30d), customers: num(item.customers || item.activeSubscriptions), searchImpressions: num(item.googleSearchImpressionsLast30Days), visitors: num(item.visitorsLast30Days), verified: true, listedAt: Date.parse(item.firstListedForSaleAt || item.foundedDate || 0) || 0, isMobileApp: Boolean(item.isMobileApp) };
}

export function normalizeShow(item) {
  return { id: `showmrr:${item.slug}`, source: "ShowMRR", sourceUrl: `https://showmrr.com/startup/${item.slug}`, name: item.name, website: item.websiteUrl, description: text(item.tagline || item.description), category: item.category, provider: "未披露", mrr: num(item.currentMrrCents) / 100, revenue30d: 0, totalRevenue: 0, growth: num(item.mrrGrowthPct), customers: num(item.customerCount), searchImpressions: 0, visitors: 0, verified: Boolean(item.isVerified), listedAt: Date.parse(item.createdAt || 0) || 0, isMobileApp: false };
}

export function selectOpportunities(items, previous = {}, { baseline = false, maxItems = 30 } = {}) {
  const unique = new Map();
  for (const item of items) {
    if (!item.website || item.isMobileApp || !item.verified) continue;
    const key = host(item.website) || item.id;
    const old = unique.get(key);
    if (!old || item.mrr + item.revenue30d > old.mrr + old.revenue30d) unique.set(key, item);
  }
  return [...unique.values()].map((item) => {
    const prior = previous[item.id];
    const mrrDelta = prior ? item.mrr - num(prior.mrr) : 0;
    const newListing = !prior && !baseline;
    const type = domainType(item);
    const seoEvidence = item.searchImpressions > 0;
    const score = Math.log10(item.mrr + item.revenue30d + 10) * 25 + Math.log10(item.searchImpressions + 10) * 16 + Math.max(0, item.growth) * 0.8 + Math.max(0, mrrDelta) * 0.05 + (type.startsWith("需求词") ? 16 : 0) + (newListing ? 18 : 0);
    return { ...item, mrrDelta, newListing, domainType: type, seoEvidence, score, chineseDescription: chineseDescription(item) };
  }).filter((item) => baseline ? item.mrr >= 100 || item.revenue30d >= 300 || item.searchImpressions >= 1000 : item.newListing || item.mrrDelta >= 100 || item.growth >= 10 || item.searchImpressions >= 1000)
    .sort((a, b) => b.score - a.score).slice(0, maxItems);
}

function idea(item) {
  const domain = host(item.website);
  if (item.seoEvidence) return `它已公开连接 Google Search 数据，近30天展示 ${compact(item.searchImpressions)}。优先反查 ${domain} 的Top Pages和Top Keywords，复制其“功能页＋场景页＋模板页”结构。`;
  if (item.domainType.startsWith("需求词")) return `域名本身带需求含义。先查“${item.name}”及域名核心词的搜索量，再验证 [核心功能] online / free / for [行业]（在线/免费/适用于某行业）。`;
  return `先查品牌词“${item.name}”、${item.name} alternative（替代品）及其核心功能词；重点判断收入来自SEO、社媒还是存量用户，不能只凭收入榜认定SEO。`;
}
function block(item, index) {
  const metrics = [`MRR **${money(item.mrr)}**`, item.revenue30d ? `近30天收入 **${money(item.revenue30d)}**` : "", item.growth ? `增长 **${item.growth.toFixed(1)}%**` : "", item.customers ? `客户/订阅 ${compact(item.customers)}` : ""].filter(Boolean).join("｜");
  return `**${index}. [${item.name}](${item.website})**｜[收入证据](${item.sourceUrl})${item.newListing ? "｜新发现" : ""}${item.mrrDelta > 0 ? `｜MRR +${money(item.mrrDelta)}` : ""}\n做什么：${item.chineseDescription}${item.description && item.description !== item.chineseDescription ? `；官方简介：${item.description}` : ""}\n收入：${metrics}｜支付方 ${item.provider}｜来源 ${item.source}\nSEO判断：${item.domainType}${item.searchImpressions ? `｜Google展示 ${compact(item.searchImpressions)}` : "｜暂未披露搜索数据"}\n你能学：${idea(item)}`;
}
function card(title, intro, blocks, color = "purple") { return { msg_type: "interactive", card: { config: { wide_screen_mode: true }, header: { template: color, title: { tag: "plain_text", content: title } }, elements: [{ tag: "markdown", content: intro }, ...blocks.map((content) => ({ tag: "markdown", content }))] } }; }

export function buildPayloads(items, meta = {}) {
  const date = new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", dateStyle: "long", timeStyle: "short" }).format(meta.now ?? new Date());
  const intro = `**${date}**｜扫描 ${meta.scanned ?? 0} 条公开收入记录，筛出 ${items.length} 个网页产品。\n口径：TrustMRR / ShowMRR 的公开验证指标；**不是**把 Stripe/Creem 结账页引荐流量当收入。${meta.baseline ? " 首次运行先建立收入基线。" : ""}`;
  if (!items.length) return [card("SEO小站收入监控｜今日无新增强信号", `${intro}\n\n✅ 机器人运行正常，榜单请求成功。`, [], "grey")];
  const result = [];
  for (let i = 0; i < items.length; i += 8) result.push(card(`已验证收入的SEO小站（${i / 8 + 1}/${Math.ceil(items.length / 8)}）`, i === 0 ? intro : `续上：第 ${i + 1}–${Math.min(i + 8, items.length)} 个。`, items.slice(i, i + 8).map((item, j) => block(item, i + j + 1))));
  return result;
}

export function emptyState() { return { version: 1, baselineComplete: false, items: {}, lastRunAt: 0 }; }
