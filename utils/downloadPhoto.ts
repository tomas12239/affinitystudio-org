function triggerDownload(href: string, filename: string) {
  const link = document.createElement("a");
  link.href = href;
  link.download = filename;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

type DownloadPhotoOptions = {
  proxyUrl?: string;
};

/** Download from the public/R2 URL first, then use the Worker proxy as fallback. */
export default async function downloadPhoto(
  url: string,
  filename: string,
  options: DownloadPhotoOptions = {}
) {
  try {
    const response = await fetch(url, { mode: "cors" });
    if (!response.ok) throw new Error("Network response was not ok");

    const blob = await response.blob();
    const blobUrl = URL.createObjectURL(blob);
    triggerDownload(blobUrl, filename);
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    return;
  } catch (directError) {
    console.warn("Direct download failed, trying proxy", directError);
  }

  try {
    const proxyResponse = options.proxyUrl
      ? await fetch(options.proxyUrl, { mode: "cors" })
      : await fetch('/api/download-image', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ imageUrl: url }),
        });

    if (proxyResponse.ok) {
      const blob = await proxyResponse.blob();
      const blobUrl = URL.createObjectURL(blob);
      triggerDownload(blobUrl, filename);
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
      return;
    }
  } catch (proxyError) {
    console.warn("Proxy download failed, using direct link", proxyError);
  }

  triggerDownload(url, filename);
}
