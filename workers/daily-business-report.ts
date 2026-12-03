type JsonRecord = Record<string, unknown>;

interface ReportState {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
}

interface Env {
  SITE_NAME?: string;
  SITE_DOMAIN?: string;
  DB_TABLE_PREFIX?: string;
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  FEISHU_WEBHOOK_URL: string;
  FEISHU_WEBHOOK_SECRET?: string;
  DAILY_REPORT_MANUAL_TOKEN: string;
  REPORT_STATE?: ReportState;
}

interface ReportWindow {
  reportDate: string;
  startUtc: string;
  endUtc: string;
  startBeijing: string;
  endBeijing: string;
}

const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const PAGE_SIZE = 1000;

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number(value.replace(/[,%]/g, ""));
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function truncate(value: unknown, maxLength = 180): string {
  const text = value instanceof Error ? value.message : String(value || "");
  return text.length > maxLength ? `${text.slice(0, maxLength)}...` : text;
}

function formatInteger(value: number): string {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value);
}

function formatPercent(numerator: number, denominator: number): string {
  if (!denominator) return "0.0%";
  return `${((numerator / denominator) * 100).toFixed(1)}%`;
}

function formatMoney(cents: number, currency = "USD"): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency.toUpperCase() || "USD",
    }).format(cents / 100);
  } catch {
    return `${currency.toUpperCase() || "USD"} ${(cents / 100).toFixed(2)}`;
  }
}

function countBy(rows: JsonRecord[], resolver: (row: JsonRecord) => string) {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const label = resolver(row) || "未知";
    counts.set(label, (counts.get(label) || 0) + 1);
  }
  return [...counts.entries()]
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
}

function previousBeijingDate(now = new Date()): string {
  const beijingNow = new Date(now.getTime() + BEIJING_OFFSET_MS);
  const previous = new Date(
    Date.UTC(
      beijingNow.getUTCFullYear(),
      beijingNow.getUTCMonth(),
      beijingNow.getUTCDate()
    ) - DAY_MS
  );
  return previous.toISOString().slice(0, 10);
}

function buildReportWindow(reportDate = previousBeijingDate()): ReportWindow {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(reportDate)) {
    throw new Error("report_date_must_be_yyyy_mm_dd");
  }
  const [year, month, day] = reportDate.split("-").map(Number);
  const beijingMidnightAsUtc = Date.UTC(year, month - 1, day);
  const start = beijingMidnightAsUtc - BEIJING_OFFSET_MS;
  const end = start + DAY_MS;
  const nextDate = new Date(beijingMidnightAsUtc + DAY_MS).toISOString().slice(0, 10);
  return {
    reportDate,
    startUtc: new Date(start).toISOString(),
    endUtc: new Date(end).toISOString(),
    startBeijing: `${reportDate} 00:00`,
    endBeijing: `${nextDate} 00:00`,
  };
}

function tableName(env: Env, suffix: string): string {
  return `${env.DB_TABLE_PREFIX || "dreaminai_"}${suffix}`;
}

async function supabaseRows(
  env: Env,
  suffix: string,
  select: string,
  filters: Record<string, string | string[]>,
  maxPages = 20
): Promise<JsonRecord[]> {
  const rows: JsonRecord[] = [];
  for (let page = 0; page < maxPages; page += 1) {
    const url = new URL(`/rest/v1/${tableName(env, suffix)}`, env.SUPABASE_URL);
    url.searchParams.set("select", select);
    Object.entries(filters).forEach(([key, value]) => {
      const values = Array.isArray(value) ? value : [value];
      values.forEach((item) => url.searchParams.append(key, item));
    });
    const response = await fetch(url, {
      headers: {
        apikey: env.SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
        "Range-Unit": "items",
        Range: `${page * PAGE_SIZE}-${(page + 1) * PAGE_SIZE - 1}`,
      },
    });
    const body = await response.text();
    if (!response.ok) {
      throw new Error(`supabase_${suffix}_${response.status}:${truncate(body, 400)}`);
    }
    const pageRows = JSON.parse(body) as JsonRecord[];
    rows.push(...pageRows);
    if (pageRows.length < PAGE_SIZE) break;
  }
  return rows;
}

