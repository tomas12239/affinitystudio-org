import { createClient } from "@supabase/supabase-js";
import { getTableName } from "@/models/db";
import type { AnnualChange } from "@/lib/billing/annual-policy";

export function billingDb() {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY)
    throw new Error("BILLING_ADMIN_NOT_CONFIGURED");
  return createClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false } },
  );
}
export async function getChange(id: string) {
  const { data, error } = await billingDb()
    .from(getTableName("annual_changes"))
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data as AnnualChange | null;
}
export async function latestChange(subscriptionId: string) {
  const { data, error } = await billingDb()
    .from(getTableName("annual_changes"))
    .select("*")
    .eq("subscription_id", subscriptionId)
    .neq("state", "quoted")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data as AnnualChange | null;
}
export async function saveChange(id: string, patch: Partial<AnnualChange>) {
  let query = billingDb()
    .from(getTableName("annual_changes"))
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", id);
  // A paid webhook may win the race against an API response. Never downgrade it.
  if (patch.state && patch.state !== "applied")
    query = query.neq("state", "applied");
  const { error } = await query;
  if (error) throw error;
}
export async function withBillingLock<T>(
  key: string,
  fn: () => Promise<T>,
): Promise<T> {
  const token = crypto.randomUUID();
  const db = billingDb();
  const { data, error } = await db.rpc(getTableName("acquire_billing_lock"), {
    p_key: key,
    p_token: token,
  });
  if (error) throw error;
  if (!data) throw new Error("CHANGE_IN_PROGRESS");
  try {
    return await fn();
  } finally {
    const { error: releaseError } = await db.rpc(
      getTableName("release_billing_lock"),
      { p_key: key, p_token: token },
    );
    if (releaseError) console.error("billing lock release failed", { key });
  }
}
