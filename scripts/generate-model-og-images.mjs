import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

// Reuse Next's installed image processor when sharp is not a direct dependency.
const require = createRequire(import.meta.url);
let sharp;
try {
  sharp = require("sharp");
} catch (error) {
  if (error.code !== "MODULE_NOT_FOUND") throw error;
  sharp = createRequire(require.resolve("next/package.json"))("sharp");
}

const socialImages = {
  "nano-banana-2-5": {
    eyebrow: "SEED IMAGINE",
    title: "Nano Banana 2.5",
    subtitle: "AI Image Generator",
    accent: "#67e8a9",
  },
  "nano-banana": {
    eyebrow: "GOOGLE GEMINI",
    title: "Nano Banana",
    subtitle: "AI Image Generator & Editor",
    accent: "#67e8a9",
  },
  "gpt-image-2": {
    eyebrow: "OPENAI",
    title: "GPT Image 2",
    subtitle: "AI Image Generator & Editor",
    accent: "#86efac",
  },
  "flow-ai-video": {
    eyebrow: "AI VIDEO",
    title: "Flow AI Video",
    subtitle: "Text & Image to Video Generator",
    accent: "#5eead4",
  },
  "seedance-2-0": {
    eyebrow: "BYTEDANCE",
    title: "Seedance 2.0",
    subtitle: "AI Video Generator",
    accent: "#a7f3d0",
  },
  "seedance-2-5": {
    eyebrow: "BYTEDANCE",
    title: "Seedance 2.5",
    subtitle: "AI Video Generator",
    accent: "#bef264",
  },
};

const escapeXml = (value) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

const outputDirectory = fileURLToPath(
  new URL("../public/og/", import.meta.url),
);

await mkdir(outputDirectory, { recursive: true });

// Optional slug arguments regenerate only the requested cards.
const requestedSlugs = process.argv.slice(2);
for (const slug of requestedSlugs) {
  if (!(slug in socialImages)) throw new Error(`Unknown model OG slug: ${slug}`);
}
const selectedImages = Object.entries(socialImages).filter(
  ([slug]) => requestedSlugs.length === 0 || requestedSlugs.includes(slug),
);
for (const [slug, content] of selectedImages) {
  const svg = `
    <svg width="1200" height="630" viewBox="0 0 1200 630" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="background" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#020706" />
          <stop offset="0.54" stop-color="#06130e" />
          <stop offset="1" stop-color="#071c16" />
        </linearGradient>
        <radialGradient id="glow" cx="0.78" cy="0.18" r="0.55">
          <stop offset="0" stop-color="#10b981" stop-opacity="0.36" />
          <stop offset="1" stop-color="#10b981" stop-opacity="0" />
        </radialGradient>
        <filter id="shadow" x="-70%" y="-70%" width="240%" height="240%">
          <feGaussianBlur stdDeviation="30" />
        </filter>
      </defs>

      <rect width="1200" height="630" fill="url(#background)" />
      <rect width="1200" height="630" fill="url(#glow)" />

      <text x="82" y="142" fill="${content.accent}" font-family="Arial, Helvetica, sans-serif"
        font-size="26" font-weight="800" letter-spacing="5">${escapeXml(content.eyebrow)}</text>
      <text x="82" y="280" fill="#ffffff" font-family="Arial, Helvetica, sans-serif"
        font-size="76" font-weight="900" letter-spacing="-3">${escapeXml(content.title)}</text>
      <text x="82" y="352" fill="#cbd5e1" font-family="Arial, Helvetica, sans-serif"
        font-size="34" font-weight="600">${escapeXml(content.subtitle)}</text>
      <text x="82" y="472" fill="#94a3b8" font-family="Arial, Helvetica, sans-serif"
        font-size="24">Create directly in Seed Imagine</text>

      <rect x="874" y="190" width="250" height="250" rx="42" fill="${content.accent}"
        opacity="0.18" filter="url(#shadow)" />
      <rect x="874" y="190" width="250" height="250" rx="42" fill="none"
        stroke="${content.accent}" stroke-width="3" />
      <path d="M999 242 L1017 296 L1071 314 L1017 332 L999 386 L981 332 L927 314 L981 296 Z"
        fill="${content.accent}" />
    </svg>
  `;

  await sharp(Buffer.from(svg))
    .png({ compressionLevel: 9 })
    .toFile(`${outputDirectory}/${slug}.png`);
}

console.log(`Generated ${selectedImages.length} model OG images.`);
