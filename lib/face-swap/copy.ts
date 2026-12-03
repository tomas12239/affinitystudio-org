const en = {
  title: "Face Swap", subtitle: "Add an original photo and the face you want to use.",
  target: "Original photo", donor: "Face reference", targetHint: "Use an image with one clear face.",
  donorHint: "A clear, front-facing portrait works best.", choose: "Choose image", replace: "Replace image", remove: "Remove",
  formats: "JPG, PNG or WebP · up to 10 MB", quantity: "Number of images", generate: "Swap face", generating: "Working…",
  cost: "{credits} credits total · {perImage} per image", empty: "Your face swap results will appear here.",
  downloadAll:"Download all",preview:"Preview image", results: "Results", download: "Download", processing: "Processing…", unknown: "Checking whether your request was received…",
  resume: "Check / resume request", failed: "This image could not be generated.", refunded: "Credits for this image have been returned.",
  refundPending: "Your credit refund is being processed.", uploadError: "Use a valid JPG, PNG or WebP image under 10 MB.",
  uploadFailed: "Image upload failed. Please try again.", downloadError: "Download failed. Please try again.",
  notConfigured: "Face Swap is not available yet. Please try again later.", creditError: "You do not have enough credits for this quantity.",
  rejected: "The request could not be accepted. Please check your images and try again.",
};
const zh: typeof en = {
  title: "Face Swap", subtitle: "上传原图，以及想要使用的人脸参考图。", target: "原图", donor: "人脸参考图",
  targetHint: "请使用只有一张清晰人脸的图片。", donorHint: "建议使用清晰的正面人像。", choose: "选择图片", replace: "替换图片", remove: "移除",
  formats: "JPG、PNG 或 WebP · 最大 10 MB", quantity: "生成数量", generate: "开始换脸", generating: "处理中…",
  cost: "共 {credits} 积分 · 每张 {perImage} 积分", empty: "换脸结果会显示在这里。", downloadAll:"全部下载",preview:"预览图片", results: "生成结果", download: "下载",
  processing: "正在处理…", unknown: "正在确认请求是否已接收…", resume: "查询 / 恢复请求", failed: "这张图片生成失败。",
  refunded: "这张图片的积分已退回。", refundPending: "正在退回这张图片的积分。", uploadError: "请选择 10 MB 以内的 JPG、PNG 或 WebP 图片。",
  uploadFailed: "图片上传失败，请重试。", downloadError: "下载失败，请重试。", notConfigured: "换脸功能暂未就绪，请稍后再试。",
  creditError: "积分不足，请减少数量或充值。", rejected: "请求未被接受，请检查图片后重试。",
};
export function faceSwapCopy(locale: string): typeof en { return locale.toLowerCase().startsWith("zh") ? zh : en; }
