"use client";

import UpscaylGenerator, {
  type UpscaylGeneratorCopy,
} from "@/components/upscayl/generator";

export type WatermarkRemoverGeneratorCopy = UpscaylGeneratorCopy;

export default function WatermarkRemoverGenerator({
  content,
}: {
  content: WatermarkRemoverGeneratorCopy;
}) {
  return (
    <UpscaylGenerator
      content={content}
      toolMode="watermark-remover"
      generationEnabled
    />
  );
}
