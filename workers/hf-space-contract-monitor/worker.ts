interface Env {
  FEISHU_WEBHOOK_URL: string;
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
}

interface SpaceSpec {
  name: string;
  id: string;
  endpoint: string;
  parameters: string[];
}

interface CheckResult extends SpaceSpec {
  stage: string;
  status: "ok" | "warning" | "error";
  detail?: string;
  suggestion?: string;
}

const SPACES: SpaceSpec[] = [
  {
    name: "Z-Image Turbo",
    id: "mrfakename/Z-Image-Turbo",
    endpoint: "/generate_image",
    parameters: [
      "prompt",
      "height",
      "width",
      "num_inference_steps",
      "seed",
      "randomize_seed",
    ],
  },
  {
    name: "Qwen Image Fast",
    id: "mcp-tools/Qwen-Image-Fast",
    endpoint: "/generate_image",
    parameters: [
      "prompt",
      "seed",
      "randomize_seed",
      "aspect_ratio",
      "guidance_scale",
      "num_inference_steps",
    ],
  },
  {
    name: "Qwen Image",
    id: "Qwen/Qwen-Image",
    endpoint: "/infer",
    parameters: [
      "prompt",
      "seed",
      "randomize_seed",
      "aspect_ratio",
      "guidance_scale",
      "num_inference_steps",
      "prompt_enhance",
    ],
  },
  {
    name: "Animagine XL 4.0",
    id: "Asahina2K/animagine-xl-4.0",
    endpoint: "/generate",
    parameters: [
      "prompt",
      "negative_prompt",
      "seed",
      "custom_width",
      "custom_height",
      "guidance_scale",
      "num_inference_steps",
      "sampler",
      "aspect_ratio_selector",
      "style_selector",
      "use_upscaler",
      "upscaler_strength",
      "upscale_by",
      "add_quality_tags",
    ],
  },
  {
    name: "Krea 2 Turbo",
    id: "krea/krea-2",
    endpoint: "/generate",
    parameters: [
      "prompt",
      "negative_prompt",
      "model",
      "steps",
      "guidance",
      "width",
      "height",
      "seed",
      "randomize",
    ],
  },
  {
    name: "FLUX Klein 9B KV",
    id: "black-forest-labs/FLUX-Klein-9B-KV",
    endpoint: "/generate",
    parameters: [
      "prompt",
      "input_images",
      "seed",
      "randomize_seed",
      "width",
      "height",
      "num_inference_steps",
      "prompt_upsampling",
    ],
  },
  {
    name: "Ideogram 4",
    id: "ideogram-ai/Ideogram4",
    endpoint: "/generate",
    parameters: [
      "prompt",
      "mode",
      "upsampler",
      "width",
      "height",
      "seed",
      "randomize_seed",
    ],
  },
  {
    name: "Qwen Image Edit Fast",
    id: "multimodalart/Qwen-Image-Edit-Fast",
    endpoint: "/infer",
    parameters: [
      "image",
      "prompt",
      "seed",
      "randomize_seed",
      "true_guidance_scale",
      "num_inference_steps",
      "rewrite_prompt",
    ],
  },
  {
    name: "Qwen Image Edit",
    id: "Qwen/Qwen-Image-Edit-2511",
    endpoint: "/infer",
    parameters: [
      "images",
      "prompt",
      "seed",
      "randomize_seed",
      "true_guidance_scale",
      "num_inference_steps",
      "height",
      "width",
      "rewrite_prompt",
    ],
  },
  {
    name: "FLUX.2 Klein 9B",
    id: "black-forest-labs/FLUX.2-klein-9B",
    endpoint: "/generate",
    parameters: [
      "prompt",
      "input_images",
      "mode_choice",
      "seed",
      "randomize_seed",
      "width",
      "height",
      "num_inference_steps",
      "guidance_scale",
      "prompt_upsampling",
    ],
  },
  {
    name: "FLUX.2 Klein 4B",
    id: "black-forest-labs/FLUX.2-klein-4B",
    endpoint: "/infer",
    parameters: [
      "prompt",
      "input_images",
      "mode_choice",
      "seed",
      "randomize_seed",
      "width",
      "height",
      "num_inference_steps",
      "guidance_scale",
      "prompt_upsampling",
    ],
  },
  {
    name: "ERNIE Image Turbo",
    id: "baidu/ERNIE-Image-Turbo",
    endpoint: "/generate_image",
    parameters: ["prompt", "size", "seed", "use_pe"],
  },
];

const REQUEST_TIMEOUT_MS = 20_000;

async function fetchJson(url: string) {
  let lastError: unknown;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch(url, {
        headers: { "User-Agent": "SeedImagine-Space-Monitor/1.0" },
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      return (await response.json()) as Record<string, unknown>;
    } catch (error) {
      lastError = error;
      if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 1_500));
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError;
}

function errorText(error: unknown) {
  if (error instanceof Error) {
    if (error.name === "AbortError") return "连接超时";
    return error.message;
  }
  return String(error);
}

