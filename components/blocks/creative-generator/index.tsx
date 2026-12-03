"use client";
import UploadSection from "@/components/blocks/upload-section";

export default function CreativeGenerator({
  redirectToCreateOnStart = true,
}: {
  redirectToCreateOnStart?: boolean;
}) {
  return (
    <UploadSection
      redirectToCreateOnStart={redirectToCreateOnStart}
      initialMedia="image"
    />
  );
}
