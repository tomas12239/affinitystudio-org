const CATEGORY_RULES = [
  {
    id: "product-image",
    name: "电商图片",
    pattern: /\b(product|e-?commerce|shopify|catalog|fashion|try[ -]?on|garment|clothes?|jewelry|packshot|mockup)\b/i,
    purpose: "面向商品、服装或营销素材的图片生成与编辑。",
    migration: "不要停留在模型在线体验，把能力迁移成卖家重复使用的商品素材工作流。",
    keywords: [
      ["AI product photo generator", "AI 商品图生成器"],
      ["batch product image editor", "批量商品图片编辑器"],
      ["virtual try on", "虚拟试穿"],
      ["product background generator", "商品背景生成器"],
    ],
    sitePlan: "优先放进电商图片主站；做可直接上传商品图的工具页，再扩批量处理、Shopify、服装和广告素材内页。",
    commercial: "高",
  },
  {
    id: "interior-3d",
    name: "室内设计/3D",
    pattern: /\b(interior|room|home design|floor[ -]?plan|architecture|3d|mesh|texture|render|depth|gaussian|nerf)\b/i,
    purpose: "用于室内改造、空间可视化、3D资产或渲染。",
    migration: "把专业设计流程压缩成上传房间照片或平面图即可看到结果。",
    keywords: [
      ["AI interior design", "AI 室内设计"],
      ["room redesign AI", "AI 房间改造"],
      ["floor plan generator", "户型图生成器"],
      ["image to 3D model", "图片转3D模型"],
    ],
    sitePlan: "适合室内设计或3D主站；模型品牌页承接早期搜索，功能页承接 room、floor plan、furniture 和 virtual staging。",
    commercial: "高",
  },
  {
    id: "image-edit",
    name: "图片编辑",
    pattern: /\b(image edit|photo edit|inpaint|outpaint|remove|replace|background|recolor|relight|retouch|restore|erase|object removal|style transfer|controlnet)\b/i,
    purpose: "通过文字或参考图修改图片中的主体、背景、颜色、光线或局部内容。",
    migration: "从通用编辑迁移到一个明确结果：换背景、换颜色、去物体、修复或批量改图。",
    keywords: [
      ["AI image editor", "AI 图片编辑器"],
      ["remove object from photo", "移除照片物体"],
      ["AI background changer", "AI 背景替换"],
      ["AI image recolor", "AI 图片改色"],
    ],
    sitePlan: "先做模型名 online/demo 页面抢早期品牌流量，再拆成单功能内页；有批量需求时再独立成工作台。",
    commercial: "中高",
  },
  {
    id: "image-enhance",
    name: "图片增强",
    pattern: /\b(upscal|enhanc|super[ -]?resolution|denois|deblur|face restor|old photo|coloriz|sharpen)\b/i,
    purpose: "放大、修复、去噪、锐化或增强低质量图片。",
    migration: "从单张增强迁移到批量、电商、老照片、人脸或印刷等高价值场景。",
    keywords: [
      ["image upscaler", "图片放大器"],
      ["AI image enhancer", "AI 图片增强器"],
      ["batch image upscaler", "批量图片放大"],
      ["product photo enhancer", "商品图增强"],
    ],
    sitePlan: "适合现有 upscaler/enhancer 站增加模型页和细分内页；重点测试批量处理与电商套餐。",
    commercial: "中高",
  },
  {
    id: "face-avatar",
    name: "人像/头像",
    pattern: /\b(face|portrait|headshot|avatar|identity|character|makeup|beauty|hair|age|swap)\b/i,
    purpose: "处理人脸、头像、角色一致性、妆容、发型或换脸。",
    migration: "把娱乐效果迁移到职业头像、虚拟试妆、UGC广告角色或一致性人物素材。",
    keywords: [
      ["AI headshot generator", "AI 职业头像生成器"],
      ["virtual makeup try on", "虚拟试妆"],
      ["AI hairstyle changer", "AI 发型替换"],
      ["consistent character generator", "一致性角色生成器"],
    ],
    sitePlan: "先以具体效果做内页，不建议只做宽泛头像站；涉及换脸时增加授权、隐私和滥用限制。",
    commercial: "中",
  },
  {
    id: "video-generate",
    name: "视频生成",
    pattern: /\b(text[ -]?to[ -]?video|image[ -]?to[ -]?video|video generat|generat\w*(?:\s+\w+){0,4}\s+videos?|animate|animation|motion|cinematic|camera motion)\b/i,
    purpose: "根据文字或图片生成动画、镜头运动或完整视频。",
    migration: "不要只做通用生成器，迁移到商品视频、图片动画化、短视频素材或特定镜头效果。",
    keywords: [
      ["image to video AI", "AI 图片转视频"],
      ["AI product video generator", "AI 商品视频生成器"],
      ["photo animator", "照片动画生成器"],
      ["AI short video generator", "AI 短视频生成器"],
    ],
    sitePlan: "先上模型品牌页和在线Demo，再按输入类型、镜头效果、电商和短视频场景扩展内页。",
    commercial: "中高",
  },
  {
    id: "video-edit",
    name: "视频编辑/增强",
    pattern: /\b(video|lip[ -]?sync|talking head|frame interpol|video upscal|video enhanc|video edit|subtitle|dubb|face reenact)\b/i,
    purpose: "进行视频编辑、增强、口型同步、补帧、配字幕或人物驱动。",
    migration: "从模型能力迁移到创作者和商家的成品工作流，例如批量短视频、翻译配音和商品展示。",
    keywords: [
      ["AI video enhancer", "AI 视频增强器"],
      ["AI lip sync", "AI 口型同步"],
      ["video upscaler", "视频放大器"],
      ["AI video translator", "AI 视频翻译器"],
    ],
    sitePlan: "适合视频工具主站的模型页与单任务内页；能够批量处理、无水印或服务商用时再重点收费。",
    commercial: "中高",
  },
  {
    id: "document-ocr",
    name: "文档/OCR",
    pattern: /\b(ocr|document|pdf|paper|handwriting|text extraction|table extraction|receipt|invoice)\b/i,
    purpose: "识别图片或文档中的文字、表格、票据和结构化信息。",
    migration: "从识别能力迁移到论文动画、票据录入、商品标签提取或文档转内容。",
    keywords: [
      ["handwriting OCR", "手写文字识别"],
      ["PDF to infographic", "PDF 转信息图"],
      ["paper animator", "论文动画生成器"],
      ["invoice data extraction", "发票数据提取"],
    ],
    sitePlan: "优先做结果型工作流页，不只卖OCR；根据输入文档类型和最终输出分别铺内页。",
    commercial: "中高",
  },
  {
    id: "audio",
    name: "音频/语音",
    pattern: /\b(audio|music|voice|speech|tts|text[ -]?to[ -]?speech|song|vocal|sound|dubb)\b/i,
    purpose: "生成或处理音乐、语音、音效、配音和声音转换。",
    migration: "重点寻找商用配音、视频翻译、语音修复等付费场景，娱乐生成只作为观察信号。",
    keywords: [
      ["AI voiceover generator", "AI 商业配音生成器"],
      ["AI dubbing", "AI 视频配音"],
      ["voice enhancer", "语音增强器"],
      ["music extender", "音乐延长工具"],
    ],
    sitePlan: "先作为现有视频工具的配套内页；只有出现明确搜索和商用需求时再做独立站。",
    commercial: "中",
  },
  {
    id: "image-generate",
    name: "图片生成",
    pattern: /\b(image|photo|illustrat|diffusion|flux|sdxl|text[ -]?to[ -]?image|image generat|design)\b/i,
    purpose: "根据提示词或参考素材生成图片、插画、设计和视觉内容。",
    migration: "把底层模型拆成具体风格、输入方式、商业输出和行业模板，而不是再做一个宽泛生成器。",
    keywords: [
      ["AI image generator", "AI 图片生成器"],
      ["AI poster generator", "AI 海报生成器"],
      ["AI ad creative generator", "AI 广告素材生成器"],
      ["consistent image generator", "一致性图片生成器"],
    ],
    sitePlan: "优先上模型名品牌页承接新词，再从真实输入参数和示例中提取风格页、模板页与行业场景页。",
    commercial: "中",
  },
  {
    id: "llm-agent",
    name: "大模型/Agent",
    pattern: /\b(llm|language model|agent|chat|reasoning|embedding|rerank|code|computer use)\b/i,
    purpose: "大语言模型、Agent、代码、搜索或自动化能力。",
    migration: "不要直接做通用Agent，把能力迁移到一个愿意付费的业务结果或行业流程。",
    keywords: [
      ["AI workflow automation", "AI 工作流自动化"],
      ["AI research agent", "AI 研究智能体"],
      ["AI document agent", "AI 文档智能体"],
      ["AI ecommerce agent", "AI 电商智能体"],
    ],
    sitePlan: "模型品牌词上涨时可做说明、API和对比页；独立产品必须再选择电商、内容、研究或办公等垂直任务。",
    commercial: "取决于场景",
  },
];