function normalizeSource(value: unknown): string {
  return String(value || "").trim().toLowerCase();
}

function sourceLabel(row: JsonRecord): string {
  const values = [
    row.acquisition_source,
    row.source_type,
    row.utm_source,
    row.first_referrer_domain,
    row.referrer,
    row.first_landing_page,
    row.landing_path,
    row.utm_medium,
    row.gclid ? "gclid" : "",
  ]
    .map(normalizeSource)
    .filter(Boolean);
  const joined = values.join(" ");
  if (!joined) return "未知/直接";
  if (joined.includes("google") || joined.includes("adwords") || joined.includes("gclid")) return "Google";
  if (joined.includes("bing") || joined.includes("microsoft") || joined.includes("msads")) return "Bing";
  if (joined.includes("yahoo")) return "Yahoo";
  if (joined.includes("duckduckgo") || joined.includes("ddg")) return "DuckDuckGo";
  if (joined.includes("baidu")) return "Baidu";
  if (joined.includes("yandex")) return "Yandex";
  if (joined.includes("brave")) return "Brave";
  if (joined.includes("facebook") || joined === "fb") return "Facebook";
  if (joined.includes("instagram")) return "Instagram";
  if (joined.includes("tiktok")) return "TikTok";
  if (joined.includes("utm") || joined.includes("cpc") || joined.includes("ppc")) return "UTM/其他广告";
  if (values[0] === "direct") return "direct";
  if (values[0] === "referral") return "referral";
  return values[0];
}

function deviceLabel(value: unknown): string {
  const text = normalizeSource(value);
  if (!text) return "未知";
  if (["pc", "desktop", "computer"].includes(text) || text.includes("windows") || text.includes("mac")) return "电脑";
  if (text.includes("mobile") || text.includes("phone") || text.includes("iphone") || text.includes("android")) return "手机";
  if (text.includes("tablet") || text.includes("ipad")) return "平板";
  return text;
}

function userKey(order: JsonRecord): string {
  const uuid = asString(order.user_uuid).trim();
  if (uuid) return `uuid:${uuid}`;
  const email = asString(order.user_email || order.paid_email).trim().toLowerCase();
  return email ? `email:${email}` : "";
}

interface GrantUsageConversion {
  credits: number;
  grantRows: number;
  grantUsers: number;
  imageUsers: number;
  videoUsers: number;
  anyMediaUsers: number;
  bothImageAndVideoUsers: number;
  onlyImageUsers: number;
  onlyVideoUsers: number;
  neitherUsers: number;
  imageGenerationCount: number;
  videoTaskCount: number;
}

function uniqueUserSet(rows: JsonRecord[]): Set<string> {
  return new Set(rows.map((row) => asString(row.user_uuid)).filter(Boolean));
}

function buildGrantUsageConversion(
  credits: number,
  creditRows: JsonRecord[],
  imageRows: JsonRecord[],
  videoRows: JsonRecord[]
): GrantUsageConversion {
  const grantRows = creditRows.filter((row) => asNumber(row.credits) === credits);
  const grantUsers = uniqueUserSet(grantRows);
  const imageUsers = uniqueUserSet(
    imageRows.filter((row) => grantUsers.has(asString(row.user_uuid)))
  );
  const videoUsers = uniqueUserSet(
    videoRows.filter((row) => grantUsers.has(asString(row.user_uuid)))
  );
  let bothImageAndVideoUsers = 0;
  let onlyImageUsers = 0;
  let onlyVideoUsers = 0;
  let neitherUsers = 0;

  for (const userUuid of grantUsers) {
    const hasImage = imageUsers.has(userUuid);
    const hasVideo = videoUsers.has(userUuid);
    if (hasImage && hasVideo) bothImageAndVideoUsers += 1;
    else if (hasImage) onlyImageUsers += 1;
    else if (hasVideo) onlyVideoUsers += 1;
    else neitherUsers += 1;
  }

  return {
    credits,
    grantRows: grantRows.length,
    grantUsers: grantUsers.size,
    imageUsers: imageUsers.size,
    videoUsers: videoUsers.size,
    anyMediaUsers: new Set([...imageUsers, ...videoUsers]).size,
    bothImageAndVideoUsers,
    onlyImageUsers,
    onlyVideoUsers,
    neitherUsers,
    imageGenerationCount: imageRows.filter((row) => grantUsers.has(asString(row.user_uuid))).length,
    videoTaskCount: videoRows.filter((row) => grantUsers.has(asString(row.user_uuid))).length,
  };
}

