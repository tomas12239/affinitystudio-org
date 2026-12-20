/**
 * Lightweight browser-side raster-to-SVG vectorizer for Affinity Studio Vector workflows.
 * Quantizes pixel colors and run-length merges horizontal spans into compact <path> layers
 * grouped by hex fill, producing a real, editable `.svg` document that opens cleanly in
 * Affinity Designer, Illustrator, Figma, and browsers.
 */

function quantizeChannel(value: number, step: number): number {
  return Math.min(255, Math.round(value / step) * step);
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    "#" +
    ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)
  );
}

export function buildQuantizedSvgFromRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options?: { colorStep?: number; alphaThreshold?: number },
): string {
  const step = Math.max(8, Math.min(64, options?.colorStep ?? 24));
  const alphaThreshold = options?.alphaThreshold ?? 32;
  const colorPaths = new Map<string, string[]>();

  for (let y = 0; y < height; y++) {
    let x = 0;
    while (x < width) {
      const idx = (y * width + x) * 4;
      const a = rgba[idx + 3];
      if (a < alphaThreshold) {
        x++;
        continue;
      }
      const qr = quantizeChannel(rgba[idx], step);
      const qg = quantizeChannel(rgba[idx + 1], step);
      const qb = quantizeChannel(rgba[idx + 2], step);

      let run = 1;
      while (x + run < width) {
        const nIdx = (y * width + x + run) * 4;
        if (rgba[nIdx + 3] < alphaThreshold) break;
        if (
          quantizeChannel(rgba[nIdx], step) !== qr ||
          quantizeChannel(rgba[nIdx + 1], step) !== qg ||
          quantizeChannel(rgba[nIdx + 2], step) !== qb
        ) {
          break;
        }
        run++;
      }

      const hex = rgbToHex(qr, qg, qb);
      let list = colorPaths.get(hex);
      if (!list) {
        list = [];
        colorPaths.set(hex, list);
      }
      list.push(`M${x} ${y}h${run}v1h-${run}z`);
      x += run;
    }
  }

  const layers: string[] = [];
  for (const [hex, segments] of colorPaths.entries()) {
    layers.push(`  <path fill="${hex}" d="${segments.join("")}"/>`);
  }

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" shape-rendering="crispEdges">`,
    ...layers,
    `</svg>`,
  ].join("\n");
}

export async function exportImageUrlAsSvg(
  imageUrl: string,
  filename = `affinitystudio-vector-${Date.now()}.svg`,
  maxEdge = 160,
): Promise<void> {
  const isSafeLocalUrl =
    (imageUrl.startsWith("/") && !imageUrl.startsWith("//")) ||
    imageUrl.startsWith("data:image/") ||
    imageUrl.startsWith("blob:");
  const fetchUrl = isSafeLocalUrl
    ? imageUrl
    : `/api/image-preview?url=${encodeURIComponent(imageUrl)}`;

  const response = await fetch(fetchUrl);
  if (!response.ok) {
    throw new Error(`vector_source_fetch_${response.status}`);
  }
  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);

  let canvas: HTMLCanvasElement | undefined;
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("vector_image_decode_failed"));
      el.src = objectUrl;
    });

    const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(16, Math.round((img.naturalWidth || maxEdge) * scale));
    const height = Math.max(16, Math.round((img.naturalHeight || maxEdge) * scale));

    canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("vector_canvas_unavailable");
    ctx.drawImage(img, 0, 0, width, height);
    const data = ctx.getImageData(0, 0, width, height).data;
    const svgText = buildQuantizedSvgFromRgba(data, width, height);

    const svgBlob = new Blob([svgText], { type: "image/svg+xml;charset=utf-8" });
    const downloadUrl = URL.createObjectURL(svgBlob);
    try {
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } finally {
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1500);
    }
  } finally {
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
    URL.revokeObjectURL(objectUrl);
  }
}
