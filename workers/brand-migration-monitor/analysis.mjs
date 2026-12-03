const ENTITY_MAP = new Map([
  ["amp", "&"], ["quot", '"'], ["apos", "'"], ["lt", "<"], ["gt", ">"], ["nbsp", " "],
]);

export function decodeHtml(value = "") {
  return String(value)
    .replace(/&#(x?[0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code.replace(/^x/i, ""), /^x/i.test(code) ? 16 : 10)))
    .replace(/&([a-z]+);/gi, (match, name) => ENTITY_MAP.get(name.toLowerCase()) ?? match);
}

export function stripTags(value = "") {
  return decodeHtml(String(value).replace(/<script\b[\s\S]*?<\/script>/gi, " ").replace(/<style\b[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ").trim();
}

export function normalizeBrand(value = "") {
  return decodeHtml(value).toLowerCase().replace(/[®™©]/g, "").replace(/\b(ai|app|official)\b/g, " ").replace(/[^a-z0-9\p{L}]+/gu, "").trim();
}

export function normalizeUrl(value = "") {
  try {
    const url = new URL(decodeHtml(value));
    ["utm_source", "utm_medium", "utm_campaign", "utm_content", "ref", "via"].forEach((key) => url.searchParams.delete(key));
    url.hash = "";
    return url.toString();
  } catch {
    return "";
  }
}

export function domainOf(value = "") {
  try { return new URL(value).hostname.toLowerCase().replace(/^www\./, ""); } catch { return ""; }
}

function validExternalUrl(url) {
  const domain = domainOf(url);
  return Boolean(domain && !domain.endsWith("navtools.ai") && !domain.endsWith("toolify.ai"));
}

export function parseNavtools(html, sourceUrl) {
  const items = [];
  const rows = String(html).match(/<tr\b[\s\S]*?<\/tr>/gi) ?? [];
  for (const row of rows) {
    const links = [...row.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>/gi)];
    const external = links.map((match) => decodeHtml(match[1])).find((href) => validExternalUrl(href));
    if (!external) continue;
    const aria = row.match(/aria-label=["']Open\s+(.+?)\s+website["']/i)?.[1];
    const toolAnchor = row.match(/<a\b[^>]*href=["']\/tool\/[^"']+["'][^>]*>([\s\S]*?)<\/a>/i)?.[1];
    const name = stripTags(aria || toolAnchor || "").replace(/\s+(website|官网)$/i, "").trim();
    if (!name) continue;
    const url = normalizeUrl(external);
    items.push({ name, url, domain: domainOf(url), source: sourceUrl, sourceKind: "navtools" });
  }
  return dedupeInventory(items);
}

const TRAFFIC_RE = /^\d+(?:\.\d+)?[KMB]$/i;
const GROWTH_RE = /^[+-]?\d+(?:\.\d+)?%$/;
const SKIP_LINES = new Set(["排名", "工具", "月访问量", "环比", "描述", "分类", "没有更多了"]);

export function parseToolify(markdown, sourceUrl) {
  const lines = String(markdown).split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const items = [];
  for (let i = 1; i < lines.length; i += 1) {
    if (!TRAFFIC_RE.test(lines[i])) continue;
    const name = lines[i - 1];
    if (!name || /^\d+$/.test(name) || TRAFFIC_RE.test(name) || GROWTH_RE.test(name) || SKIP_LINES.has(name) || name.length > 100 || /^https?:/i.test(name)) continue;
    let cursor = i + 1;
    let delta = "";
    let growth = "";
    if (/^[+-]?\d+(?:\.\d+)?[KMB]$/i.test(lines[cursor] ?? "")) delta = lines[cursor++];
    if (GROWTH_RE.test(lines[cursor] ?? "")) growth = lines[cursor++];
    const description = (lines[cursor] ?? "").slice(0, 300);
    items.push({ name, url: "", domain: "", traffic: lines[i], delta, growth, description, source: sourceUrl, sourceKind: "toolify" });
  }
  return dedupeInventory(items);
}

export function dedupeInventory(items) {
  const byKey = new Map();
  for (const raw of items) {
    const item = { ...raw, name: String(raw.name || "").trim(), url: normalizeUrl(raw.url), domain: raw.domain || domainOf(raw.url), sources: raw.sources ?? [raw.source].filter(Boolean) };
    if (!item.name) continue;
    const key = item.domain ? `domain:${item.domain}` : `name:${normalizeBrand(item.name)}`;
    if (!key.split(":")[1]) continue;
    const previous = byKey.get(key);
    if (!previous) byKey.set(key, item);
    else byKey.set(key, { ...previous, ...item, url: previous.url || item.url, domain: previous.domain || item.domain, sources: [...new Set([...(previous.sources ?? []), ...(item.sources ?? [])])] });
  }
  return [...byKey.values()];
}

export function mergeSourceInventories(groups) {
  const withDomains = dedupeInventory(groups.flat().filter((item) => item.domain));
  const domainByName = new Map(withDomains.map((item) => [normalizeBrand(item.name), item]));
  const unresolved = [];
  for (const item of groups.flat().filter((entry) => !entry.domain)) {
    const matched = domainByName.get(normalizeBrand(item.name));
    if (matched) matched.sources = [...new Set([...(matched.sources ?? []), item.source])];
    else unresolved.push(item);
  }
  return [...withDomains, ...dedupeInventory(unresolved)];
}

function meta(html, attribute, value) {
  const patterns = [
    new RegExp(`<meta\\b[^>]*${attribute}=["']${value}["'][^>]*content=["']([^"']*)["'][^>]*>`, "i"),
    new RegExp(`<meta\\b[^>]*content=["']([^"']*)["'][^>]*${attribute}=["']${value}["'][^>]*>`, "i"),
  ];
  return decodeHtml(patterns.map((pattern) => html.match(pattern)?.[1]).find(Boolean) || "").trim();
}

function linkHref(html, rel) {
  return decodeHtml(html.match(new RegExp(`<link\\b[^>]*rel=["'][^"']*${rel}[^"']*["'][^>]*href=["']([^"']+)["']`, "i"))?.[1] || "");
}

export function extractMigrationClaims(text = "") {
  const clean = stripTags(text).slice(0, 250000);
  const claims = [];
  const patterns = [
    /\b([A-Z][\w&.' -]{1,50}?)\s+(?:is now|has become|rebranded (?:as|to))\s+([A-Z][\w&.' -]{1,50})(?=[,.;:!]|\s(?:and|with|—|-))/g,
    /\b([A-Z][\w&.' -]{1,50}?)\s*\((?:formerly|previously)\s+([A-Z][\w&.' -]{1,50}?)\)/g,
  ];
  for (const [index, pattern] of patterns.entries()) {
    for (const match of clean.matchAll(pattern)) {
      const oldName = index === 0 ? match[1].trim() : match[2].trim();
      const newName = index === 0 ? match[2].trim() : match[1].trim();
      if (normalizeBrand(oldName) && normalizeBrand(newName) && normalizeBrand(oldName) !== normalizeBrand(newName)) claims.push({ oldName, newName, evidence: match[0].slice(0, 160) });
    }
  }
  return claims.slice(0, 5);
}

export function parseHomepage(html, { requestedUrl, finalUrl, status = 200, observedAt = Date.now() } = {}) {
  const source = String(html).slice(0, 800000);
  const title = stripTags(source.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] || "").slice(0, 180);
  const siteName = meta(source, "property", "og:site_name") || meta(source, "name", "application-name");
  const canonicalRaw = linkHref(source, "canonical");
  let canonical = "";
  try { if (canonicalRaw) canonical = normalizeUrl(new URL(canonicalRaw, finalUrl || requestedUrl).toString()); } catch {}
  const jsonLdNames = [];
  for (const match of source.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const data = JSON.parse(decodeHtml(match[1]));
      const nodes = Array.isArray(data) ? data : [data, ...(Array.isArray(data?.["@graph"]) ? data["@graph"] : [])];
      for (const node of nodes) if (/Organization|WebSite|SoftwareApplication/i.test(String(node?.["@type"] || "")) && node?.name) jsonLdNames.push(String(node.name).slice(0, 100));
    } catch {}
  }
  return {
    requestedUrl: normalizeUrl(requestedUrl), finalUrl: normalizeUrl(finalUrl || requestedUrl), status, observedAt,
    requestedDomain: domainOf(requestedUrl), finalDomain: domainOf(finalUrl || requestedUrl), canonical, canonicalDomain: domainOf(canonical),
    title, siteName: siteName.slice(0, 100), jsonLdNames: [...new Set(jsonLdNames)].slice(0, 5),
    claims: extractMigrationClaims(source.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1] || source),
  };
}

function changedName(before, after) {
  const a = normalizeBrand(before);
  const b = normalizeBrand(after);
  return Boolean(a && b && a !== b && !a.includes(b) && !b.includes(a));
}

export function detectMigration(previous, current, brand) {
  const events = [];
  const add = (type, score, oldValue, newValue, evidence) => events.push({ type, score, oldValue, newValue, evidence, brand: brand.name, url: brand.url, detectedAt: current.observedAt });
  if (current.finalDomain && current.requestedDomain && current.finalDomain !== current.requestedDomain) add("跨域跳转", 95, current.requestedDomain, current.finalDomain, `${current.requestedDomain} 现在跳转到 ${current.finalDomain}`);
  if (current.canonicalDomain && current.requestedDomain && current.canonicalDomain !== current.requestedDomain) add("Canonical 换域名", 85, current.requestedDomain, current.canonicalDomain, `canonical 指向 ${current.canonicalDomain}`);
  const identityCandidates = [brand.name, current.siteName, ...(current.jsonLdNames ?? []), current.finalDomain?.split(".")[0]].map(normalizeBrand).filter(Boolean);
  for (const claim of current.claims ?? []) {
    const oldName = normalizeBrand(claim.oldName);
    const newName = normalizeBrand(claim.newName);
    // Ignore unrelated footer/social text such as “X (formerly Twitter)”. At least one
    // side of the claimed rename must match the monitored site's own identity.
    if (identityCandidates.some((candidate) => candidate === oldName || candidate === newName || (candidate.length >= 4 && (candidate.includes(newName) || newName.includes(candidate))))) {
      add("页面明确宣布改名", 100, claim.oldName, claim.newName, claim.evidence);
    }
  }
  if (previous) {
    if (previous.finalDomain && current.finalDomain && previous.finalDomain !== current.finalDomain) add("落地域名变化", 100, previous.finalDomain, current.finalDomain, `上次 ${previous.finalDomain}，本次 ${current.finalDomain}`);
    if (previous.canonicalDomain && current.canonicalDomain && previous.canonicalDomain !== current.canonicalDomain) add("Canonical 变化", 90, previous.canonicalDomain, current.canonicalDomain, `canonical 从 ${previous.canonicalDomain} 变为 ${current.canonicalDomain}`);
    if (changedName(previous.siteName, current.siteName)) add("站点品牌名变化", 80, previous.siteName, current.siteName, `og:site_name 从 ${previous.siteName} 变为 ${current.siteName}`);
  }
  const byTransition = new Map();
  for (const event of events) {
    const key = `${normalizeBrand(event.oldValue)}|${normalizeBrand(event.newValue)}`;
    const previousEvent = byTransition.get(key);
    if (!previousEvent || event.score > previousEvent.score) byTransition.set(key, event);
  }
  return [...byTransition.values()];
}

export function detectInventoryRenames(previousItems, currentItems, nowMs = Date.now()) {
  const previousByDomain = new Map(previousItems.filter((item) => item.domain).map((item) => [item.domain, item]));
  const events = [];
  for (const item of currentItems) {
    const previous = previousByDomain.get(item.domain);
    if (previous && changedName(previous.name, item.name)) events.push({ type: "目录品牌名变化", score: 75, brand: item.name, oldValue: previous.name, newValue: item.name, url: item.url, evidence: `${item.domain} 在目录中的名称发生变化`, detectedAt: nowMs });
  }
  return events;
}

function md(value) { return String(value ?? "").replace(/([\\`*_{}\[\]()#+\-.!|>])/g, "\\$1"); }

function eventElement(event, index) {
  const queries = [
    `${event.oldValue} new name`, `${event.oldValue} is now ${event.newValue}`, `${event.oldValue} vs ${event.newValue}`, `${event.oldValue} alternative`,
  ];
  return { tag: "div", text: { tag: "lark_md", content: `**${index}. ${md(event.type)}｜${md(event.oldValue)} → ${md(event.newValue)}**\n**证据：** ${md(event.evidence)}\n**网站：** [${md(event.brand || event.url)}](${event.url || `https://${event.newValue}`})\n**可以做什么：** 先验证旧品牌词是否仍有搜索，再做“品牌改名说明、旧版入口、迁移教程、旧名与新名对比”内容；不要冒充官网。\n**验证词：** ${queries.map((query) => `\`${md(query)}\``).join("、")}\n**中文意思：** 新名字／现在叫什么／新旧对比／替代品` } };
}

export function buildFeishuPayloads(events, meta = {}) {
  const generatedAt = meta.generatedAt || new Date();
  const date = new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", dateStyle: "long", timeStyle: "short" }).format(generatedAt);
  const groups = [];
  for (let i = 0; i < events.length; i += 5) groups.push(events.slice(i, i + 5));
  if (!groups.length) groups.push([]);
  return groups.map((group, groupIndex) => {
    const sourceWarning = meta.sourceErrorCount ? `\n⚠️ 本轮有 ${meta.sourceErrorCount} 个目录暂时抓取失败，已保留历史数据并会自动重试。` : "";
    const summary = `**${date}**｜来源 ${meta.sourceCount ?? 0} 个｜去重前 ${meta.rawCount ?? 0} 个品牌｜去重后 ${meta.inventoryCount ?? 0} 个｜有官网 ${meta.resolvedCount ?? 0} 个\n已检查快照 ${meta.snapshotCount ?? 0} 个｜本轮成功 ${meta.scanned ?? 0} 个｜失败 ${meta.failed ?? 0} 个｜发现 ${events.length} 条迁移信号。${sourceWarning}`;
    const empty = meta.baseline
      ? "✅ 首次基线已建立。本轮没有确认的品牌迁移；机器人运行正常，后续会与今天的快照逐日比较。"
      : "✅ 今天没有检测到品牌改名、换域名或明确的迁移声明。机器人运行正常。";
    const elements = group.length ? group.flatMap((event, index) => [eventElement(event, groupIndex * 5 + index + 1), { tag: "hr" }]).slice(0, -1) : [{ tag: "div", text: { tag: "lark_md", content: empty } }];
    return {
      msg_type: "interactive",
      card: {
        config: { wide_screen_mode: true },
        header: { template: group.length ? "orange" : "green", title: { tag: "plain_text", content: `品牌改名与迁移监控${groups.length > 1 ? ` ${groupIndex + 1}/${groups.length}` : ""}` } },
        elements: groupIndex === 0 ? [{ tag: "div", text: { tag: "lark_md", content: summary } }, { tag: "hr" }, ...elements] : elements,
      },
    };
  });
}

export function eventFingerprint(event) {
  return `${event.type}|${normalizeBrand(event.oldValue)}|${normalizeBrand(event.newValue)}|${domainOf(event.url)}`;
}

export function createEmptyState(nowMs = Date.now()) {
  return { version: 1, inventory: [], snapshots: {}, events: [], sentFingerprints: {}, cursor: 0, baselineComplete: false, firstSeenAt: nowMs, lastSourceRefreshAt: 0, lastScanAt: 0, lastReportedAt: 0, rawCount: 0, sourceCount: 0 };
}
