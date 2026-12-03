import { presentImageGeneration } from "@/lib/image-history-presentation.server";
import type { Metadata } from "next";
import { after } from "next/server";

import CreateWorkspace from "@/components/create/create-workspace";
import { getCreateCopy } from "@/components/create/create-copy";
import { buildCanonical } from "@/lib/seo";
import { getImageGenerationsByUserUuid } from "@/models/image-generation";
import { getVideoTasksByUserUuid } from "@/models/video-task";
import { getUserUuid } from "@/services/user";
import { reconcileVisibleAgnesTask } from "@/services/agnes-video-reconciler";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const copy = getCreateCopy(locale);

  return {
    title: `${copy.title} | AffinityStudio`,
    description: copy.subtitle,
    robots: {
      index: false,
      follow: true,
    },
    alternates: {
      canonical: buildCanonical(locale, "create"),
    },
  };
}

export default async function CreatePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const userUuid = await getUserUuid();

  const [images, videos] = userUuid
    ? await Promise.all([
        getImageGenerationsByUserUuid(userUuid, 1, 60),
        getVideoTasksByUserUuid(userUuid, 60),
      ])
    : [[], []];

  if (videos?.length) {
    after(() => reconcileVisibleAgnesTask(videos));
  }

  return (
    <CreateWorkspace
      locale={locale}
      images={(images || []).map(presentImageGeneration)}
      videos={videos || []}
    />
  );
}
