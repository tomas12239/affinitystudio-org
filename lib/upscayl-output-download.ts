const MAX_OUTPUT_BYTES = 100 * 1024 * 1024;

export async function downloadUpscaylOutput(
  url: string,
  headers: HeadersInit = {},
  fetchImpl: typeof fetch = fetch,
) {
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const response = await fetchImpl(url, {
        headers,
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) {
        if (attempt < 2 && (response.status === 429 || response.status >= 500)) {
          await new Promise((resolve) => setTimeout(resolve, 300));
          continue;
        }
        throw new Error(`upscayl_output_download_failed:${response.status}`);
      }
      const contentType = (response.headers.get("content-type") || "image/png")
        .split(";")[0].toLowerCase();
      if (!contentType.startsWith("image/")) throw new Error("upscayl_output_not_image");
      const reader = response.body?.getReader();
      if (!reader) throw new Error("upscayl_output_empty");
      const chunks: Uint8Array[] = [];
      let length = 0;
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        length += part.value.byteLength;
        if (length > MAX_OUTPUT_BYTES) {
          await reader.cancel();
          throw new Error("upscayl_output_size_invalid");
        }
        chunks.push(part.value);
      }
      if (!length) throw new Error("upscayl_output_size_invalid");
      const bytes = new Uint8Array(length);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
      return { bytes, contentType };
    } catch (error) {
      if (attempt === 2 || (error instanceof Error &&
        /upscayl_output_(?:not_image|size_invalid|download_failed:4\d\d)/.test(error.message))) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  }
  throw new Error("upscayl_output_unavailable");
}
