const CATEGORY_RULES = [
  {
    name: "AI 视频",
    pattern: /\b(videos?|animation|animate|motion|frames?|lip[ -]?sync|avatar|subtitles?|shorts?|reels?|film|cinematic)\b/i,
    wedge: "优先验证“项目名 + online/demo/free”品牌词，并把底层能力包装成可直接上传素材的单功能视频工具。",
    pages: "品牌承接页 + 在线 Demo + 细分场景页（短视频、电商视频、YouTube）",
  },
  {
    name: "AI 音频",
    pattern: /\b(audio|music|voice|speech|song|sound|vocal|tts|text-to-speech)\b/i,
    wedge: "可以迁移成找歌、配音、变声、音频修复、音乐延长等结果型工具；即使暂时不做，也保留为新赛道信号。",
    pages: "品牌承接页 + 在线工具 + 找歌/配音/变声/音乐处理场景页",
  },
  {
    name: "AI 图片",
    pattern: /\b(image|photo|picture|computer vision|diffusion|ocr|upscal|enhanc|background|graphic design|visual design|design generator|design tool|canvas|illustrat|portrait)\b/i,
    wedge: "优先做可见结果的在线工具，用“项目品牌词”冷启动，再扩展到电商图、批量处理和具体效果词。",
    pages: "品牌承接页 + 在线工具 + before/after 示例页 + 批量/电商场景页",
  },
  {
    name: "AI 3D",
    pattern: /\b(3d|mesh|gaussian|nerf|texture|render|point cloud)\b/i,
    wedge: "把专业工作流压缩成上传图片即可完成的网页工具，重点测试电商商品 3D、室内与游戏资产场景。",
    pages: "品牌承接页 + image-to-3D + viewer + 行业模板页",
  },
  {
    name: "AI 文档/视觉",
    pattern: /\b(pdf|documents?|paper|ocr|scann(?:ed|er|ing)?|text extraction)\b/i,
    wedge: "这类能力可以继续向结果型产品迁移：PDF/论文转信息图、paper animator、扫描件 OCR、文档转短视频，而不是只做文件解析。",
    pages: "品牌承接页 + PDF/论文在线工具 + infographic/animation/OCR 场景页",
  },
  {
    name: "AI 设计/UI",
    pattern: /\b(design system|design language|design skill|ui design|ux design|landing page design)\b/i,
    wedge: "可以做设计审查、落地页美化、设计系统生成和品牌一致性工具，适合接到网站建设与营销素材场景。",
    pages: "品牌承接页 + 设计审查工具 + 落地页/UI/设计系统场景页",
  },
  {
    name: "AI 生产力/业务",
    pattern: /\b(trading|job search|job application|recruit|resume|office suite|spreadsheet|news aggregation|intelligence dashboard|geopolitical|diagram|architecture workflow)\b/i,
    wedge: "这是可以扩展的新方向：把复杂业务压缩成一个明确结果，例如自动求职、交易研究、Office 自动化、新闻监控或图表生成。",
    pages: "品牌承接页 + 单一任务工具页 + 行业模板/报告页",
  },
  {
    name: "AI 安全",
    pattern: /\b(ai security|penetration testing|vulnerabilit|prompt injection|threat detection|agent security)\b/i,
    wedge: "可以发散成 AI Agent 安全检测、应用漏洞扫描、提示词攻击测试和企业 AI 合规报告，属于高付费 B2B 方向。",
    pages: "品牌承接页 + 在线扫描 + 安全测试/合规报告页",
  },
  {
    name: "AI Agent",
    pattern: /\b(agents?|agentic|computer use|browser|automation|workflow|mcp|assistant|copilot)\b/i,
    wedge: "不要只卖通用 Agent；截取一个用户愿意付费的结果，例如批量生成商品素材、自动剪短视频或自动发布。",
    pages: "品牌解释页 + 垂直工作流页 + 模板/案例页",
  },
  {
    name: "大模型/开发工具",
    pattern: /\b(llm|model|transformer|inference|prompt|rag|embedding|token|coding|developer|api|runtime)\b/i,
    wedge: "更适合作为底层能力或趋势雷达。除非项目品牌搜索快速上涨，否则先做教程/替代方案页，不急着单独建站。",
    pages: "品牌说明页 + online/API/alternative 页面 + 垂直用例页",
  },
];