async function collectReportData(env: Env, window: ReportWindow) {
  const createdFilters = {
    created_at: [`gte.${window.startUtc}`, `lt.${window.endUtc}`],
  };
  const [
    users,
    ordersCreated,
    ordersPaid,
    allUsers,
    allPaidOrders,
    creditRows,
    imageGenerations,
    videoTasks,
  ] = await Promise.all([
    supabaseRows(
      env,
      "users",
      "uuid,created_at,source_type,utm_source,utm_medium,gclid,first_referrer_domain,first_landing_page,device_type,country_code,country_name",
      createdFilters
    ),
    supabaseRows(
      env,
      "orders",
      "order_no,status,amount,currency,user_uuid,user_email,paid_email,payment_provider,product_id,product_name,source_type,utm_source,utm_medium,gclid,referrer,landing_path,device_type,created_at,paid_at",
      createdFilters
    ),
    supabaseRows(
      env,
      "orders",
      "order_no,status,amount,currency,user_uuid,user_email,paid_email,payment_provider,product_id,product_name,source_type,utm_source,utm_medium,gclid,referrer,landing_path,device_type,created_at,paid_at",
      {
        status: "eq.paid",
        paid_at: [`gte.${window.startUtc}`, `lt.${window.endUtc}`],
      }
    ),
    supabaseRows(env, "users", "uuid", {}, 100),
    supabaseRows(env, "orders", "order_no,status,amount,currency,user_uuid,user_email,paid_email", { status: "eq.paid" }, 100),
    supabaseRows(
      env,
      "credits",
      "trans_no,created_at,user_uuid,trans_type,credits",
      createdFilters
    ),
    supabaseRows(
      env,
      "image_generations",
      "uuid,user_uuid,status,created_at",
      createdFilters
    ),
    supabaseRows(
      env,
      "video_tasks",
      "id,user_uuid,status,created_at",
      createdFilters
    ),
  ]);

  const userByUuid = new Map(users.map((user) => [asString(user.uuid), user]));
  const paidUserKeys = new Set(ordersPaid.map(userKey).filter(Boolean));
  const paidAmount = ordersPaid.reduce((sum, order) => sum + asNumber(order.amount), 0);
  const currency = asString(ordersPaid[0]?.currency || "USD") || "USD";
  const cumulativePaidAmount = allPaidOrders.reduce((sum, order) => sum + asNumber(order.amount), 0);
  const paidSources = countBy(ordersPaid, (order) => {
    const user = userByUuid.get(asString(order.user_uuid));
    return sourceLabel(user || order);
  });

  return {
    users,
    ordersCreated,
    ordersPaid,
    registeredTotal: allUsers.length,
    paidOrdersTotal: allPaidOrders.length,
    paidAmount,
    paidAmountFormatted: formatMoney(paidAmount, currency),
    cumulativePaidAmountFormatted: formatMoney(cumulativePaidAmount, currency),
    paidUserCount: paidUserKeys.size,
    grantUsageConversions: [
      buildGrantUsageConversion(30, creditRows, imageGenerations, videoTasks),
      buildGrantUsageConversion(60, creditRows, imageGenerations, videoTasks),
    ],
    userSources: countBy(users, sourceLabel),
    orderUserSources: paidSources,
    devices: countBy(users, (row) => deviceLabel(row.device_type)),
    products: countBy(ordersPaid, (row) => asString(row.product_name || row.product_id) || "未知产品"),
    paymentProviders: countBy(ordersPaid, (row) => asString(row.payment_provider) || "未知渠道"),
    countries: countBy(users, (row) => asString(row.country_name || row.country_code) || "未知国家"),
  };
}

