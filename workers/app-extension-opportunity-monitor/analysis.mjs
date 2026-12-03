function num(value) { return Number.isFinite(Number(value)) ? Number(value) : 0; }
function time(value) { const parsed = Date.parse(value ?? ""); return Number.isFinite(parsed) ? parsed : 0; }
function clean(value) { return String(value ?? "").replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim(); }
function compact(value) { const n = num(value); if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M`; if (n >= 1e3) return `${(n / 1e3).toFixed(n >= 1e5 ? 0 : 1)}K`; return String(Math.round(n)); }
function decodeBase64Json(value) { const bytes = Uint8Array.from(atob(value), (char) => char.charCodeAt(0)); return JSON.parse(new TextDecoder().decode(bytes)); }

const OPPORTUNITY_WORDS = /ai|photo|image|video|design|editor|scan|pdf|note|write|translate|language|learn|study|resume|meeting|record|transcri|product|shop|seller|business|marketing|social|caption|avatar|interior|home|music|voice|fitness|health|finance|budget|planner|calendar|productiv|document|file|remove|enhanc|generator/i;

export function normalizeApple(entry, { country, feed, rank, details = {}, nowMs = Date.now() }) {
  return {
    id: String(entry.id ?? details.trackId),
    name: entry.name ?? details.trackName ?? "未知应用",
    developer: entry.artistName ?? details.artistName ?? "未知",
    url: entry.url ?? details.trackViewUrl ?? "",
    genres: (entry.genres ?? []).map((item) => typeof item === "string" ? item : item.name).filter(Boolean),
    country,
    feed,
    rank,
    rating: num(details.averageUserRating),
    ratingCount: num(details.userRatingCount),
    releaseDate: time(details.releaseDate),
    description: clean(details.description).slice(0, 180),
    seenAt: nowMs,
  };
}

export function aggregateApple(listings, previous = {}, { baseline = false, maxItems = 24 } = {}) {
  const groups = new Map();
  for (const item of listings) {
    const group = groups.get(item.id) ?? { ...item, charts: [], countries: new Set(), bestRank: 999, rankClimb: 0, newCharts: 0, previousRatingCount: 0 };
    const key = `${item.country}:${item.feed}:${item.id}`;
    const old = previous[key];
    group.charts.push({ country: item.country, feed: item.feed, rank: item.rank });
    group.countries.add(item.country);
    group.bestRank = Math.min(group.bestRank, item.rank);
    if (old) group.rankClimb = Math.max(group.rankClimb, old.rank - item.rank);
    else if (!baseline) group.newCharts += 1;
    group.previousRatingCount = Math.max(group.previousRatingCount, num(old?.ratingCount));
    if (item.ratingCount > group.ratingCount) Object.assign(group, item);
    groups.set(item.id, group);
  }
  return [...groups.values()].map((item) => {
    const countryCount = item.countries.size;
    const ratingDelta = Math.max(0, item.ratingCount - item.previousRatingCount);
    const opportunity = OPPORTUNITY_WORDS.test(`${item.name} ${item.genres.join(" ")} ${item.description}`);
    let score = Math.max(0, 110 - item.bestRank) + countryCount * 12 + Math.max(0, item.rankClimb) * 3 + item.newCharts * 14 + Math.min(35, Math.log10(ratingDelta + 1) * 12) + (opportunity ? 28 : 0);
    return { ...item, countries: [...item.countries], countryCount, ratingDelta, opportunity, score };
  }).filter((item) => baseline ? item.opportunity && (item.bestRank <= 50 || item.countryCount >= 2) : item.opportunity && (item.rankClimb >= 8 || item.newCharts > 0 || item.ratingDelta >= 50))
    .sort((a, b) => b.score - a.score || a.bestRank - b.bestRank).slice(0, maxItems);
}

export function parseChromeSearch(html, keyword, nowMs = Date.now()) {
  const blocks = html.split('<div class="Cb7Kte"').slice(1);
  const items = [];
  for (const rawBlock of blocks) {
    const block = rawBlock.slice(0, rawBlock.indexOf('<div class="Cb7Kte"') >= 0 ? rawBlock.indexOf('<div class="Cb7Kte"') : undefined);
    const id = block.match(/data-item-id="([a-p]{32})"/)?.[1];
    const path = block.match(/href="\.\/detail\/([^"?#]+\/[a-p]{32})"/)?.[1];
    const name = clean(block.match(/<h2[^>]*class="CiI2if"[^>]*>([\s\S]*?)<\/h2>/)?.[1]);
    if (!id || !name) continue;
    const rating = num(block.match(/aria-label="Average rating ([0-9.]+) out of 5 stars/)?.[1]);
    const description = clean(block.match(/<p class="g3IrHd"[^>]*>([\s\S]*?)<\/p>/)?.[1]).slice(0, 180);
    let users = 0;
    let publishedAt = 0;
    const encoded = block.match(/jslog="147884; metadata:([^;]+);/)?.[1];
    if (encoded) {
      try {
        const metadata = decodeBase64Json(encoded);
        publishedAt = num(metadata?.[0]?.[4]?.[0]) * 1000;
        users = Math.round(num(metadata?.[0]?.[4]?.[1]) / 1000);
      } catch {}
    }
    items.push({ id, name, description, rating, users, publishedAt, keyword, url: `https://chromewebstore.google.com/detail/${path ?? id}`, seenAt: nowMs });
  }
  return items;
}

