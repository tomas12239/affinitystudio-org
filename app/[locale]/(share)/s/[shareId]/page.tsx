import { cache } from "react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Expand, LockKeyhole } from "lucide-react";

import ShareLandingActions from "@/components/share/share-landing-actions";
import SharedPageCopyLink from "@/components/share/shared-page-copy-link";
import { findActiveMediaShare } from "@/models/media-share";
import { BASE_URL, SITE_NAME } from "@/lib/seo";

const getShare = cache(async (shareId: string) => {
  if (!/^[A-Za-z0-9_-]{10,24}$/.test(shareId)) return null;
  try {
    return await findActiveMediaShare(shareId);
  } catch (error) {
    console.error("[media-share] read failed", error);
    return null;
  }
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; shareId: string }>;
}): Promise<Metadata> {
  const { shareId } = await params;
  const share = await getShare(shareId);
  if (!share) return { robots: { index: false, follow: true } };

  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || BASE_URL;
  const pageUrl = `${baseUrl}/s/${share.share_id}`;
  const title = "A creation shared with you | AffinityStudio";
  const description = "Inspired? Make it yours in a few clicks with AffinityStudio.";
  const fallbackImage = `${baseUrl}/android-chrome-512x512.png`;
  const socialImage = share.media_type === "image" ? share.media_url : fallbackImage;

  return {
    title,
    description,
    robots: {
      index: false,
      follow: true,
      nocache: true,
      googleBot: {
        index: false,
        follow: true,
        noimageindex: true,
      },
    },
    openGraph: {
      title,
      description,
      url: pageUrl,
      siteName: SITE_NAME,
      type: "website",
      images: [{ url: socialImage, alt: "Creation shared with AffinityStudio" }],
      ...(share.media_type === "video"
        ? { videos: [{ url: share.media_url, type: "video/mp4" }] }
        : {}),
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [socialImage],
    },
  };
}

