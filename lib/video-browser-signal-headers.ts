/** Browser hints supplement the trusted edge country for video policy checks. */
export function videoBrowserSignalHeaders() {
  const languages = typeof navigator === "undefined" ? "" :
    [...(navigator.languages || []), navigator.language].filter(Boolean).join(",");
  let timezone = "";
  try { timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch {}
  return {
    "x-video-browser-languages": languages,
    "x-video-browser-timezone": timezone,
  };
}
