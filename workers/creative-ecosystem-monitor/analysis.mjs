function num(value) {
  return Number.isFinite(Number(value)) ? Number(value) : 0;
}

function time(value) {
  const parsed = Date.parse(value ?? "");
  return Number.isFinite(parsed) ? parsed : 0;
}

function cleanText(value, max = 180) {
  return String(value ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&[a-z]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function compact(value) {
  const valueNumber = num(value);
  if (valueNumber >= 1_000_000) return `${(valueNumber / 1_000_000).toFixed(valueNumber >= 10_000_000 ? 0 : 1)}M`;
  if (valueNumber >= 1_000) return `${(valueNumber / 1_000).toFixed(valueNumber >= 100_000 ? 0 : 1)}K`;
  return String(Math.round(valueNumber));
}

function date(value) {
  if (!value) return "未知";
  return new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value));
}

function ageDays(createdAt, nowMs) {
  return createdAt ? Math.max(0, (nowMs - createdAt) / 86_400_000) : Number.POSITIVE_INFINITY;
}

export function normalizeCivitai(raw, nowMs = Date.now(), sources = []) {
  const stats = raw.stats ?? {};
  const versions = Array.isArray(raw.modelVersions) ? raw.modelVersions : [];
  const latestPublishedAt = Math.max(0, ...versions.map((item) => time(item.publishedAt ?? item.createdAt)));
  return {
    id: String(raw.id),
    name: raw.name || `Model ${raw.id}`,
    type: raw.type || "Unknown",
    description: cleanText(raw.description),
    creator: raw.creator?.username || "未知",
    downloads: num(stats.downloadCount),
    likes: num(stats.thumbsUpCount),
    dislikes: num(stats.thumbsDownCount),
    comments: num(stats.commentCount),
    tips: num(stats.tippedAmountCount),
    tags: Array.isArray(raw.tags) ? raw.tags.slice(0, 8) : [],
    baseModels: Array.isArray(raw.baseModels) ? raw.baseModels.slice(0, 5) : [],
    supportsGeneration: Boolean(raw.supportsGeneration),
    createdAt: latestPublishedAt,
    sources: [...new Set(sources)],
    seenAt: nowMs,
  };
}

export function normalizeComfy(raw, nowMs = Date.now()) {
  return {
    id: String(raw.id),
    name: raw.name || raw.id,
    description: cleanText(raw.description),
    author: raw.author || raw.publisher?.name || "未知",
    downloads: num(raw.downloads),
    stars: num(raw.github_stars),
    rating: num(raw.rating),
    searchRanking: num(raw.search_ranking),
    repository: raw.repository || raw.publisher?.source_code_repo || "",
    category: raw.category || "",
    tags: Array.isArray(raw.tags) ? raw.tags.slice(0, 8) : [],
    version: raw.latest_version?.version || "",
    createdAt: time(raw.created_at),
    updatedAt: time(raw.latest_version?.createdAt),
    seenAt: nowMs,
  };
}

export function civitaiDelta(current, previous) {
  return {
    downloads: previous ? Math.max(0, current.downloads - num(previous.downloads)) : 0,
    likes: previous ? Math.max(0, current.likes - num(previous.likes)) : 0,
    comments: previous ? Math.max(0, current.comments - num(previous.comments)) : 0,
    tips: previous ? Math.max(0, current.tips - num(previous.tips)) : 0,
  };
}

export function comfyDelta(current, previous) {
  return {
    downloads: previous ? Math.max(0, current.downloads - num(previous.downloads)) : 0,
    stars: previous ? Math.max(0, current.stars - num(previous.stars)) : 0,
  };
}