function listWithPercent(rows: Array<{ label: string; value: number }>, total: number, limit = 8): string {
  if (!rows.length) return "无数据";
  return rows
    .slice(0, limit)
    .map((row) => `• ${row.label}：${formatInteger(row.value)}（${formatPercent(row.value, total)}）`)
    .join("\n");
}

function listCounts(rows: Array<{ label: string; value: number }>, limit = 8): string {
  if (!rows.length) return "无数据";
  return rows
    .slice(0, limit)
    .map((row) => `• ${row.label}：${formatInteger(row.value)}`)
    .join("\n");
}

function renderGrantUsageConversion(rows: GrantUsageConversion[]): string {
  const content = rows.map((row) => {
    if (!row.grantUsers) {
      return `**${row.credits} 积分用户**：发放用户 **0**｜生成过图片或视频 **0 / 0**`;
    }
    return [
      `**${row.credits} 积分用户**：发放用户 **${formatInteger(row.grantUsers)}**｜生成过图片或视频 **${formatInteger(row.anyMediaUsers)} / ${formatInteger(row.grantUsers)}**（${formatPercent(row.anyMediaUsers, row.grantUsers)}）`,
      `图片和视频都生成 **${formatInteger(row.bothImageAndVideoUsers)}**｜只生成图片 **${formatInteger(row.onlyImageUsers)}**｜只生成视频 **${formatInteger(row.onlyVideoUsers)}**｜都没生成 **${formatInteger(row.neitherUsers)}**`,
      `图片生成 **${formatInteger(row.imageGenerationCount)}** 次｜视频任务 **${formatInteger(row.videoTaskCount)}** 次`,
    ].join("\n");
  });
  return content.join("\n\n");
}

function cardSection(title: string, content: string): JsonRecord {
  return {
    tag: "div",
    text: {
      tag: "lark_md",
      content: `**${title}**\n${content}`,
    },
  };
}

function renderFeishuCard(env: Env, window: ReportWindow, data: Awaited<ReturnType<typeof collectReportData>>): JsonRecord {
  const siteName = env.SITE_NAME || "Dreamina AI";
  const knownDevices = data.devices.filter((row) => row.label !== "未知");
  const knownDeviceTotal = knownDevices.reduce((sum, row) => sum + row.value, 0);
  const desktop = knownDevices.find((row) => row.label === "电脑")?.value || 0;
  const mobile = knownDevices.find((row) => row.label === "手机")?.value || 0;

  return {
    config: { wide_screen_mode: true },
    header: {
      template: data.ordersPaid.length ? "green" : "blue",
      title: {
        tag: "plain_text",
        content: `${siteName} 日报｜${window.reportDate}`,
      },
    },
    elements: [
      cardSection("统计口径", `北京时间 ${window.startBeijing} - ${window.endBeijing}`),
      cardSection(
        "业务总览",
        [
          `注册 **${formatInteger(data.users.length)}**｜累计注册 **${formatInteger(data.registeredTotal)}**`,
          `创建订单 **${formatInteger(data.ordersCreated.length)}**｜支付订单 **${formatInteger(data.ordersPaid.length)}**｜下单用户 **${formatInteger(data.paidUserCount)}**`,
          `实收 **${data.paidAmountFormatted}**｜累计支付订单 **${formatInteger(data.paidOrdersTotal)}**｜累计实收 **${data.cumulativePaidAmountFormatted}**`,
        ].join("\n")
      ),
      cardSection("赠送积分用户生成转化", renderGrantUsageConversion(data.grantUsageConversions)),
      cardSection("注册用户来源", listWithPercent(data.userSources, data.users.length)),
      cardSection("下单用户来源", listCounts(data.orderUserSources)),
      cardSection(
        "设备分布",
        [
          listWithPercent(data.devices, data.users.length),
          knownDeviceTotal
            ? `\n只看已识别设备：电脑 ${formatPercent(desktop, knownDeviceTotal)}｜手机 ${formatPercent(mobile, knownDeviceTotal)}`
            : "\n只看已识别设备：无数据",
        ].join("\n")
      ),
      cardSection("渠道来源", listCounts(data.paymentProviders)),
      cardSection("支付产品", listCounts(data.products)),
      cardSection("国家/地区 Top", listWithPercent(data.countries, data.users.length, 6)),
      cardSection(
        "说明",
        "direct 表示没有 UTM/referrer 或来源被浏览器、搜索 App、登录跳转截断，不等于主动推广。"
      ),
    ],
  };
}

