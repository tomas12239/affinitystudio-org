export type UpscaylScale = 1 | 2 | 4 | 6 | 8;

const MAX_INPUT_BYTES = 10 * 1024 * 1024;

export function normalizeUpscaylScale(value: unknown): UpscaylScale {
  const parsed =
    typeof value === "number" ? value : Number.parseInt(String(value || "2"), 10);
  return ([1, 2, 4, 6, 8] as const).includes(parsed as UpscaylScale)
    ? (parsed as UpscaylScale)
    : 2;
}

export function getMaxUpscaylInputPixels(
  scale: UpscaylScale,
  faceEnhance: boolean,
) {
  const baseLimits: Record<UpscaylScale, number> = {
    1: 3_686_400,
    2: 3_686_400,
    4: 2_073_600,
    6: 1_048_576,
    8: 600_000,
  };
  if (!faceEnhance) return baseLimits[scale];

  const faceLimits: Record<UpscaylScale, number> = {
    1: 2_073_600,
    2: 2_073_600,
    4: 1_048_576,
    6: 600_000,
    8: 400_000,
  };
  return Math.min(baseLimits[scale], faceLimits[scale]);
}

function readUInt16BE(bytes: Uint8Array, offset: number) {
  return (bytes[offset] << 8) + bytes[offset + 1];
}

function readUInt16LE(bytes: Uint8Array, offset: number) {
  return bytes[offset] + (bytes[offset + 1] << 8);
}

function readUInt24LE(bytes: Uint8Array, offset: number) {
  return bytes[offset] + (bytes[offset + 1] << 8) + (bytes[offset + 2] << 16);
}

function readUInt32BE(bytes: Uint8Array, offset: number) {
  return (
    bytes[offset] * 0x1000000 +
    (bytes[offset + 1] << 16) +
    (bytes[offset + 2] << 8) +
    bytes[offset + 3]
  );
}

function readImageDimensions(bytes: Uint8Array) {
  if (
    bytes.length >= 24 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return {
      width: readUInt32BE(bytes, 16),
      height: readUInt32BE(bytes, 20),
    };
  }

  if (bytes.length >= 10 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = bytes[offset + 1];
      const length = readUInt16BE(bytes, offset + 2);
      if (
        marker >= 0xc0 &&
        marker <= 0xcf &&
        ![0xc4, 0xc8, 0xcc].includes(marker)
      ) {
        return {
          height: readUInt16BE(bytes, offset + 5),
          width: readUInt16BE(bytes, offset + 7),
        };
      }
      if (length < 2) break;
      offset += 2 + length;
    }
  }

  if (
    bytes.length >= 30 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    const chunk = String.fromCharCode(
      bytes[12],
      bytes[13],
      bytes[14],
      bytes[15],
    );
    if (chunk === "VP8X") {
      return {
        width: readUInt24LE(bytes, 24) + 1,
        height: readUInt24LE(bytes, 27) + 1,
      };
    }
    if (chunk === "VP8 ") {
      return {
        width: readUInt16LE(bytes, 26) & 0x3fff,
        height: readUInt16LE(bytes, 28) & 0x3fff,
      };
    }
    if (chunk === "VP8L" && bytes.length >= 25) {
      const b0 = bytes[21];
      const b1 = bytes[22];
      const b2 = bytes[23];
      const b3 = bytes[24];
      return {
        width: 1 + (((b1 & 0x3f) << 8) | b0),
        height: 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6)),
      };
    }
  }

  return null;
}

export async function inspectUpscaylSource(input: {
  imageUrl: string;
  scale: UpscaylScale;
  faceEnhance: boolean;
}) {
  const response = await fetch(input.imageUrl, {
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw new Error(`upscayl_source_unavailable:${response.status}`);
  }

  const contentType = (response.headers.get("content-type") || "").toLowerCase();
  if (!contentType.startsWith("image/")) {
    throw new Error("upscayl_source_not_image");
  }

  const declaredLengthHeader = response.headers.get("content-length");
  const declaredLength = declaredLengthHeader === null ? NaN : Number(declaredLengthHeader);
  if (Number.isFinite(declaredLength) && declaredLength > MAX_INPUT_BYTES) {
    throw new Error("upscayl_source_too_large");
  }

  const reader = response.body?.getReader();
  if (!reader) throw new Error("upscayl_source_unavailable");
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    length += part.value.byteLength;
    if (length > MAX_INPUT_BYTES) {
      await reader.cancel();
      throw new Error("upscayl_source_too_large");
    }
    chunks.push(part.value);
  }
  const buffer = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    buffer.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const dimensions = readImageDimensions(buffer);
  if (!dimensions || !dimensions.width || !dimensions.height) {
    throw new Error("upscayl_source_invalid");
  }

  const maxPixels = getMaxUpscaylInputPixels(input.scale, input.faceEnhance);
  if (dimensions.width * dimensions.height > maxPixels) {
    throw new Error("upscayl_source_resolution_too_large");
  }

  return {
    ...dimensions,
    bytes: buffer.byteLength,
    contentType: contentType.split(";")[0],
  };
}
