import { getVideoFallbackCredits } from "@/lib/video-credit-fallback";
import { getSupabaseClient, getTableName } from "@/models/db";

type VideoRule = { credits_consumed: number };
const RULE_TIMEOUT_MS = 2_500;
const cache = new Map<string, { expiresAt: number; value: VideoRule | null }>();

export async function getVideoCreditRule(input: {
  model: string;
  generationType: string;
  resolution: string;
  duration: string;
  billingContext: string;
}) {
  const { model, generationType, resolution, duration, billingContext } = input;
  const cacheKey = [model, generationType, resolution, duration, billingContext].join("|");
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.value;
  const db = getSupabaseClient();
  const baseQuery = db
    .from(getTableName("credit_rules"))
    .select("credits_consumed")
    .eq("rule_type", "video_generation")
    .eq("generation_type", generationType)
    .eq("model_type", model)
    .eq("resolution", resolution)
    .eq("duration", duration)
    .eq("quality", "standard")
    .eq("is_active", true)
    .limit(1);
  const runWithTimeout = async <T,>(operation: PromiseLike<T>): Promise<T> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        Promise.resolve(operation),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("credit_rules_query_timeout")), RULE_TIMEOUT_MS);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  };
  try {
    let result = await runWithTimeout(
      baseQuery.eq("billing_context", billingContext).maybeSingle(),
    );
    if (
      result.error &&
      /billing_context|schema cache|column/i.test(
        `${result.error.message} ${result.error.details || ""}`,
      )
    ) {
      result = await runWithTimeout(baseQuery.maybeSingle());
    }
    if (result.error) throw result.error;
    const fallbackCredits = getVideoFallbackCredits({
      model,
      resolution,
      duration,
      billingContext,
    });
    const value =
      (result.data as VideoRule | null) ||
      (fallbackCredits !== undefined
        ? { credits_consumed: fallbackCredits }
        : null);
    cache.set(cacheKey, { expiresAt: Date.now() + 60_000, value });
    return value;
  } catch (error) {
    console.warn(
      "[VideoCreditRule] query failed; using restricted fallback",
      error instanceof Error ? error.message : String(error),
    );
    const fallback = getVideoFallbackCredits({
      model,
      resolution,
      duration,
      billingContext,
    });
    const value = fallback ? { credits_consumed: fallback } : null;
    cache.set(cacheKey, { expiresAt: Date.now() + 15_000, value });
    return value;
  }
}
