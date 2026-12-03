import { ImageGeneration, ImageGenerationBatch } from "@/types/image-generation";
import { getSupabaseClient, getTableName } from "@/models/db";

export async function insertImageGenerationBatch(batch: ImageGenerationBatch) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("image_generation_batches"))
    .insert(batch)
    .select()
    .single();

  if (error) throw error;
  return data as ImageGenerationBatch;
}

export async function findImageGenerationBatchByUuid(uuid: string) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("image_generation_batches"))
    .select("*")
    .eq("uuid", uuid)
    .maybeSingle();

  if (error) throw error;
  return data as ImageGenerationBatch | null;
}

// 生产排查时按批次读取所有单图任务；单图表仍是唯一的结果与错误明细来源。
export async function getImageGenerationBatchItems(batchId: string) {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from(getTableName("image_generations"))
    .select("*")
    .eq("batch_id", batchId)
    .order("batch_index", { ascending: true });

  if (error) throw error;
  return (data || []) as ImageGeneration[];
}