export function selectCivitai(items, previousById = {}, { baseline = false, nowMs = Date.now(), maxItems = 24 } = {}) {
  return items
    .map((item) => {
      const delta = civitaiDelta(item, previousById[item.id]);
      const age = ageDays(item.createdAt, nowMs);
      const newItem = age <= 3;
      const onDay榜 = item.sources.some((source) => source.includes("日榜"));
      const workflow = /workflow/i.test(item.type);
      let score = (newItem ? 35 : 0) + (onDay榜 ? 35 : 0) + (workflow ? 18 : 0);
      score += Math.min(35, Math.log10(item.downloads + 1) * 7);
      score += Math.min(30, Math.log10(item.likes + 1) * 7);
      score += Math.min(45, Math.log10(delta.downloads + 1) * 14) + Math.min(35, delta.likes * 3) + Math.min(25, Math.log10(delta.tips + 1) * 8);
      return { ...item, delta, age, newItem, score };
    })
    .filter((item) => baseline ? item.newItem || item.sources.some((source) => source.includes("日榜")) : item.newItem || item.delta.downloads >= 50 || item.delta.likes >= 3 || item.delta.tips > 0)
    .sort((a, b) => b.score - a.score || b.delta.downloads - a.delta.downloads)
    .slice(0, maxItems);
}

export function selectComfy(items, previousById = {}, { baseline = false, nowMs = Date.now(), maxItems = 20 } = {}) {
  return items
    .map((item) => {
      const delta = comfyDelta(item, previousById[item.id]);
      const age = ageDays(item.createdAt, nowMs);
      const newItem = age <= 3;
      let score = (newItem ? 45 : 0) + Math.min(40, Math.log10(item.downloads + 1) * 8) + Math.min(35, Math.log10(item.stars + 1) * 9);
      score += Math.min(50, Math.log10(delta.downloads + 1) * 15) + Math.min(45, delta.stars * 4);
      return { ...item, delta, age, newItem, score };
    })
    .filter((item) => baseline ? item.newItem || item.stars >= 100 || item.downloads >= 10_000 : item.newItem || item.delta.downloads >= 20 || item.delta.stars >= 2)
    .sort((a, b) => b.score - a.score || b.delta.downloads - a.delta.downloads)
    .slice(0, maxItems);
}

function topic(item) {
  const text = `${item.name} ${item.description} ${(item.tags ?? []).join(" ")}`.toLowerCase();
  if (/video|wan|ltx|animate|motion|frame|lip.?sync/.test(text)) return "视频生成、动画或视频处理";
  if (/upscal|restore|enhanc|detail|super.?resolution/.test(text)) return "图片/视频增强与修复";
  if (/inpaint|outpaint|remove|mask|segment|background/.test(text)) return "局部重绘、抠图或背景处理";
  if (/face|portrait|character|person|avatar/.test(text)) return "人像、角色或虚拟形象";
  if (/product|commerce|fashion|cloth|try.?on/.test(text)) return "商品图、服装或电商内容";
  if (/3d|depth|mesh|pose/.test(text)) return "3D、深度图或姿态控制";
  if (/prompt|caption|tagger|text/.test(text)) return "提示词、描述或文本控制";
  if (/audio|voice|music|sound/.test(text)) return "音频、语音或音乐处理";
  return "AI图片生成、工作流或创作效率工具";
}

function civitaiIdea(item) {
  const effect = item.tags.slice(0, 3).join(" / ") || topic(item);
  if (/workflow/i.test(item.type)) return `把工作流拆成无需安装的在线效果页；先查“${item.name} workflow / online / tutorial”，以及“${effect} AI”。`;
  if (/lora/i.test(item.type)) return `验证“${item.name} LoRA / online generator”，再把 ${effect} 做成独立风格或人物效果页。`;
  return `验证“${item.name} model / online / generator”，并围绕 ${effect} 拆功能页。`;
}

function comfyIdea(item) {
  return `节点解决的是“${topic(item)}”。可以把复杂节点能力包装成在线工具，先查“${item.name} online / workflow / alternative”及对应效果词。`;
}

