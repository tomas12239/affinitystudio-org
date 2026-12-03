import { presentImageGeneration } from "@/lib/image-history-presentation.server";


import { getImageGenerationsByUserUuid } from "@/models/image-generation";
import { getUserUuid } from "@/services/user";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import Empty from "@/components/blocks/empty";
import ImageHistoryWorkspace from "@/components/image-history/image-history-workspace";

export default async function MyImagesPage() {
  const t = await getTranslations();
  const user_uuid = await getUserUuid();

  const callbackUrl = `${process.env.NEXT_PUBLIC_BASE_URL}/my-images`;
  if (!user_uuid) {
    redirect(`/auth/signin?callbackUrl=${encodeURIComponent(callbackUrl)}`);
  }

  const imageGenerations = await getImageGenerationsByUserUuid(user_uuid);

  if (!imageGenerations || imageGenerations.length === 0) {
    return (
      <div className="p-4 sm:p-6">
        <h1 className="mb-4 text-2xl font-bold">
          <span>{t("my_images.title")}</span>
        </h1>
        <Empty message={t("my_images.no_images")} />
      </div>
    );
  }

  return (
    <div className="-mx-10 p-0 sm:mx-0 sm:p-6">
      <h1 className="mb-5 text-2xl font-bold sm:mb-6">
        <span>{t("my_images.title")}</span>
      </h1>
      <ImageHistoryWorkspace generations={imageGenerations.map(presentImageGeneration)} />
    </div>
  );
}
