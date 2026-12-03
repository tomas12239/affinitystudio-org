function triggerDownload(href: string, filename: string) {
  const link = document.createElement("a");
  link.href = href;
  link.download = filename;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

async function downloadResponse(response: Response, filename: string) {
  if (!response.ok) throw new Error(`download_http_${response.status}`);
  const blobUrl = URL.createObjectURL(await response.blob());
  triggerDownload(blobUrl, filename);
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
}

/** Flow-compatible delivery order: public/R2 direct, proxy fallback, browser open. */
export async function downloadVideo(url: string, filename: string) {
  console.info("[video:download] direct download started", { filename });
  try {
    await downloadResponse(await fetch(url, { mode: "cors" }), filename);
    console.info("[video:download] direct download completed", { filename });
    return;
  } catch (directError) {
    console.warn("[video:download] direct download failed; using proxy", {
      filename,
      error: directError instanceof Error ? directError.message : String(directError),
    });
  }

  const proxyUrl = `/api/video-proxy?url=${encodeURIComponent(url)}`;
  try {
    await downloadResponse(await fetch(proxyUrl), filename);
    console.info("[video:download] proxy download completed", { filename });
    return;
  } catch (proxyError) {
    console.warn("[video:download] proxy download failed; opening original", {
      filename,
      error: proxyError instanceof Error ? proxyError.message : String(proxyError),
    });
  }

  triggerDownload(url, filename);
}
