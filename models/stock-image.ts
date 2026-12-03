import { getSupabaseClient, getTableName } from "@/models/db";
import type {
  StockImageMatch,
  StockImageProvider,
} from "@/types/stock-image";

export async function insertStockImageMatch(match: StockImageMatch) {
  const { error } = await getSupabaseClient()
    .from(getTableName("image_generations"))
    .insert({
      uuid: match.uuid,
      user_uuid: match.user_uuid,
      generated_image_url: match.stored_image_url,
      r2_url: match.stored_image_url,
      theme: match.search_query,
      status: "completed",
      credits_used: 0,
      provider: match.provider,
      actual_provider: match.provider,
      model: "stock-image-search",
      actual_model: "stock-image-search",
      source_metadata: {
        delivery_type: "stock_image",
        country_code: match.country_code,
        provider: match.provider,
        provider_asset_id: match.provider_asset_id,
        provider_page_url: match.provider_page_url,
        provider_image_url: match.provider_image_url,
        stored_image_url: match.stored_image_url,
        author_name: match.author_name,
        author_url: match.author_url,
        license_url: match.license_url,
        prompt_hash: match.prompt_hash,
        search_query: match.search_query,
        aspect_ratio: match.aspect_ratio,
        source_width: match.source_width,
        source_height: match.source_height,
        rights_status: match.rights_status,
        authorization_note: match.authorization_note,
        attribution_text: match.attribution_text,
        attribution_url: match.attribution_url,
        attribution_required: match.attribution_required,
        standalone_delivery_allowed: match.standalone_delivery_allowed,
        request_id: match.request_id,
        client_request_id: match.client_request_id,
      },
      downloaded_at: null,
      created_at: match.created_at,
      updated_at: match.updated_at,
    });
  if (error) throw error;
}

export async function getStockImageMatch(
  matchUuid: string,
  userUuid: string,
) {
  const { data, error } = await getSupabaseClient()
    .from(getTableName("image_generations"))
    .select("uuid, generated_image_url, source_metadata")
    .eq("uuid", matchUuid)
    .eq("user_uuid", userUuid)
    .eq("status", "completed")
    .contains("source_metadata", { delivery_type: "stock_image" })
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function getSeenStockAssetIds(
  userUuid: string,
  provider: StockImageProvider,
) {
  const { data, error } = await getSupabaseClient()
    .from(getTableName("image_generations"))
    .select("source_metadata")
    .eq("user_uuid", userUuid)
    .contains("source_metadata", {
      delivery_type: "stock_image",
      provider,
    })
    .limit(1000);
  if (error) throw error;

  return new Set(
    (data || []).flatMap((item) => {
      const assetId = item.source_metadata?.provider_asset_id;
      return assetId === undefined || assetId === null
        ? []
        : [String(assetId)];
    }),
  );
}

export async function markStockImageDownloaded(
  matchUuid: string,
  userUuid: string,
) {
  const client = getSupabaseClient();
  const { data: existing, error: findError } = await client
    .from(getTableName("image_generations"))
    .select("uuid, downloaded_at")
    .eq("uuid", matchUuid)
    .eq("user_uuid", userUuid)
    .contains("source_metadata", { delivery_type: "stock_image" })
    .maybeSingle();
  if (findError) throw findError;
  if (!existing) return false;
  if (existing.downloaded_at) return true;

  const now = new Date().toISOString();
  const { data, error } = await client
    .from(getTableName("image_generations"))
    .update({ downloaded_at: now, updated_at: now })
    .eq("uuid", matchUuid)
    .eq("user_uuid", userUuid)
    .is("downloaded_at", null)
    .select("uuid")
    .maybeSingle();
  if (error) throw error;
  if (data) return true;

  // A concurrent download may have set the timestamp after our first read.
  // Keep the endpoint idempotent instead of reporting a false 404.
  const { data: current, error: currentError } = await client
    .from(getTableName("image_generations"))
    .select("uuid")
    .eq("uuid", matchUuid)
    .eq("user_uuid", userUuid)
    .not("downloaded_at", "is", null)
    .contains("source_metadata", { delivery_type: "stock_image" })
    .maybeSingle();
  if (currentError) throw currentError;
  return Boolean(current);
}