export default async function SharedCreationPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; shareId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { shareId } = await params;
  const query = await searchParams;
  const shareAttribution = new URLSearchParams({
    utm_source: "user_share",
    utm_medium: "referral",
    utm_campaign: "shared_creation",
    utm_content: shareId,
    share: shareId,
  });
  const hasShareAttribution =
    query.utm_source === "user_share" &&
    query.utm_medium === "referral" &&
    query.utm_campaign === "shared_creation" &&
    query.utm_content === shareId &&
    query.share === shareId;

  if (!hasShareAttribution) {
    redirect(`/s/${shareId}?${shareAttribution.toString()}`);
  }

  const share = await getShare(shareId);
  if (!share) notFound();

  const createSearch = new URLSearchParams({
    source: "shared_creation",
    share: share.share_id,
    utm_source: "user_share",
    utm_medium: "referral",
    utm_campaign: "shared_creation",
    utm_content: share.share_id,
  });
  const startSearch = new URLSearchParams(createSearch);
  startSearch.set("source", "shared_creation_blank");
  const createUrl = `/?${createSearch.toString()}`;
  const startUrl = `/?${startSearch.toString()}`;

  return (
    <main className="min-h-svh overflow-hidden bg-[#050806] text-white">
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_8%_0%,rgba(74,222,128,.14),transparent_31%),radial-gradient(circle_at_92%_88%,rgba(45,212,191,.08),transparent_34%)]" />
      <header className="relative border-b border-white/[0.07] bg-black/25 backdrop-blur-xl">
        <div className="mx-auto flex min-h-16 w-full max-w-[1500px] items-center justify-between px-4 sm:px-7 lg:px-10">
          <a href="/" className="inline-flex items-center gap-3" aria-label="AffinityStudio home">
            <span className="grid size-9 place-items-center rounded-xl border border-emerald-200/20 bg-emerald-300/10 shadow-[0_8px_24px_rgba(52,211,153,.12)]">
              <SparkMark />
            </span>
            <span className="font-black tracking-[-0.02em]" translate="no">AffinityStudio</span>
          </a>
          <a href="/auth/signin" className="inline-flex min-h-10 items-center rounded-xl border border-white/15 px-4 text-sm font-bold text-white/78 transition hover:border-emerald-200/35 hover:text-white">
            <span>Sign in</span>
          </a>
        </div>
      </header>

      <div className="relative mx-auto grid w-full max-w-[1500px] gap-7 px-4 py-6 sm:px-7 sm:py-10 lg:grid-cols-[minmax(0,1.28fr)_minmax(360px,.72fr)] lg:items-center lg:gap-10 lg:px-10 lg:py-14">
        <section>
          <div className="relative mx-auto flex min-h-[300px] items-center justify-center overflow-hidden rounded-[24px] border border-white/10 bg-[#0a0f0c] shadow-[0_28px_100px_rgba(0,0,0,.46)] sm:min-h-[520px] sm:rounded-[30px] lg:min-h-[680px]">
            {share.media_type === "image" ? (
              <img
                src={share.media_url}
                alt="AI creation shared with you"
                className="max-h-[78svh] w-full object-contain"
              />
            ) : (
              <video
                src={share.preview_url || share.media_url}
                autoPlay
                muted
                loop
                controls
                playsInline
                preload="metadata"
                className="max-h-[78svh] w-full object-contain"
              />
            )}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <a
              href={share.media_url}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.035] px-3.5 text-xs font-bold text-white/58 transition hover:border-white/20 hover:text-white"
            >
              <Expand className="size-3.5" />
              <span>View full size</span>
            </a>
            <SharedPageCopyLink mediaType={share.media_type} source={share.source} />
          </div>
        </section>

        <aside className="rounded-[26px] border border-white/[0.09] bg-[linear-gradient(150deg,rgba(19,28,23,.98),rgba(10,15,12,.98))] p-5 shadow-[0_28px_100px_rgba(0,0,0,.35)] sm:p-8 lg:p-9">
          <p className="text-[11px] font-black uppercase tracking-[0.16em] text-emerald-300/75">
            <span>Made with</span> <span translate="no">AffinityStudio</span>
          </p>
          <h1 className="mt-4 text-balance text-3xl font-black leading-[1.04] tracking-[-0.04em] sm:text-5xl">
            <span>A creation shared with you</span>
          </h1>
          <p className="mt-4 text-sm leading-6 text-white/52 sm:text-base">
            <span>Inspired? Make it yours in a few clicks.</span>
          </p>

          <div className="mt-5 flex flex-wrap gap-2 text-xs font-bold text-white/62">
            {share.model_label || share.model_id ? (
              <span className="rounded-lg border border-white/10 bg-black/25 px-3 py-2" translate="no">
                {share.model_label || share.model_id}
              </span>
            ) : null}
            {share.aspect_ratio ? (
              <span className="rounded-lg border border-white/10 bg-black/25 px-3 py-2" translate="no">
                {share.aspect_ratio}
              </span>
            ) : null}
          </div>

          <div className="mt-7 rounded-2xl border border-white/10 bg-black/25 p-4">
            <div className="flex items-center gap-2 text-sm font-bold text-white/66">
              <LockKeyhole className="size-4" />
              <span>Prompt hidden by creator</span>
            </div>
          </div>
          <p className="mt-3 text-xs leading-5 text-white/42">
            <span>Use the same model and create your own idea.</span>
          </p>

          <div className="mt-7">
            <ShareLandingActions
              mediaType={share.media_type}
              source={share.source}
              modelId={share.model_id}
              aspectRatio={share.aspect_ratio}
              createUrl={createUrl}
              startUrl={startUrl}
            />
          </div>
          <p className="mt-5 text-center text-xs text-white/38">
            <span>Free to try · Sign in when you generate</span>
          </p>
        </aside>
      </div>
    </main>
  );
}

function SparkMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-5 text-emerald-200" aria-hidden="true">
      <path fill="currentColor" d="M12 2.5 15 9l6.5 3-6.5 3-3 6.5L9 15l-6.5-3L9 9l3-6.5Z" />
      <circle cx="12" cy="12" r="2.2" fill="#07100b" />
    </svg>
  );
}