export function aggregateChrome(items, previous = {}, { baseline = false, maxItems = 24 } = {}) {
  const groups = new Map();
  for (const item of items) {
    const existing = groups.get(item.id);
    if (existing) existing.keywords.push(item.keyword);
    else groups.set(item.id, { ...item, keywords: [item.keyword] });
  }
  return [...groups.values()].map((item) => {
    const old = previous[item.id];
    const userDelta = old ? Math.max(0, item.users - num(old.users)) : 0;
    const relativeGrowth = old?.users > 0 ? userDelta / old.users : 0;
    const newListing = !old && !baseline;
    const opportunity = OPPORTUNITY_WORDS.test(`${item.name} ${item.description} ${item.keywords.join(" ")}`);
    let score = Math.min(55, Math.log10(item.users + 1) * 10) + Math.min(55, Math.log10(userDelta + 1) * 18) + Math.min(30, relativeGrowth * 100) + item.keywords.length * 4 + (newListing ? 20 : 0);
    return { ...item, keywords: [...new Set(item.keywords)], userDelta, relativeGrowth, newListing, opportunity, score };
  }).filter((item) => baseline ? item.opportunity && item.users >= 10_000 : item.opportunity && (item.userDelta >= 500 || item.relativeGrowth >= 0.05 || (item.newListing && item.users >= 5_000)))
    .sort((a, b) => b.score - a.score || b.userDelta - a.userDelta).slice(0, maxItems);
}

function appIdea(item) { const root = item.genres.slice(0, 2).join(" / ") || "应用功能"; return `先查“${item.name} online / web / alternative”和核心功能词；若SERP只有App下载页、没有可直接使用的网页工具，就把${root}能力做成免安装网页端。`; }
function extensionIdea(item) { return `它验证了浏览器内的“${item.keywords.slice(0, 3).join(" / ")}”需求。可以把核心能力做成独立网页工具，并验证“${item.name} online / alternative”与功能词。`; }

function appBlock(item, index) { return `**${index}. [${item.name}](${item.url})**${item.rankClimb ? `｜最高升 ${item.rankClimb} 名` : ""}${item.newCharts ? `｜新进榜 ${item.newCharts}` : ""}\n做什么：${item.description || `${item.genres.join("、")}类移动应用`}\n信号：最高排名 **#${item.bestRank}**｜覆盖 ${item.countries.join("/").toUpperCase()}｜评分 ${item.rating || "暂无"}（${compact(item.ratingCount)}条${item.ratingDelta ? `，新增+${compact(item.ratingDelta)}` : ""}）\n你能做：${appIdea(item)}`; }
function extensionBlock(item, index) { return `**${index}. [${item.name}](${item.url})**${item.userDelta ? `｜用户+${compact(item.userDelta)}` : ""}${item.newListing ? "｜新发现" : ""}\n做什么：${item.description || "Chrome插件，公开简介缺失"}\n信号：公开用户 **${compact(item.users)}**｜评分 ${item.rating || "暂无"}｜命中 ${item.keywords.slice(0, 4).join(" / ")}\n你能做：${extensionIdea(item)}`; }
function card(title, color, intro, blocks) { return { msg_type: "interactive", card: { config: { wide_screen_mode: true }, header: { template: color, title: { tag: "plain_text", content: title } }, elements: [{ tag: "markdown", content: intro }, ...blocks.map((content) => ({ tag: "markdown", content }))] } }; }

export function buildFeishuPayloads(apps, extensions, meta = {}) {
  const generated = new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", dateStyle: "long", timeStyle: "short" }).format(meta.generatedAt ?? new Date());
  const note = meta.baseline ? "首次运行：建立排名和用户数基线；明天开始显示升榜与用户增量。" : "App Store是榜单/评价牵引，不是下载量；Chrome用户数为商店公开值的快照差。";
  const intro = `**${generated}**\n${note}\nApp Store扫描 ${meta.appListingCount ?? 0} 个榜单位置，筛出 ${apps.length} 个；Chrome扫描 ${meta.extensionCount ?? 0} 个插件，筛出 ${extensions.length} 个。`;
  if (!apps.length && !extensions.length) return [card("App＋Chrome机会监控｜今日无强信号", "grey", `${intro}\n\n✅ 机器人运行正常。`, [])];
  const payloads = [];
  for (let i = 0; i < apps.length; i += 8) payloads.push(card(`App Store 网页迁移机会（${i / 8 + 1}/${Math.ceil(apps.length / 8)}）`, "blue", i === 0 ? intro : `续上：本组 ${i + 1}–${Math.min(i + 8, apps.length)}。`, apps.slice(i, i + 8).map((item, offset) => appBlock(item, i + offset + 1))));
  for (let i = 0; i < extensions.length; i += 8) payloads.push(card(`Chrome 插件增长机会（${i / 8 + 1}/${Math.ceil(extensions.length / 8)}）`, "orange", i === 0 ? "每天对相同搜索结果保存公开用户数快照，寻找用户增速快、但可以迁移成网页工具的能力。" : `续上：本组 ${i + 1}–${Math.min(i + 8, extensions.length)}。`, extensions.slice(i, i + 8).map((item, offset) => extensionBlock(item, i + offset + 1))));
  return payloads;
}

export function createEmptyState() { return { version: 1, appleListings: {}, chrome: {}, baselineComplete: false, lastRunAt: 0 }; }
