import UploadSection, {
  type ImageModelDisplayId,
  type ImageWorkspaceCopy,
} from "@/components/blocks/upload-section";

type ModelPageWorkspaceProps = {
  initialMedia: "image" | "video";
  initialImageModel?: ImageModelDisplayId;
  initialVideoModelId?: string;
  imageOnly?: boolean;
  imageWorkspaceCopy?: ImageWorkspaceCopy;
  videoErrorMessages?: Record<string, string>;
  videoCreditsLabel?: string;
};

/**
 * Shared generator contract for model landing pages.
 *
 * Model pages use the same image/video workspace as the homepage, but keep
 * generation and result previews on the current page instead of handing the
 * task off to /create.
 */
export default function ModelPageWorkspace({
  initialMedia,
  initialImageModel,
  initialVideoModelId,
  imageOnly = false,
  imageWorkspaceCopy,
  videoErrorMessages,
  videoCreditsLabel,
}: ModelPageWorkspaceProps) {
  return (
    <UploadSection
      embedded
      redirectToCreateOnStart={false}
      initialMedia={initialMedia}
      initialImageModel={initialImageModel}
      initialVideoModelId={initialVideoModelId}
      imageOnly={imageOnly}
      imageWorkspaceCopy={imageWorkspaceCopy}
      videoErrorMessages={videoErrorMessages}
      videoCreditsLabel={videoCreditsLabel}
    />
  );
}
