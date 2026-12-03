const VISUAL_PIPELINES = new Set([
  "text-to-image",
  "image-to-image",
  "text-to-video",
  "image-to-video",
  "image-text-to-video",
  "video-to-video",
  "image-to-3d",
  "text-to-3d",
  "image-segmentation",
  "depth-estimation",
  "zero-shot-image-classification",
]);

const PIPELINE_LABELS = {
  "text-to-image": "文生图",
  "image-to-image": "图片编辑/图生图",
  "text-to-video": "文生视频",
  "image-to-video": "图生视频",
  "image-text-to-video": "图文生视频",
  "video-to-video": "视频编辑/视频转视频",
  "image-to-3d": "图片转3D",
  "text-to-3d": "文字转3D",
  "image-segmentation": "图片分割/抠图",
  "depth-estimation": "深度图/空间分析",
  "image-text-to-text": "视觉理解/多模态",
  "automatic-speech-recognition": "语音识别",
  "text-to-speech": "文字转语音",
  "text-generation": "大模型/文本生成",
  "feature-extraction": "向量/特征提取",
};

function number(value) {
  return Number.isFinite(Number(value)) ? Number(value) : 0;
}

function timestamp(value) {
  const parsed = Date.parse(value ?? "");
  return Number.isFinite(parsed) ? parsed : 0;
}

export function isVisualPipeline(pipelineTag = "") {
  return VISUAL_PIPELINES.has(pipelineTag);
}

export function pipelineLabel(pipelineTag = "") {
  return PIPELINE_LABELS[pipelineTag] ?? (pipelineTag || "其他AI能力");
}

export function normalizeModel(raw, nowMs = Date.now()) {
  const spaces = Array.isArray(raw.spaces) ? raw.spaces.filter(Boolean) : [];
  return {
    id: raw.id ?? raw.modelId,
    author: raw.author ?? String(raw.id ?? "").split("/")[0],
    pipelineTag: raw.pipeline_tag ?? "",
    downloads: number(raw.downloads),
    likes: number(raw.likes),
    trendingScore: number(raw.trendingScore),
    linkedSpaces: spaces.length,
    spaces: spaces.slice(0, 8),
    createdAt: timestamp(raw.createdAt),
    lastModified: timestamp(raw.lastModified),
    gated: Boolean(raw.gated),
    tags: Array.isArray(raw.tags) ? raw.tags.slice(0, 30) : [],
    seenAt: nowMs,
  };
}

export function normalizeSpace(raw, nowMs = Date.now()) {
  const card = raw.cardData && typeof raw.cardData === "object" ? raw.cardData : {};
  const models = Array.isArray(card.models) ? card.models.filter(Boolean) : [];
  return {
    id: raw.id,
    title: card.title || String(raw.id ?? "").split("/").pop(),
    description: card.short_description || card.description || "",
    likes: number(raw.likes),
    trendingScore: number(raw.trendingScore),
    createdAt: timestamp(raw.createdAt),
    lastModified: timestamp(raw.lastModified),
    sdk: raw.sdk || card.sdk || "",
    models: models.slice(0, 8),
    seenAt: nowMs,
  };
}

export function calculateDelta(current, previous) {
  const downloads = previous ? Math.max(0, current.downloads - number(previous.downloads)) : 0;
  const likes = previous ? Math.max(0, current.likes - number(previous.likes)) : 0;
  const linkedSpaces = previous ? Math.max(0, current.linkedSpaces - number(previous.linkedSpaces)) : 0;
  const downloadRate = previous?.downloads > 0 ? downloads / previous.downloads : 0;
  return { downloads, likes, linkedSpaces, downloadRate };
}

function ageDays(item, nowMs) {
  if (!item.createdAt) return Number.POSITIVE_INFINITY;
  return Math.max(0, (nowMs - item.createdAt) / 86_400_000);
}

export function scoreModel(model, previous, { baseline = false, nowMs = Date.now() } = {}) {
  const delta = calculateDelta(model, previous);
  const age = ageDays(model, nowMs);
  const visual = isVisualPipeline(model.pipelineTag);
  const newlyPublished = age <= 7;
  let score = 0;
  if (visual) score += 24;
  if (newlyPublished) score += 45;
  else if (age <= 30) score += 16;
  score += Math.min(40, Math.log10(model.downloads + 1) * 7);
  score += Math.min(35, Math.log10(model.trendingScore + 1) * 12);
  score += Math.min(30, Math.log10(model.likes + 1) * 6);
  score += Math.min(45, Math.log10(delta.downloads + 1) * 14);
  score += Math.min(35, delta.likes * 3);
  score += Math.min(50, delta.linkedSpaces * 18);
  if (!baseline && delta.downloadRate >= 0.2 && delta.downloads >= 20) score += 25;
  return { score, delta, age, visual, newlyPublished };
}

export function selectModelCandidates(models, previousById = {}, options = {}) {
  const { baseline = false, nowMs = Date.now(), maxItems = 24 } = options;
  return models
    .map((model) => ({ ...model, ...scoreModel(model, previousById[model.id], { baseline, nowMs }) }))
    .filter((model) => {
      if (baseline) return model.newlyPublished || model.trendingScore > 0 || (model.visual && model.downloads >= 100);
      return model.newlyPublished || model.delta.downloads >= 100 || model.delta.likes >= 3 || model.delta.linkedSpaces >= 1 || (model.delta.downloadRate >= 0.2 && model.delta.downloads >= 20);
    })
    .sort((a, b) => b.score - a.score || b.delta.downloads - a.delta.downloads)
    .slice(0, maxItems);
}