const FALLBACK_CATEGORY = {
  id: "other",
  name: "其他AI能力",
  purpose: "Replicate 上正在被调用的其他模型能力。",
  migration: "先根据输入、输出和目标用户拆成一个具体任务，再验证搜索需求和付费场景。",
  keywords: [
    ["MODEL online", "模型在线版"],
    ["MODEL demo", "模型演示"],
    ["MODEL API", "模型接口"],
    ["MODEL alternative", "模型替代品"],
  ],
  sitePlan: "先做模型品牌说明页或现有主站内页；只有功能词与品牌词同时增长时再考虑独立站。",
  commercial: "待验证",
};

export function decodeHtml(value = "") {
  const named = { amp: "&", apos: "'", gt: ">", lt: "<", nbsp: " ", quot: '"' };
  return value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity) => {
    if (entity[0] === "#") {
      const hex = entity[1]?.toLowerCase() === "x";
      const point = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
      return Number.isFinite(point) ? String.fromCodePoint(point) : match;
    }
    return named[entity.toLowerCase()] ?? match;
  });
}

function metaContent(html, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const first = html.match(new RegExp(`<meta\\s+[^>]*name=["']${escaped}["'][^>]*content=["']([^"']*)["'][^>]*>`, "i"));
  if (first) return decodeHtml(first[1]);
  const reversed = html.match(new RegExp(`<meta\\s+[^>]*content=["']([^"']*)["'][^>]*name=["']${escaped}["'][^>]*>`, "i"));
  return reversed ? decodeHtml(reversed[1]) : "";
}

