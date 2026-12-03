import { getSupabaseClient, getTableName } from "./db";

export type BrandMigrationEntryPoint = "banner" | "modal" | "unknown";

export type BrandMigrationEventType = "clicked" | "arrived" | "signed_in";

export interface BrandMigrationEventInput {
  migration_id: string;
  user_uuid?: string;
  entry_point: BrandMigrationEntryPoint;
  event_type: BrandMigrationEventType;
}

export async function recordBrandMigrationEvent(
  input: BrandMigrationEventInput
) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("brand_migration_events"))
    .upsert(input, {
      onConflict: "migration_id,event_type",
      ignoreDuplicates: true,
    })
    .select("id,migration_id")
    .maybeSingle();

  if (error) throw error;
  return data;
}
