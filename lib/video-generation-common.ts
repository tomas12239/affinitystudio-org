import { getUuid } from "@/lib/hash";
import { newStorage } from "@/lib/storage";

export async function downloadAndUploadVideoToR2(sourceUrl: string, userUuid: string, taskId: string) {
  const response = await fetch(sourceUrl);
  if (!response.ok) throw new Error(`video_source_download_${response.status}`);
  const contentType = response.headers.get("content-type") || "video/mp4";
  const extension = contentType.includes("webm") ? "webm" : "mp4";
  const uploaded = await newStorage().uploadFile({ body: await response.arrayBuffer(), key: `generated-videos/${userUuid}/${taskId}-${getUuid()}.${extension}`, contentType, disposition: "inline" });
  if (!uploaded?.url) throw new Error("video_r2_upload_failed");
  return uploaded.url;
}