const AI_PATTERN = /\b(ai|artificial intelligence|agents?|agentic|llm|model|transformer|diffusion|image|video|vision|multimodal|inference|prompt|rag|embedding|neural|ocr|avatar|speech|voice|audio|computer use|mcp|copilot|generative|3d|machine learning)\b/i;
const PRODUCTIZABLE_PATTERN = /\b(pdf|documents?|text extraction|graphic design|interior design|floor plans?|presentations?|diagrams?|creative tools?|media processing|e-?commerce|shopify|marketing automation|web scraping)\b/i;

function decodeHtml(value = "") {
  const named = {
    amp: "&",
    apos: "'",
    gt: ">",
    lt: "<",
    nbsp: " ",
    quot: '"',
  };

  return value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity) => {
    if (entity[0] === "#") {
      const hex = entity[1]?.toLowerCase() === "x";
      const point = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
      return Number.isFinite(point) ? String.fromCodePoint(point) : match;
    }
    return named[entity.toLowerCase()] ?? match;
  });
}

function cleanText(value = "") {
  return decodeHtml(value.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

function numberFrom(value = "0") {
  return Number.parseInt(value.replace(/,/g, ""), 10) || 0;
}

export function parseTrendingHtml(html) {
  if (!html || !html.includes("Box-row")) return [];

  return html
    .split(/<article\s+class=["']Box-row["']>/i)
    .slice(1)
    .map((article) => {
      const heading = article.match(/<h2[\s\S]*?<a\b[^>]*href=["']\/([^"'?#]+\/[^"'?#]+)["'][^>]*>([\s\S]*?)<\/a>/i);
      if (!heading) return null;

      const fullName = cleanText(heading[1]).replace(/\s+/g, "");
      const descriptionMatch = article.match(/<p\b[^>]*class=["'][^"']*color-fg-muted[^"']*["'][^>]*>([\s\S]*?)<\/p>/i);
      const languageMatch = article.match(/itemprop=["']programmingLanguage["'][^>]*>([\s\S]*?)<\/span>/i);
      const starMatch = article.match(/href=["']\/[^"']+\/stargazers["'][^>]*>([\s\S]*?)<\/a>/i);
      const todayMatch = article.match(/([\d,]+)\s+stars?\s+today/i);

      return {
        fullName,
        name: fullName.split("/").at(-1),
        url: `https://github.com/${fullName}`,
        description: cleanText(descriptionMatch?.[1] ?? "暂无项目简介"),
        language: cleanText(languageMatch?.[1] ?? ""),
        totalStars: numberFrom(cleanText(starMatch?.[1] ?? "0")),
        starsToday: numberFrom(todayMatch?.[1] ?? "0"),
      };
    })
    .filter(Boolean);
}

export function isAiProject(repo) {
  const text = `${repo.fullName} ${repo.description}`;
  return AI_PATTERN.test(text) || PRODUCTIZABLE_PATTERN.test(text);
}

export function classifyProject(repo) {
  const text = `${repo.fullName} ${repo.description}`;
  return CATEGORY_RULES.find((rule) => rule.pattern.test(text)) ?? {
    name: "AI 相关",
    wedge: "先把它当趋势信号，检查 Google Trends、品牌下拉和 SERP；只有品牌搜索或明确功能需求出现时再抢。",
    pages: "品牌解释页 + 用例页",
  };
}

function daysSince(value, now) {
  if (!value) return Number.POSITIVE_INFINITY;
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? Math.floor((now.getTime() - timestamp) / 86_400_000) : Number.POSITIVE_INFINITY;
}

function gradeProject(repo, category, now) {
  const branded = repo.name.length >= 4 && !/^(ai|image|video|model|agent|computer|tool|app)$/i.test(repo.name);
  const visual = /AI (图片|视频|3D)/.test(category.name);
  const runnable = /\b(app|web|ui|studio|generator|editor|create|generate|platform|tool|computer)\b/i.test(repo.description);
  const momentum = repo.starsToday >= 500 ? 2 : repo.starsToday >= 150 ? 1 : 0;
  const recent = daysSince(repo.createdAt, now) <= 120;
  const score = momentum + Number(branded) + Number(visual) + Number(runnable) + Number(recent);
  if (score >= 4 && branded) return "A：今天就验证";
  if (score >= 2) return "B：进入观察池";
  return "C：只做素材/底层能力";
}

function brandQueries(repo) {
  return [repo.name, `${repo.name} online`, `${repo.name} demo`, `${repo.name} free`, `${repo.name} alternative`].join(" / ");
}

function specificInspiration(repo, category) {
  const text = `${repo.fullName} ${repo.description}`.toLowerCase();
  if (/memory/.test(text)) return "可以借它做“品牌素材记忆”：记住商品、模特、角色和风格，让用户批量生成图片/视频时保持一致性，这是电商愿意付费的能力。";
  if (/trading/.test(text)) return "可以发散成股票研究 Agent、财报摘要、交易日志分析或投资组合监控；属于高付费但合规要求也高的方向。";
  if (/job search|job application|resume|recruit/.test(text)) return "可以做职位匹配、简历定制、求职信生成和申请跟踪，把一次性生成器升级成完整求职工作流。";
  if (/office suite|spreadsheet|officecli/.test(text)) return "可以做 AI Office 自动化：批量改 Word、分析表格、生成演示文稿和跨文档工作流，企业付费意愿更清晰。";
  if (/news aggregation|intelligence dashboard|geopolitical|worldmonitor/.test(text)) return "可以做垂直行业情报站，例如 AI/电商/竞品新闻监控、每日摘要和风险预警，以订阅制收费。";
  if (/diagram|architecture workflow|data-flow|sequence/.test(text)) return "可以迁移成代码/文字转架构图、流程图和动画讲解，连接 diagram generator 与技术内容视频场景。";
  if (/design system|design language|design skill/.test(text)) return "可以做 AI design reviewer（AI 设计审查）、landing page improver（落地页美化）和 brand design consistency（品牌设计一致性）工具。";
  if (/gateway|providers?|auto-fallback|model route/.test(text)) return "可以做多模型 API 聚合、价格/效果对比和自动切换服务；用户为稳定性、统一账单和低成本付费。";
  if (/terminal control|file system|desktop commander/.test(text)) return "可以把电脑操作能力包装成文件整理、批量改文档、素材下载和跨软件自动化等具体任务。";
  if (/supervision|computer vision|object detect/.test(text) || (category.name === "AI 图片" && /tracking/.test(text))) return "可包装成网页端的商品/视频视觉分析：物体计数、区域检测、镜头追踪、素材质检；更适合做现有图片/视频产品的功能层。";
  if (/computer/.test(text)) return "可以把它变成后台执行器：自动登录创作工具、批量生成素材、下载结果并发布到 YouTube/短视频平台；卖的是完成任务，不是 Agent 本身。";
  if (/pdf|paper|document|text extraction/.test(text)) return "可接到你发现的 paper animator 思路：先识别扫描版/文本版 PDF，再自动走 OCR、摘要、信息图和动画视频的不同流水线。";
  if (/security|threat|penetration|vulnerabil/.test(text)) return "可以发散成 AI Agent 安全检测、提示词攻击测试、企业 AI 合规报告等 B2B 工具，付费逻辑比普通娱乐工具更清楚。";
  if (/coding|developer|development|engineering skills|skills framework|code review|codebase/.test(text)) return "除了作为内部开发能力，也可以观察 AI code review（AI 代码审查）、coding agent comparison（编程 Agent 对比）和 skills marketplace（技能市场）等新方向。";
  if (/audio|music|voice|speech|song/.test(text)) return "可发散成 song finder（歌曲识别）、voice changer（变声器）、music extender（音乐延长）或商业配音工具。";
  if (/inference|llm|model|transformer/.test(text)) return "可以提供托管版 online demo（在线体验）、model comparison（模型对比）、API 或针对某个行业的模型封装。";
  return category.wedge;
}

function purposeInChinese(repo, category) {
  const text = `${repo.fullName} ${repo.description}`.toLowerCase();
  if (/memory/.test(text)) return "给多个 AI Agent 提供共享记忆，把对话、文档和代码沉淀成可重复使用的知识。";
  if (/supervision|computer vision/.test(text)) return "一套计算机视觉工具库，可做目标检测、物体计数、区域判断和视频追踪。";
  if (/pdf|paper|document|text extraction/.test(text)) return "检查和分类 PDF，自动判断扫描版还是文本版，并提取文字供后续流程使用。";
  if (/computer/.test(text)) return "给 AI Agent 一台可操作的虚拟电脑，让它执行浏览器和桌面任务。";
  if (/trading/.test(text)) return "用 AI Agent 辅助市场研究、交易分析或投资决策流程。";
  if (/job search|job application|resume|recruit/.test(text)) return "在本地运行的 AI 求职工具，用于职位筛选、材料生成或申请流程。";
  if (/office suite|spreadsheet|officecli/.test(text)) return "让 AI Agent 读取、编辑并自动处理文档、表格和 Office 文件。";
  if (/news aggregation|intelligence dashboard|geopolitical|worldmonitor/.test(text)) return "聚合新闻和公开数据，生成实时全球情报、事件监控与风险信息。";
  if (/diagram|architecture workflow|data-flow|sequence/.test(text)) return "把代码或文字转成可验证的架构图、流程图、时序图和数据流图。";
  if (/design system|design language|design skill/.test(text)) return "为 AI 编程或设计工具提供设计规范、设计审查和界面改进能力。";
  if (/gateway|providers?|auto-fallback|model route/.test(text)) return "把多个 AI 模型供应商整合成统一接口，并根据额度或故障自动切换。";
  if (/terminal control|file system|desktop commander/.test(text)) return "让 Claude 等 AI Agent 控制终端、搜索文件并编辑本地内容。";
  if (/security|threat|penetration|vulnerabil/.test(text)) return "用于检测和评估 AI Agent 或应用的安全风险、攻击面和漏洞。";
  if (/coding|developer|development|engineering skills|skills framework|code review|codebase/.test(text)) return "帮助编程 Agent 写代码、执行工程流程、理解代码库或复用专业技能。";
  if (/audio|music|voice|speech|song/.test(text)) return "处理音乐、语音或音频内容的 AI 工具。";
  if (/inference|llm|model|transformer/.test(text)) return "用于运行、优化或调用大模型的开发工具。";

  const prefix = {
    "AI 视频": "视频生成或处理工具",
    "AI 音频": "音乐、语音或音频工具",
    "AI 图片": "图片或计算机视觉工具",
    "AI 3D": "3D 生成或处理工具",
    "AI 文档/视觉": "文档、PDF 或 OCR 工具",
    "AI 设计/UI": "AI 设计或 UI 工具",
    "AI 生产力/业务": "AI 生产力或业务自动化工具",
    "AI 安全": "AI 安全工具",
    "AI Agent": "AI Agent 自动化工具",
    "大模型/开发工具": "大模型开发工具",
    "AI 相关": "AI 工具",
  }[category.name];
  return `${prefix}：${repo.description.slice(0, 100)}${repo.description.length > 100 ? "…" : ""}`;
}

function sitePlan(repo, category) {
  const text = `${repo.fullName} ${repo.description}`.toLowerCase();
  if (/memory/.test(text)) {
    return "主站切“AI 品牌素材记忆/一致性生成”；内页做 consistent product image（一致性商品图）、consistent model（一致性模特）、brand asset memory（品牌素材记忆）、character consistency（角色一致性）。";
  }
  if (/supervision|computer vision/.test(text)) {
    return "适合做现有图片/视频站的功能，不建议单独蹭品牌；内页做 object counter（物体计数器）、video tracking（视频目标追踪）、zone detection（区域检测）、product image QA（商品图片质检）。";
  }
  if (/pdf|paper|document|text extraction/.test(text)) {
    return "主站可切 PDF AI 工作流；内页做 scanned PDF detector（扫描版 PDF 检测）、PDF OCR（PDF 文字识别）、PDF to infographic（PDF 转信息图）、paper animator（论文动画生成）。";
  }
  if (/computer/.test(text)) {
    return "不要做宽泛的 computer 品牌站；主站切创作自动化 Agent，内页做 batch image automation（批量图片自动化）、video workflow（视频工作流）、YouTube auto publish（YouTube 自动发布）。";
  }
  if (/trading/.test(text)) {
    return "主站切 AI trading research（AI 交易研究）；内页做 stock research agent（股票研究 Agent）、earnings summary（财报摘要）、portfolio monitor（投资组合监控）。";
  }
  if (/job search|job application|resume|recruit/.test(text)) {
    return "主站切 AI job search（AI 求职）；内页做 job matcher（职位匹配）、resume tailor（简历定制）、cover letter generator（求职信生成）、application tracker（申请跟踪）。";
  }
  if (/office suite|spreadsheet|officecli/.test(text)) {
    return "主站切 AI Office automation（AI 办公自动化）；内页做 Word editor（Word 编辑）、spreadsheet analyzer（表格分析）、presentation generator（演示文稿生成）。";
  }
  if (/news aggregation|intelligence dashboard|geopolitical|worldmonitor/.test(text)) {
    return "主站切垂直 intelligence monitor（行业情报监控）；内页做 competitor news monitor（竞品新闻监控）、daily briefing（每日简报）、risk alert（风险预警）。";
  }
  if (/diagram|architecture workflow|data-flow|sequence/.test(text)) {
    return "主站切 AI diagram generator（AI 图表生成）；内页做 code to diagram（代码转图表）、sequence diagram（时序图）、architecture animator（架构动画）。";
  }
  if (/design system|design language|design skill/.test(text)) {
    return "主站切 AI design reviewer（AI 设计审查）；内页做 landing page improver（落地页美化）、UI design audit（UI 设计审计）、design system generator（设计系统生成）。";
  }
  if (/gateway|providers?|auto-fallback|model route/.test(text)) {
    return "主站切 AI API gateway（AI API 网关）；内页做 model router（模型路由）、AI API comparison（AI API 对比）、automatic fallback（自动故障切换）。";
  }
  if (/terminal control|file system|desktop commander/.test(text)) {
    return "主站切 desktop automation agent（桌面自动化 Agent）；内页做 file organizer（文件整理）、batch document editor（批量文档编辑）、computer use agent（电脑操作 Agent）。";
  }
  if (/security|threat|penetration|vulnerabil/.test(text)) {
    return "主站可切 AI agent security（AI Agent 安全）；内页做 prompt injection test（提示词攻击测试）、agent risk assessment（Agent 风险评估）、AI compliance report（AI 合规报告）。";
  }
  if (/coding|developer|development|engineering skills|skills framework|code review|codebase/.test(text)) {
    return `先做 ${repo.name} 品牌页；内页测试 ${repo.name} online（在线版）、alternative（替代品）、AI code review（AI 代码审查）、coding agent comparison（编程 Agent 对比）。`;
  }
  if (category.name === "AI 音频") {
    return `先做 ${repo.name} 在线体验页；内页测试 song finder（歌曲识别）、voice changer（变声器）、music extender（音乐延长）和 commercial voiceover（商业配音）。`;
  }
  if (category.name === "大模型/开发工具") {
    return `先做 ${repo.name} 品牌说明页；内页测试 online demo（在线体验）、API、model comparison（模型对比）和 alternative（替代品）。`;
  }
  if (category.name === "AI 视频") {
    return `先做 ${repo.name} 在线体验页；内页铺 ${repo.name} online（在线版）、free（免费版）、alternative（替代品），再扩短视频、电商视频和 YouTube 场景。`;
  }
  if (category.name === "AI 图片" || category.name === "AI 3D") {
    return `先做 ${repo.name} 在线体验页；内页铺 ${repo.name} online（在线版）、free（免费版）、alternative（替代品），再扩电商图、批量处理和具体效果词。`;
  }
  return `先做 ${repo.name} 品牌解释页；内页测试 online（在线版）、free（免费版）、alternative（替代品）和具体垂直用例。`;
}

export function analyzeProject(repo, now = new Date()) {
  const category = classifyProject(repo);
  const grade = gradeProject(repo, category, now);
  return {
    ...repo,
    category: category.name,
    grade,
    purpose: purposeInChinese(repo, category),
    inspiration: specificInspiration(repo, category),
    sitePlan: sitePlan(repo, category),
    battlePlan: `${category.pages}。先查词：${brandQueries(repo)}。`,
    risk: "GitHub Trending 代表开发者热度，不等于 Google 搜索量；上站前还要核对 Trends、SERP、许可证与商标风险。",
  };
}

export function selectProjects(repos, limit = Number.POSITIVE_INFINITY, now = new Date()) {
  const analyzed = repos.filter(isAiProject).map((repo) => analyzeProject(repo, now));
  const categoryPriority = { "AI 视频": 10, "AI 图片": 9, "AI 3D": 8, "AI 文档/视觉": 7, "AI 设计/UI": 6, "AI 音频": 5, "AI 生产力/业务": 4, "AI 安全": 3, "AI Agent": 2, "大模型/开发工具": 1, "AI 相关": 0 };
  const sorted = analyzed.sort((a, b) => {
      const gradeA = a.grade.startsWith("A") ? 2 : a.grade.startsWith("B") ? 1 : 0;
      const gradeB = b.grade.startsWith("A") ? 2 : b.grade.startsWith("B") ? 1 : 0;
      return gradeB - gradeA || (categoryPriority[b.category] ?? 0) - (categoryPriority[a.category] ?? 0) || b.starsToday - a.starsToday;
    });
  return Number.isFinite(limit) ? sorted.slice(0, limit) : sorted;
}

function formatDate(date, timeZone = "Asia/Shanghai") {
  return new Intl.DateTimeFormat("zh-CN", {
    dateStyle: "long",
    timeStyle: "short",
    hour12: false,
    timeZone,
  }).format(date);
}

export function buildReport({ projects, dailyProjects = projects ?? [], weeklyProjects = [], monthlyProjects = [], scannedCount, dailyScannedCount = scannedCount ?? 0, weeklyScannedCount = 0, monthlyScannedCount = 0, generatedAt = new Date() }) {
  const lines = [
    `GitHub AI 项目雷达｜${formatDate(generatedAt)}`,
    `日榜扫描 ${dailyScannedCount} 个，筛出 ${dailyProjects.length} 个；周榜扫描 ${weeklyScannedCount} 个，新增 ${weeklyProjects.length} 个；月榜扫描 ${monthlyScannedCount} 个，新增 ${monthlyProjects.length} 个。`,
    "",
  ];

  if (dailyProjects.length + weeklyProjects.length + monthlyProjects.length === 0) {
    lines.push("本次没有发现 AI 或可以被 AI 产品化的项目。");
    return lines.join("\n");
  }

  const appendProjects = (title, items) => {
    lines.push(title, "");
    items.forEach((project, index) => {
      lines.push(
        `${index + 1}. ${project.name}｜⭐ ${formatStars(project.totalStars)}${project.alsoWeekly ? "｜同时在周榜" : ""}${project.alsoMonthly ? "｜同时在月榜" : ""}`,
        `${project.url}`,
        `做什么：${project.purpose}`,
        `对你的启发：${project.inspiration}`,
        `怎么上站：${project.sitePlan}`,
        "",
      );
    });
  };

  appendProjects("🔥 今日热门", dailyProjects);
  appendProjects("📊 本周热门（已排除日榜重复）", weeklyProjects);
  appendProjects("📈 本月热门（已排除日榜、周榜重复）", monthlyProjects);

  lines.push("先看能做什么；真准备上站时，再查 Google Trends。");

  return lines.join("\n");
}

export function formatStars(total) {
  if (total >= 100_000) return `${Math.round(total / 1_000)}K`;
  if (total >= 10_000) return `${(total / 1_000).toFixed(1)}K`;
  if (total >= 1_000) return `${(total / 1_000).toFixed(1)}K`;
  return total.toLocaleString("en-US");
}

function cardSummary(projects, period) {
  if (projects.length === 0) {
    if (period === "weekly") return "本周榜项目均已在今日卡片中出现，没有重复展示。";
    if (period === "monthly") return "本月榜项目均已在今日或本周卡片中出现，没有重复展示。";
    return "本次没有发现 AI 或可以被 AI 产品化的项目。";
  }
  const visual = projects.filter((project) => /AI (视频|图片|3D)/.test(project.category)).length;
  const document = projects.some((project) => project.category === "AI 文档/视觉");
  const parts = [`共 **${projects.length} 个** AI 或可 AI 产品化项目，全部保留`];
  if (visual > 0) parts.push(`其中 **${visual} 个**与图片/视频/3D 直接相关`);
  if (document) parts.push("包含可延伸到 Paper Animator 的文档能力");
  return `${parts.join("；")}。`;
}

export function buildFeishuPayload({ projects, period = "daily", generatedAt = new Date() }) {
  const elements = [
    {
      tag: "div",
      text: { tag: "lark_md", content: `🎯 ${cardSummary(projects, period)}` },
    },
  ];

  projects.forEach((project, index) => {
    elements.push(
      { tag: "hr" },
      {
        tag: "div",
        text: {
          tag: "lark_md",
          content: `**${index + 1}. [${project.name}](${project.url})**　⭐ **总 Star：${formatStars(project.totalStars)}**${project.alsoWeekly ? "　📊 **同时在周榜**" : ""}${project.alsoMonthly ? "　📈 **同时在月榜**" : ""}\n**做什么：** ${project.purpose}\n**对你的启发：** ${project.inspiration}\n**怎么上站：** ${project.sitePlan}`,
        },
      },
    );
  });

  elements.push({
    tag: "note",
    elements: [{ tag: "plain_text", content: "Star 只看总量。准备上站时，再检查 Google Trends 和搜索结果。" }],
  });

  return {
    msg_type: "interactive",
    card: {
      config: { wide_screen_mode: true },
      header: {
        template: period === "monthly" ? "purple" : period === "weekly" ? "blue" : "turquoise",
        title: { tag: "plain_text", content: `GitHub AI ${period === "monthly" ? "本月热门" : period === "weekly" ? "本周热门" : "今日热门"} · ${formatDate(generatedAt).split(" ")[0]}` },
      },
      elements,
    },
  };
}