export function parseSitemap(xml) {
  const entries = [];
  for (const block of xml.matchAll(/<url>([\s\S]*?)<\/url>/gi)) {
    const url = decodeHtml(block[1].match(/<loc>([\s\S]*?)<\/loc>/i)?.[1]?.trim() ?? "");
    const lastmod = block[1].match(/<lastmod>([\s\S]*?)<\/lastmod>/i)?.[1]?.trim() ?? null;
    if (/^https:\/\/replicate\.com\/[^/]+\/[^/]+\/?$/.test(url)) entries.push({ url: url.replace(/\/$/, ""), lastmod });
  }
  return entries;
}

export function parseModelPage(html, url) {
  const slug = new URL(url).pathname.replace(/^\//, "").replace(/\/$/, "");
  const runCount = Number.parseInt(metaContent(html, "replicate:run_count"), 10);
  if (!Number.isFinite(runCount)) throw new Error(`Missing run_count for ${slug}`);
  return {
    slug,
    name: slug.split("/").at(-1),
    url,
    runCount,
    description: metaContent(html, "description").replace(/\s+/g, " ").trim(),
    official: metaContent(html, "replicate:is_official") === "true",
    latestVersionAt: metaContent(html, "replicate:latest_version_created_at") || null,
  };
}

export function classifyModel(model) {
  const text = `${model.slug} ${model.description}`;
  const videoGenerate = CATEGORY_RULES.find((rule) => rule.id === "video-generate");
  const videoEdit = CATEGORY_RULES.find((rule) => rule.id === "video-edit");
  if (videoGenerate.pattern.test(text)) return videoGenerate;
  if (videoEdit.pattern.test(text)) return videoEdit;
  return CATEGORY_RULES.find((rule) => rule.pattern.test(text)) ?? FALLBACK_CATEGORY;
}

export function calculateGrowth(previous, current, nowMs) {
  const elapsedHours = Math.max((nowMs - previous.seenAt) / 3_600_000, 0.01);
  const rawDelta = Math.max(0, current.runCount - previous.runCount);
  const delta24h = Math.round((rawDelta * 24) / elapsedHours);
  const relativeGrowth = previous.runCount > 0 ? rawDelta / previous.runCount : rawDelta > 0 ? 1 : 0;
  const previousRate = Math.max(previous.rate24h ?? 0, 0);
  const acceleration = previousRate > 0 ? delta24h / previousRate : delta24h > 0 ? Number.POSITIVE_INFINITY : 0;
  const streak = rawDelta > 0 ? (previous.streak ?? 0) + 1 : 0;
  return { elapsedHours, rawDelta, delta24h, relativeGrowth, acceleration, streak };
}

export function isBreakout(model, growth) {
  if (growth.elapsedHours < 2 || growth.rawDelta <= 0) return false;
  if (model.runCount < 1_000) return growth.delta24h >= 100 && growth.relativeGrowth >= 0.2;
  if (model.runCount < 100_000) return growth.delta24h >= 300 && (growth.acceleration >= 2 || growth.relativeGrowth >= 0.1);
  return (growth.delta24h >= 1_000 && growth.acceleration >= 2) || growth.delta24h >= 10_000;
}

export function buildOpportunity(model, growth, detectedAt) {
  const category = classifyModel(model);
  const brandedKeywords = [
    [`${model.name} online`, `${model.name} 在线版`],
    [`${model.name} demo`, `${model.name} 演示`],
    [`${model.name} API`, `${model.name} 接口`],
    [`${model.name} alternative`, `${model.name} 替代品`],
  ];
  return {
    ...model,
    detectedAt,
    growth,
    category: category.name,
    purpose: category.purpose,
    migration: category.migration,
    keywords: [...brandedKeywords, ...category.keywords.map(([en, zh]) => [en.replaceAll("MODEL", model.name), zh])],
    sitePlan: category.sitePlan,
    commercial: category.commercial,
  };
}

export function formatNumber(value) {
  return new Intl.NumberFormat("en-US", { notation: value >= 10_000 ? "compact" : "standard", maximumFractionDigits: 1 }).format(value);
}

function formatMultiplier(value) {
  if (!Number.isFinite(value)) return "新增长";
  return `${value.toFixed(value >= 10 ? 0 : 1)}x`;
}

const CORE_CATEGORY_IDS = new Set([
  "product-image", "interior-3d", "image-edit", "image-enhance", "face-avatar",
  "video-generate", "video-edit", "document-ocr", "image-generate",
]);

function searchPotential(item) {
  const name = String(item.name ?? item.slug?.split("/").at(-1) ?? "");
  const readableName = /^[a-z][a-z0-9.-]{2,39}$/i.test(name) && !/^\d+$/.test(name);
  const specificCategory = classifyModel(item).id !== "other";
  return Number(readableName) + Number(specificCategory);
}

function compareOpportunities(a, b) {
  const deltaDifference = (b.growth?.delta24h ?? 0) - (a.growth?.delta24h ?? 0);
  if (deltaDifference !== 0) return deltaDifference;
  const accelerationA = Number.isFinite(a.growth?.acceleration) ? a.growth.acceleration : Number.MAX_SAFE_INTEGER;
  const accelerationB = Number.isFinite(b.growth?.acceleration) ? b.growth.acceleration : Number.MAX_SAFE_INTEGER;
  if (accelerationB !== accelerationA) return accelerationB - accelerationA;
  const relativeDifference = (b.growth?.relativeGrowth ?? 0) - (a.growth?.relativeGrowth ?? 0);
  if (relativeDifference !== 0) return relativeDifference;
  const searchDifference = searchPotential(b) - searchPotential(a);
  if (searchDifference !== 0) return searchDifference;
  const directionDifference = Number(CORE_CATEGORY_IDS.has(classifyModel(b).id)) - Number(CORE_CATEGORY_IDS.has(classifyModel(a).id));
  if (directionDifference !== 0) return directionDifference;
  return (b.runCount ?? 0) - (a.runCount ?? 0);
}

export function selectDigestOpportunities(opportunities, { maxItems = 50, maxOther = 10 } = {}) {
  const unique = [...new Map(opportunities.map((item) => [item.slug, item])).values()]
    .sort(compareOpportunities);
  const selected = [];
  const categoryCounts = new Map();
  let otherCount = 0;
  const perCategoryLimit = Math.max(10, Math.ceil(maxItems * 0.3));
  for (const item of unique) {
    if (selected.length >= maxItems) break;
    const category = classifyModel(item).id;
    const isOther = !CORE_CATEGORY_IDS.has(category);
    if ((categoryCounts.get(category) ?? 0) >= perCategoryLimit) continue;
    if (isOther && otherCount >= maxOther) continue;
    selected.push(item);
    categoryCounts.set(category, (categoryCounts.get(category) ?? 0) + 1);
    if (isOther) otherCount += 1;
  }
  for (const item of unique) {
    if (selected.length >= maxItems) break;
    if (!selected.some((picked) => picked.slug === item.slug)) selected.push(item);
  }
  return selected.slice(0, maxItems);
}

function selectedKeywords(item) {
  const picks = [item.keywords?.[0], item.keywords?.[4], item.keywords?.[5]].filter(Boolean);
  return picks.map(([en, zh]) => `\`${en}\`（${zh}）`).join("、");
}

function modelMarkdown(item, index) {
  const hours = Number(item.growth.elapsedHours ?? 0).toFixed(1);
  const rawDelta = Number.isFinite(item.growth.rawDelta) ? item.growth.rawDelta : item.growth.delta24h;
  const recentVersion = Number.isFinite(Date.parse(item.latestVersionAt ?? "")) ? "近期有版本更新；" : "";
  return [
    `**${index + 1}. [${item.slug}](${item.url})｜${item.category}**`,
    `**做什么：** ${item.purpose}`,
    `**真实变化：** ${hours}小时内 **+${formatNumber(rawDelta)} Runs**｜累计 ${formatNumber(item.runCount)}｜相对增长 ${(item.growth.relativeGrowth * 100).toFixed(2)}%`,
    `**为什么入选：** ${recentVersion}优先按实际调用增量排序，再看加速度、相对增速、搜索词潜力和在线工具承接能力。`,
    `**你可以做：** ${selectedKeywords(item)}`,
    `**怎么上站：** ${item.sitePlan}`,
  ].join("\n");
}

export function buildFeishuPayloads(opportunities, { generatedAt = new Date(), chunkSize = 10, baseline = false, inventoryCount = 0, sampledCount = 0, totalBreakouts = opportunities.length, totalRising = 0 } = {}) {
  const dateText = new Intl.DateTimeFormat("zh-CN", { dateStyle: "long", timeStyle: "short", hour12: false, timeZone: "Asia/Shanghai" }).format(generatedAt);
  if (baseline || opportunities.length === 0) {
    const content = baseline
      ? `正在建立第一轮基线：已发现 **${inventoryCount}** 个模型，已采集 **${sampledCount}** 个。基线完成并产生第二次采样后，才会判断暴涨，避免把历史累计Runs误报成今日增长。`
      : `本周期已完成扫描，没有模型达到暴涨条件。系统仍会继续滚动采集，不会因为“没有提醒”而停止监控。`;
    return [{
      msg_type: "interactive",
      card: {
        config: { wide_screen_mode: true },
        header: { template: baseline ? "blue" : "green", title: { tag: "plain_text", content: baseline ? "Replicate 需求雷达｜建立基线" : "Replicate 需求雷达｜今日无暴涨" } },
        elements: [{ tag: "markdown", content: `**${dateText}**\n${content}` }],
      },
    }];
  }

  const payloads = [{
    msg_type: "interactive",
    card: {
      config: { wide_screen_mode: true },
      header: { template: "orange", title: { tag: "plain_text", content: "Replicate 今日重点｜一眼看懂" } },
      elements: [{
        tag: "markdown",
        content: [
          `**${dateText}**`,
          `扫描 **${sampledCount || inventoryCount}** 个模型｜计数上涨 **${totalRising}** 个｜达到暴涨条件 **${totalBreakouts}** 个｜最终精选 **${opportunities.length}** 个`,
          "**今天只推值得人工看的候选。** 其余完整增量继续保存在数据库，不再发送几十张弱信号卡片。",
          "",
          ...opportunities.slice(0, 10).map((item, index) => `${index + 1}. [${item.slug}](${item.url})｜${item.category}｜折算24h +${formatNumber(item.growth.delta24h)} Runs`),
          "",
          "下一步：先查模型品牌词 Google Trends，再检查 SERP 是否已有大量 online/generator 站。Runs 是使用信号，不等于搜索量或收入。",
        ].join("\n"),
      }],
    },
  }];
  for (let offset = 0; offset < opportunities.length; offset += chunkSize) {
    const chunk = opportunities.slice(offset, offset + chunkSize);
    payloads.push({
      msg_type: "interactive",
      card: {
        config: { wide_screen_mode: true },
        header: { template: "blue", title: { tag: "plain_text", content: `Replicate 精选拆解（${Math.floor(offset / chunkSize) + 1}/${Math.ceil(opportunities.length / chunkSize)}）` } },
        elements: [
          { tag: "markdown", content: "**每个模型只回答三件事：做什么、为什么值得看、你能做什么。**" },
          ...chunk.map((item, index) => ({ tag: "markdown", content: modelMarkdown(item, offset + index) })),
        ],
      },
    });
  }
  return payloads;
}

export function buildRisingFeishuPayloads(items, { generatedAt = new Date(), chunkSize = 20 } = {}) {
  if (items.length === 0) return [];
  const dateText = new Intl.DateTimeFormat("zh-CN", { dateStyle: "long", timeStyle: "short", hour12: false, timeZone: "Asia/Shanghai" }).format(generatedAt);
  const payloads = [];
  for (let offset = 0; offset < items.length; offset += chunkSize) {
    const chunk = items.slice(offset, offset + chunkSize);
    const lines = chunk.map((item, index) => {
      const category = classifyModel(item).name;
      return `${offset + index + 1}. [${item.slug}](${item.url})｜${category}｜累计 **${formatNumber(item.runCount)}**｜折算24h **+${formatNumber(item.growth.delta24h)}**｜${(item.growth.relativeGrowth * 100).toFixed(2)}%`;
    });
    payloads.push({
      msg_type: "interactive",
      card: {
        config: { wide_screen_mode: true },
        header: { template: "blue", title: { tag: "plain_text", content: `Replicate 其他上涨模型（${Math.floor(offset / chunkSize) + 1}/${Math.ceil(items.length / chunkSize)}）` } },
        elements: [{ tag: "markdown", content: `**${dateText}｜未达到暴涨阈值，但计数确实上涨**\n这部分不静默删除；用于观察可能正在形成的弱信号。\n\n${lines.join("\n")}` }],
      },
    });
  }
  return payloads;
}

export function createEmptyState(nowMs = Date.now()) {
  return { version: 1, createdAt: nowMs, inventoryUpdatedAt: 0, inventory: [], cursor: 0, models: {}, opportunities: {}, growths: {} };
}
