import { NextRequest, NextResponse } from "next/server";
import { getSupabaseClient, getTableName } from "@/models/db";
import { normalizeBillingContext } from "@/lib/credit-billing-context";
import { getVideoFallbackCredits } from "@/lib/video-credit-fallback";

export const runtime = "nodejs";
const CREDIT_RULE_TIMEOUT_MS = 2_500;
const CREDIT_RULE_CACHE_TTL_MS = 60_000;
const creditRuleCache = new Map<string, { expiresAt: number; data: unknown[]; source: string }>();

function fallback(model: string, resolution: string, duration: string, generationType: string, billingContext: string) {
  const credits = getVideoFallbackCredits({ model, resolution, duration, billingContext });
  return credits === undefined ? [] : [{ id: -1, rule_type: "video_generation", generation_type: generationType, model_type: model, resolution, duration, quality: "standard", credits_consumed: credits, is_active: true, billing_context: billingContext }];
}

async function withTimeout<T>(promise: PromiseLike<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(promise),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("credit_rules_query_timeout")), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const type = q.get("type"); const generationType = q.get("generation_type") || "text_to_video";
  const model = q.get("model_type") || ""; const resolution = q.get("resolution") || ""; const duration = q.get("duration") || "";
  const billingContext = normalizeBillingContext(q.get("billing_context"));
  if (type !== "video_generation" || !model || !resolution || !duration) return NextResponse.json({ error: "invalid_credit_rule_query" }, { status: 400 });
  const cacheKey = [type, generationType, model, resolution, duration, q.get("quality") || "standard", billingContext].join("|");
  const cached = creditRuleCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return NextResponse.json(cached.data, { headers: { "x-credit-rules-source": `cache-${cached.source}` } });
  }
  try {
    const db = getSupabaseClient();
    let query = db.from(getTableName("credit_rules")).select("*").eq("rule_type", type).eq("generation_type", generationType).eq("model_type", model).eq("resolution", resolution).eq("duration", duration).eq("quality", q.get("quality") || "standard").eq("is_active", true);
    let result = await withTimeout(query.eq("billing_context", billingContext), CREDIT_RULE_TIMEOUT_MS);
    if (result.error && /billing_context|schema cache|column/i.test(`${result.error.message} ${result.error.details || ""}`)) result = await withTimeout(query, CREDIT_RULE_TIMEOUT_MS);
    if (result.error) throw result.error;
    if (result.data?.length) {
      creditRuleCache.set(cacheKey, { expiresAt: Date.now() + CREDIT_RULE_CACHE_TTL_MS, data: result.data, source: "db" });
      return NextResponse.json(result.data, { headers: { "x-credit-rules-source": "db" } });
    }
  } catch (error) {
    console.warn("video credit-rule query failed; using restricted fallback", error instanceof Error ? error.message : error);
  }
  const fallbackData = fallback(model, resolution, duration, generationType, billingContext);
  creditRuleCache.set(cacheKey, { expiresAt: Date.now() + 15_000, data: fallbackData, source: "fallback" });
  return NextResponse.json(fallbackData, { headers: { "x-credit-rules-source": "fallback" } });
}
