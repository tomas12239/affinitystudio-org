import "server-only";
import { getSupabaseClient as getHostSupabaseClient } from "@/models/db";
export { getTableName } from "@/models/db";
export { getUserUuid } from "@/services/user";
export function getSupabaseClient() {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("Browser tool diagnostics require a server-side service role key");
  return getHostSupabaseClient();
}
