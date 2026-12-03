import { Client } from "@gradio/client";
import { NextRequest, NextResponse } from "next/server";
import {
  buildConnectedFreeMusicPayload,
  extractConnectedFreeMusicUrl,
  getConnectedFreeMusicErrorCode,
  HF_FREE_MUSIC_ENDPOINT,
  HF_FREE_MUSIC_SPACE,
  HF_FREE_MUSIC_TIMEOUT_MS,
  isConnectedFreeMusicMode,
  isConnectedFreeMusicStyle,
  isConnectedFreeMusicVocal,
} from "@/lib/huggingface-free-music";
import {
  clearHfSessionCookie,
  getValidHfSession,
  setHfSessionCookie,
} from "@/lib/huggingface-oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type StreamMessage =
  | { type: "status"; status: "queued" | "generating" }
  | { type: "result"; audioUrl: string }
  | { type: "error"; error: string };

export async function POST(request: NextRequest) {
  const { session, refreshed } = await getValidHfSession(request);
  if (!session) {
    const response = NextResponse.json(
      { success: false, error: "hf_connection_expired" },
      { status: 401 },
    );
    clearHfSessionCookie(response);
    return response;
  }

  const input = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  const mode = String(input?.mode || "");
  const prompt = String(input?.prompt || "").trim();
  const lyrics = String(input?.lyrics || "").trim();
  const duration = Number(input?.duration);
  const musicStyle = String(input?.musicStyle || "");
  const vocalPreference = String(input?.vocalPreference || "");

  if (
    !isConnectedFreeMusicMode(mode) ||
    !isConnectedFreeMusicStyle(musicStyle) ||
    !isConnectedFreeMusicVocal(vocalPreference) ||
    ![15, 30].includes(duration) ||
    (mode === "text-to-music" && (!prompt || prompt.length > 500)) ||
    (mode === "lyrics-to-song" && (!lyrics || lyrics.length > 4_000))
  ) {
    return NextResponse.json(
      { success: false, error: "invalid_request" },
      { status: 400 },
    );
  }

  let client: Awaited<ReturnType<typeof Client.connect>>;
  try {
    client = await Client.connect(HF_FREE_MUSIC_SPACE, {
      token: session.accessToken as `hf_${string}`,
      events: ["data", "status"],
    });
  } catch (error) {
    const errorCode = getConnectedFreeMusicErrorCode(error);
    const response = NextResponse.json(
      { success: false, error: errorCode },
      { status: errorCode === "hf_connection_expired" ? 401 : 502 },
    );
    if (errorCode === "hf_connection_expired") clearHfSessionCookie(response);
    return response;
  }

  const encoder = new TextEncoder();
  let job: ReturnType<typeof client.submit> | null = null;
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  let closed = false;
  const send = (
    controller: ReadableStreamDefaultController<Uint8Array>,
    message: StreamMessage,
  ) => {
    if (!closed) controller.enqueue(encoder.encode(`${JSON.stringify(message)}\n`));
  };
  const close = (controller: ReadableStreamDefaultController<Uint8Array>) => {
    if (closed) return;
    closed = true;
    if (timeoutId) clearTimeout(timeoutId);
    client.close();
    controller.close();
  };

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        job = client.submit(
          HF_FREE_MUSIC_ENDPOINT,
          buildConnectedFreeMusicPayload({
            mode,
            prompt,
            lyrics,
            duration,
            musicStyle,
            vocalPreference,
          }),
        );
        timeoutId = setTimeout(() => {
          if (closed) return;
          void job?.cancel();
          send(controller, { type: "error", error: "timeout" });
          close(controller);
        }, HF_FREE_MUSIC_TIMEOUT_MS);

        let latestData: unknown = null;
        for await (const event of job) {
          if (closed) return;
          if (event.type === "status") {
            if (event.stage === "pending") {
              send(controller, { type: "status", status: "queued" });
            } else if (event.stage === "generating" || event.stage === "streaming") {
              send(controller, { type: "status", status: "generating" });
            } else if (event.stage === "error") {
              throw new Error(
                typeof event.message === "string"
                  ? event.message
                  : "model_unavailable",
              );
            }
          }
          if (event.type === "data") latestData = event.data;
        }

        const audioUrl = extractConnectedFreeMusicUrl(latestData);
        if (!audioUrl) throw new Error("audio_parse");
        send(controller, { type: "result", audioUrl });
        close(controller);
      } catch (error) {
        if (closed) return;
        const errorCode =
          error instanceof Error && error.message === "audio_parse"
            ? "audio_parse"
            : getConnectedFreeMusicErrorCode(error);
        send(controller, { type: "error", error: errorCode });
        close(controller);
      }
    },
    async cancel() {
      closed = true;
      if (timeoutId) clearTimeout(timeoutId);
      await job?.cancel().catch(() => undefined);
      client.close();
    },
  });

  const response = new NextResponse(stream, {
    headers: {
      "Cache-Control": "no-cache, no-store",
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "X-Accel-Buffering": "no",
    },
  });
  if (refreshed) await setHfSessionCookie(request, response, session);
  return response;
}
