import { getMessages } from "next-intl/server";

import type { AiPhotoEditorContent } from "@/components/blocks/ai-photo-editor-page/types";

export async function getAffinityStudioHomeContent(): Promise<AiPhotoEditorContent> {
  const messages = await getMessages();
  const content = messages.photoTeaHome;

  if (!content || typeof content !== "object") {
    throw new Error("Missing photoTeaHome messages");
  }

  return content as unknown as AiPhotoEditorContent;
}