async function signFeishu(timestamp: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(`${timestamp}\n${secret}`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", key, new Uint8Array());
  return btoa(String.fromCharCode(...new Uint8Array(signature)));
}

async function sendFeishu(env: Env, card: JsonRecord): Promise<void> {
  const payload: JsonRecord = { msg_type: "interactive", card };
  if (env.FEISHU_WEBHOOK_SECRET) {
    const timestamp = Math.floor(Date.now() / 1000).toString();
    payload.timestamp = timestamp;
    payload.sign = await signFeishu(timestamp, env.FEISHU_WEBHOOK_SECRET);
  }
  const response = await fetch(env.FEISHU_WEBHOOK_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const body = await response.text();
  let result: JsonRecord = {};
  try {
    result = JSON.parse(body) as JsonRecord;
  } catch {
    if (response.ok) throw new Error("feishu_invalid_json_response");
  }
  const code = asNumber(result.code ?? result.StatusCode);
  const message = asString(result.msg ?? result.StatusMessage) || body;
  if (!response.ok || code !== 0) {
    throw new Error(`feishu_send_failed_${response.status}_${code}:${truncate(message, 240)}`);
  }
}

async function runDailyReport(
  env: Env,
  options: { reportDate?: string; force?: boolean; dryRun?: boolean } = {}
) {
  const window = buildReportWindow(options.reportDate);
  const stateKey = `${env.SITE_DOMAIN || "dreaminai.art"}:daily-report:${window.reportDate}`;
  if (env.REPORT_STATE && !options.force && !options.dryRun) {
    const existing = await env.REPORT_STATE.get(stateKey);
    if (existing) return { status: "duplicate_skipped", window };
  }

  const data = await collectReportData(env, window);
  const card = renderFeishuCard(env, window, data);
  if (!options.dryRun) {
    await sendFeishu(env, card);
    if (env.REPORT_STATE) {
      await env.REPORT_STATE.put(
        stateKey,
        JSON.stringify({ sentAt: new Date().toISOString(), reportDate: window.reportDate }),
        { expirationTtl: 45 * 24 * 60 * 60 }
      );
    }
  }
  return {
    status: options.dryRun ? "preview_generated" : "feishu_sent",
    window,
    summary: {
      users: data.users.length,
      ordersCreated: data.ordersCreated.length,
      ordersPaid: data.ordersPaid.length,
      paidUsers: data.paidUserCount,
      paidAmount: data.paidAmountFormatted,
    },
    preview: options.dryRun ? { card } : undefined,
  };
}

function bearerToken(request: Request): string {
  return (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/health") {
      return Response.json({
        ok: true,
        service: "dreamina-ai-daily-report",
        schedule: "0 23 * * * (UTC) / 北京时间每天 07:00",
      });
    }
    if (request.method !== "POST" || url.pathname !== "/run") {
      return Response.json({ error: "not_found" }, { status: 404 });
    }
    if (
      !env.DAILY_REPORT_MANUAL_TOKEN ||
      bearerToken(request) !== String(env.DAILY_REPORT_MANUAL_TOKEN).trim()
    ) {
      return Response.json({ error: "unauthorized" }, { status: 401 });
    }
    try {
      const result = await runDailyReport(env, {
        reportDate: url.searchParams.get("date") || undefined,
        force: url.searchParams.get("force") === "1",
        dryRun: url.searchParams.get("dryRun") === "1",
      });
      return Response.json(result);
    } catch (error) {
      return Response.json(
        { error: "daily_report_failed", detail: truncate(error, 500) },
        { status: 500 }
      );
    }
  },

  async scheduled(
    _event: unknown,
    env: Env,
    ctx: { waitUntil(promise: Promise<unknown>): void }
  ) {
    ctx.waitUntil(
      runDailyReport(env).catch((error) => {
        console.error("[DailyBusinessReport]", {
          event: "scheduled_run_failed",
          error: truncate(error, 500),
        });
        throw error;
      })
    );
  },
};
