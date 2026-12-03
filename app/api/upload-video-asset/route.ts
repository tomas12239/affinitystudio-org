import { NextRequest, NextResponse } from "next/server";
import { getUserUuid } from "@/services/user";
import { getUuid } from "@/lib/hash";
import { newStorage } from "@/lib/storage";
import { isSupportedSeedanceReferenceAudioFile } from "@/lib/video-model-config";

export const runtime = "nodejs";

// upload-image performance telemetry for AI video reference assets.
const IMAGE_LIMIT = 20 * 1024 * 1024;
const AUDIO_LIMIT = 15 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

const sizeBucket = (bytes: number) => {
  if (bytes < 1024 * 1024) return "<1 MB";
  if (bytes < 5 * 1024 * 1024) return "1–5 MB";
  if (bytes < 10 * 1024 * 1024) return "5–10 MB";
  return ">=10 MB";
};

const storageErrorCode = (error: unknown) => {
  const message = error instanceof Error ? error.message.toLowerCase() : "";
  if (/timeout|aborted/.test(message)) return "timeout";
  if (/429|rate.?limit/.test(message)) return "rate_limited";
  if (/upload failed: 5\d\d/.test(message)) return "r2_5xx";
  if (/endpoint|access.?key|secret.?key|bucket/.test(message)) {
    return "configuration";
  }
  if (/fetch|network|socket|connect/.test(message)) return "network";
  return "r2_upload";
};

export async function POST(request: NextRequest) {
  const startedAt = Date.now();
  let authMs = 0;
  let parseMs = 0;
  let bufferMs = 0;
  let r2Ms = 0;
  let sizeBytes = 0;
  let contentType = "unknown";
  let kind: "image" | "audio" | "unknown" = "unknown";
  let attempts = 0;
  let authenticated = false;
  let terminalLogged = false;

  const logTerminal = (
    result: "success" | "failure",
    status: number,
    errorCode?: string,
  ) => {
    if (terminalLogged) return;
    terminalLogged = true;
    console.info("[UPLOAD_IMAGE_METRIC]", {
      context: "video_asset",
      kind,
      result,
      status,
      duration_ms: Date.now() - startedAt,
      auth_ms: authMs,
      parse_ms: parseMs,
      buffer_ms: bufferMs,
      r2_ms: r2Ms,
      size_bytes: sizeBytes,
      size_bucket: sizeBucket(sizeBytes),
      content_type: contentType,
      attempts,
      authenticated,
      ...(errorCode ? { error_code: errorCode } : {}),
    });
  };

  const failure = (error: string, status: number) => {
    logTerminal("failure", status, error);
    return NextResponse.json({ success: false, error }, { status });
  };

  const authStartedAt = Date.now();
  let userUuid: string | null = null;
  try {
    userUuid = await getUserUuid();
  } catch {
    // Reference uploads may happen immediately before an OAuth redirect.
    // Generation itself remains authenticated in /api/generate-video.
    userUuid = null;
  }
  authMs = Date.now() - authStartedAt;
  authenticated = Boolean(userUuid);

  let data: FormData;
  const parseStartedAt = Date.now();
  try {
    data = await request.formData();
  } catch {
    parseMs = Date.now() - parseStartedAt;
    return failure("invalid_form_data", 400);
  }
  parseMs = Date.now() - parseStartedAt;

  const file = data.get("file");
  if (!(file instanceof File)) return failure("no_file", 400);

  sizeBytes = file.size;
  contentType = file.type || "unknown";
  kind = file.type.startsWith("audio/")
    ? "audio"
    : file.type.startsWith("image/")
      ? "image"
      : "unknown";

  if (kind === "unknown") return failure("invalid_file_type", 400);
  if (kind === "image" && !ALLOWED_IMAGE_TYPES.has(file.type)) {
    return failure("unsupported_image_format", 415);
  }
  const modelType = String(data.get("modelType") || "");
  if (kind === "audio" && !isSupportedSeedanceReferenceAudioFile(file.name, file.type, modelType)) {
    return failure("unsupported_audio_format", 415);
  }
  if (file.size > (kind === "audio" ? AUDIO_LIMIT : IMAGE_LIMIT)) {
    return failure("file_too_large", 413);
  }

  const ext =
    file.name.split(".").pop()?.replace(/[^a-z0-9]/gi, "") ||
    (kind === "audio" ? "mp3" : "png");

  try {
    const bufferStartedAt = Date.now();
    const body = await file.arrayBuffer();
    bufferMs = Date.now() - bufferStartedAt;

    const r2StartedAt = Date.now();
    attempts = 1;
    const uploaded = await newStorage().uploadFile({
      body,
      key: `video-inputs/${userUuid || "anon"}/${kind}-${getUuid()}.${ext}`,
      contentType: file.type,
      disposition: "inline",
    });
    r2Ms = Date.now() - r2StartedAt;

    if (!uploaded?.url) {
      logTerminal("failure", 502, "r2_missing_url");
      return NextResponse.json(
        { success: false, error: "upload_failed" },
        { status: 502 },
      );
    }

    logTerminal("success", 200);
    return NextResponse.json({ success: true, url: uploaded.url, kind });
  } catch (error) {
    if (attempts > 0 && r2Ms === 0) {
      // Includes the failed R2 request without exposing its raw error.
      r2Ms = Math.max(
        0,
        Date.now() - startedAt - authMs - parseMs - bufferMs,
      );
    }
    logTerminal("failure", 502, storageErrorCode(error));
    return NextResponse.json(
      { success: false, error: "upload_failed" },
      { status: 502 },
    );
  }
}
