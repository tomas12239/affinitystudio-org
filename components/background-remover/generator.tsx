"use client";

import UpscaylGenerator, {
  type UpscaylGeneratorCopy,
} from "@/components/upscayl/generator";

export type BackgroundRemoverGeneratorCopy = UpscaylGeneratorCopy;

export default function BackgroundRemoverGenerator({
  content,
}: {
  content: BackgroundRemoverGeneratorCopy;
}) {
  return (
    <UpscaylGenerator
      content={content}
      toolMode="background-remover"
      generationEnabled
    />
  );
}