export function selectSpaceCandidates(spaces, previousById = {}, options = {}) {
  const { baseline = false, nowMs = Date.now(), maxItems = 10 } = options;
  return spaces
    .map((space) => {
      const previous = previousById[space.id];
      const likeDelta = previous ? Math.max(0, space.likes - number(previous.likes)) : 0;
      const age = ageDays(space, nowMs);
      const newSpace = age <= 3;
      const score = (newSpace ? 35 : 0) + Math.min(40, Math.log10(space.trendingScore + 1) * 15) + Math.min(30, likeDelta * 4) + Math.min(25, space.models.length * 4);
      return { ...space, likeDelta, age, newSpace, score };
    })
    .filter((space) => baseline ? space.newSpace || space.trendingScore > 0 : space.newSpace || space.likeDelta >= 3)
    .sort((a, b) => b.score - a.score || b.likeDelta - a.likeDelta)
    .slice(0, maxItems);
}

function compact(value) {
  const n = number(value);
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 100_000 ? 0 : 1)}K`;
  return String(Math.round(n));
}

function date(value) {
  if (!value) return "未知";
  return new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value));
}

function modelUse(model) {
  const label = pipelineLabel(model.pipelineTag);
  if (["text-to-image", "image-to-image"].includes(model.pipelineTag)) return `可以验证“${model.id} online / free / generator”，再拆图片生成、编辑、电商图或风格页面。`;
  if (["text-to-video", "image-to-video", "image-text-to-video", "video-to-video"].includes(model.pipelineTag)) return `可以验证“${model.id} video generator / online / free”，并拆文生视频、图生视频或视频编辑页。`;
  if (["image-to-3d", "text-to-3d"].includes(model.pipelineTag)) return `可以验证“${model.id} 3D generator / online”，并切商品3D、游戏资产或室内设计场景。`;
  return `先查“${model.id} online / demo / API”搜索趋势；${label}若开始出现独立工具站，再决定品牌页或功能内页。`;
}

function modelBlock(model, index) {
  const signals = [];
  if (model.newlyPublished) signals.push("新发布");
  if (model.delta.downloads > 0) signals.push(`下载+${compact(model.delta.downloads)}`);
  if (model.delta.likes > 0) signals.push(`点赞+${compact(model.delta.likes)}`);
  if (model.delta.linkedSpaces > 0) signals.push(`Space+${model.delta.linkedSpaces}`);
  const spaceText = model.linkedSpaces > 0 ? `${model.linkedSpaces}${model.delta.linkedSpaces ? `（+${model.delta.linkedSpaces}）` : ""}` : "0";
  return `**${index}. [${model.id}](https://huggingface.co/${model.id})**  ${signals.length ? `｜${signals.join(" · ")}` : ""}\n` +
    `类型：${pipelineLabel(model.pipelineTag)}｜发布：${date(model.createdAt)}${model.gated ? "｜需授权" : ""}\n` +
    `数据：总下载 **${compact(model.downloads)}**｜总赞 **${compact(model.likes)}**｜关联 Space **${spaceText}**\n` +
    `你能做：${modelUse(model)}`;
}

function spaceBlock(space, index) {
  const description = String(space.description || "暂无公开简介").replace(/\s+/g, " ").slice(0, 160);
  const models = space.models.length ? space.models.slice(0, 3).join("、") : "未公开关联模型";
  return `**${index}. [${space.title}](https://huggingface.co/spaces/${space.id})**${space.newSpace ? "｜新 Space" : ""}${space.likeDelta ? `｜点赞+${space.likeDelta}` : ""}\n` +
    `做什么：${description}\n关联模型：${models}｜总赞 ${compact(space.likes)}｜SDK ${space.sdk || "未知"}`;
}

function card(title, color, blocks, summary) {
  return {
    msg_type: "interactive",
    card: {
      config: { wide_screen_mode: true },
      header: { template: color, title: { tag: "plain_text", content: title } },
      elements: [
        { tag: "markdown", content: summary },
        ...blocks.map((content) => ({ tag: "markdown", content })),
      ],
    },
  };
}

export function buildFeishuPayloads(models, spaces, meta = {}) {
  const generated = new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", dateStyle: "long", timeStyle: "short" }).format(meta.generatedAt ?? new Date());
  const baselineNote = meta.baseline ? "首次运行：今天建立基线；下载/点赞/Space的24小时增量从明天开始可信。" : "增量为本次快照与上次每日快照的差值，不等于独立用户或API调用量。";
  const summary = `**${generated}**\n${baselineNote}\n扫描模型 ${meta.modelCount ?? 0} 个、Space ${meta.spaceCount ?? 0} 个；筛出模型 ${models.length} 个、Space ${spaces.length} 个。`;
  const payloads = [];
  if (models.length === 0 && spaces.length === 0) {
    payloads.push(card("Hugging Face 每日监控｜今日无强信号", "grey", [], `${summary}\n\n✅ 机器人运行正常，今天没有达到推送阈值的新模型、下载增长或 Space 扩散。`));
    return payloads;
  }
  for (let i = 0; i < models.length; i += 8) {
    payloads.push(card(`Hugging Face 模型机会（${i / 8 + 1}/${Math.ceil(models.length / 8)}）`, "blue", models.slice(i, i + 8).map((model, offset) => modelBlock(model, i + offset + 1)), i === 0 ? summary : `续上：本组 ${i + 1}–${Math.min(i + 8, models.length)}。`));
  }
  if (spaces.length) payloads.push(card("Hugging Face Space 扩散", "turquoise", spaces.map(spaceBlock), `这些是新出现或点赞明显增长的公开演示，可用于判断模型是否开始长出产品形态。`));
  return payloads;
}

export function createEmptyState() {
  return { version: 1, models: {}, spaces: {}, baselineComplete: false, lastRunAt: 0 };
}