function civitaiBlock(item, index) {
  const signals = [];
  if (item.newItem) signals.push("新发布");
  if (item.delta.downloads) signals.push(`下载+${compact(item.delta.downloads)}`);
  if (item.delta.likes) signals.push(`点赞+${compact(item.delta.likes)}`);
  if (item.delta.tips) signals.push(`打赏+${compact(item.delta.tips)}`);
  return `**${index}. [${item.name}](https://civitai.com/models/${item.id})**${signals.length ? `｜${signals.join(" · ")}` : ""}\n` +
    `做什么：${item.type}，用于${topic(item)}；${item.description || "作者未提供公开简介"}\n` +
    `数据：总下载 **${compact(item.downloads)}**｜总赞 **${compact(item.likes)}**｜打赏 **${compact(item.tips)}**｜发布 ${date(item.createdAt)}\n` +
    `你能做：${civitaiIdea(item)}`;
}

function comfyBlock(item, index) {
  const signals = [];
  if (item.newItem) signals.push("新节点");
  if (item.delta.downloads) signals.push(`安装/下载+${compact(item.delta.downloads)}`);
  if (item.delta.stars) signals.push(`Star+${compact(item.delta.stars)}`);
  const link = item.repository || `https://registry.comfy.org/nodes/${encodeURIComponent(item.id)}`;
  return `**${index}. [${item.name}](${link})**${signals.length ? `｜${signals.join(" · ")}` : ""}\n` +
    `做什么：${topic(item)}；${item.description || "作者未提供公开简介"}\n` +
    `数据：总安装/下载 **${compact(item.downloads)}**｜GitHub Star **${compact(item.stars)}**｜版本 ${item.version || "未知"}｜发布 ${date(item.createdAt)}\n` +
    `你能做：${comfyIdea(item)}`;
}

function card(title, color, intro, blocks) {
  return {
    msg_type: "interactive",
    card: {
      config: { wide_screen_mode: true },
      header: { template: color, title: { tag: "plain_text", content: title } },
      elements: [{ tag: "markdown", content: intro }, ...blocks.map((content) => ({ tag: "markdown", content }))],
    },
  };
}

export function buildFeishuPayloads(civitai, comfy, meta = {}) {
  const generated = new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", dateStyle: "long", timeStyle: "short" }).format(meta.generatedAt ?? new Date());
  const note = meta.baseline ? "首次运行：今天建立基线，明天开始显示观察周期增量。" : "增量来自两次快照差值；ComfyUI全库采用两天轮询覆盖，新节点和Star榜每天必扫。";
  const summary = `**${generated}**\n${note}\nCivitai扫描 ${meta.civitaiCount ?? 0} 个，筛出 ${civitai.length} 个；ComfyUI扫描 ${meta.comfyCount ?? 0} 个，筛出 ${comfy.length} 个。`;
  if (!civitai.length && !comfy.length) return [card("创作生态监控｜今日无强信号", "grey", `${summary}\n\n✅ 机器人运行正常，今天没有达到阈值的模型、LoRA、工作流或节点。`, [])];
  const payloads = [];
  for (let index = 0; index < civitai.length; index += 8) {
    payloads.push(card(`Civitai 模型/LoRA/工作流（${index / 8 + 1}/${Math.ceil(civitai.length / 8)}）`, "purple", index === 0 ? `${summary}\n公开API不提供可靠收藏数和真实生成次数，因此这里使用下载、点赞、打赏和榜单位置。` : `续上：本组 ${index + 1}–${Math.min(index + 8, civitai.length)}。`, civitai.slice(index, index + 8).map((item, offset) => civitaiBlock(item, index + offset + 1))));
  }
  for (let index = 0; index < comfy.length; index += 8) {
    payloads.push(card(`ComfyUI 新节点/安装/Star（${index / 8 + 1}/${Math.ceil(comfy.length / 8)}）`, "blue", index === 0 ? "重点看：新节点是否快速获得安装和Star，以及能否把复杂工作流迁移成在线工具。" : `续上：本组 ${index + 1}–${Math.min(index + 8, comfy.length)}。`, comfy.slice(index, index + 8).map((item, offset) => comfyBlock(item, index + offset + 1))));
  }
  return payloads;
}

export function createEmptyState() {
  return { version: 1, civitai: {}, comfy: {}, comfyCursor: 1, baselineComplete: false, lastRunAt: 0 };
}
