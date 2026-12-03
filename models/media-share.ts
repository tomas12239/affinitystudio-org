import { getSupabaseClient, getTableName } from "@/models/db";
import type { MediaShare } from "@/types/media-share";

export async function insertMediaShare(
  share: Omit<MediaShare, "created_at" | "updated_at">,
) {
  const { data, error } = await getSupabaseClient()
    .from(getTableName("media_shares"))
    .insert(share)
    .select("*")
    .single();

  if (error) throw error;
  return data as MediaShare;
}

export async function findActiveMediaShare(shareId: string) {
  const { data, error } = await getSupabaseClient()
    .from(getTableName("media_shares"))
    .select("*")
    .eq("share_id", shareId)
    .eq("status", "active")
    .maybeSingle();

  if (error) throw error;
  return (data as MediaShare | null) || null;
}

export async function countRecentMediaShares(input: {
  userUuid?: string;
  deviceHash?: string;
  since: string;
}) {
  let query = getSupabaseClient()
    .from(getTableName("media_shares"))
    .select("share_id", { count: "exact", head: true })
    .gte("created_at", input.since);

  if (input.userUuid) {
    query = query.eq("creator_user_uuid", input.userUuid);
  } else if (input.deviceHash) {
    query = query.eq("creator_device_hash", input.deviceHash);
  } else {
    return 0;
  }

  const { count, error } = await query;
  if (error) throw error;
  return count || 0;
}