async function checkSpace(spec: SpaceSpec): Promise<CheckResult> {
  let stage = "UNKNOWN";

  try {
    const metadata = await fetchJson(
      `https://huggingface.co/api/spaces/${spec.id}`
    );
    const runtime = metadata.runtime as { stage?: string } | undefined;
    stage = runtime?.stage || "UNKNOWN";
    const host =
      typeof metadata.host === "string"
        ? metadata.host
        : `https://${spec.id.toLowerCase().replace("/", "-")}.hf.space`;
    const config = await fetchJson(`${host}/config`);
    const apiPrefix =
      typeof config.api_prefix === "string" ? config.api_prefix : "";
    const infoPaths = Array.from(
      new Set([`${apiPrefix}/info`, "/info", "/gradio_api/info"])
    );

    let apiInfo: Record<string, unknown> | null = null;
    let infoError: unknown;
    for (const path of infoPaths) {
      try {
        apiInfo = await fetchJson(`${host}${path}`);
        break;
      } catch (error) {
        infoError = error;
      }
    }
    if (!apiInfo) throw infoError || new Error("无法读取 Gradio API 信息");

    const endpoints = apiInfo.named_endpoints as
      | Record<string, { parameters?: Array<{ parameter_name?: string }> }>
      | undefined;
    const endpoint = endpoints?.[spec.endpoint];
    if (!endpoint) {
      return {
        ...spec,
        stage,
        status: "error",
        detail: `接口 ${spec.endpoint} 已不存在`,
        suggestion: "暂停该模型，并更新 apiName。",
      };
    }

    const actualParameters = new Set(
      (endpoint.parameters || [])
        .map((parameter) => parameter.parameter_name)
        .filter((name): name is string => Boolean(name))
    );
    const missingParameters = spec.parameters.filter(
      (parameter) => !actualParameters.has(parameter)
    );
    if (missingParameters.length > 0) {
      return {
        ...spec,
        stage,
        status: "error",
        detail: `缺少参数：${missingParameters.join(", ")}`,
        suggestion: "暂停该模型，并更新请求参数。",
      };
    }

    if (stage !== "RUNNING") {
      return {
        ...spec,
        stage,
        status: "warning",
        detail: `运行状态为 ${stage}`,
        suggestion: "若持续异常，先移出自动 fallback。",
      };
    }

    return { ...spec, stage, status: "ok" };
  } catch (error) {
    return {
      ...spec,
      stage,
      status: "error",
      detail: errorText(error),
      suggestion: "检查 Space 状态；连续失败时先移出自动 fallback。",
    };
  }
}

async function checkAllSpaces() {
  const results: CheckResult[] = [];
  const concurrency = 4;

  for (let index = 0; index < SPACES.length; index += concurrency) {
    const batch = SPACES.slice(index, index + concurrency);
    results.push(...(await Promise.all(batch.map(checkSpace))));
  }

  return results;
}

function formatChinaTime(date: Date) {
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

function formatReport(results: CheckResult[]) {
  const healthy = results.filter((result) => result.status === "ok");
  const attention = results.filter((result) => result.status !== "ok");
  const lines = [
    "【SeedImagine HF Space 日检】",
    `时间：${formatChinaTime(new Date())}（北京时间）`,
    `结果：✅ ${healthy.length} 正常｜⚠️ ${attention.length} 需处理`,
    "",
  ];

  if (healthy.length > 0) {
    lines.push("✅ 正常");
    for (const result of healthy) {
      lines.push(`• ${result.name}｜${result.stage}｜${result.endpoint}`);
    }
  }

  if (attention.length > 0) {
    lines.push("", "⚠️ 需处理");
    for (const result of attention) {
      lines.push(
        `• ${result.name}`,
        `  Space：${result.id}`,
        `  问题：${result.detail || result.stage}`,
        `  建议：${result.suggestion || "检查 Space 与接口配置。"}`
      );
    }
  }

  lines.push("", "说明：只检查运行状态和接口契约，不执行图片生成。");
  return lines.join("\n");
}

async function sendFeishu(webhookUrl: string, text: string) {
  if (!webhookUrl) throw new Error("缺少 FEISHU_WEBHOOK_URL Secret");

  const response = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ msg_type: "text", content: { text } }),
  });
  const result = (await response.json().catch(() => ({}))) as {
    code?: number;
    StatusCode?: number;
    msg?: string;
    StatusMessage?: string;
  };
  const code = result.code ?? result.StatusCode ?? 0;
  if (!response.ok || code !== 0) {
    throw new Error(
      `飞书发送失败：${response.status} ${result.msg || result.StatusMessage || "unknown"}`
    );
  }
}

async function run(env: Env) {
  const results = await checkAllSpaces();
  await sendFeishu(env.FEISHU_WEBHOOK_URL, formatReport(results));
}

export default {
  async scheduled(
    _controller: unknown,
    env: Env,
    context: ExecutionContext
  ) {
    context.waitUntil(run(env));
  },
  async fetch() {
    return new Response("Not Found", { status: 404 });
  },
};
