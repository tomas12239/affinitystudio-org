import ConsoleLayout from "@/components/console/layout";
import type { Metadata } from "next";
import { ReactNode } from "react";
import { Sidebar } from "@/types/blocks/sidebar";
import { getTranslations } from "next-intl/server";
import { getUserInfo } from "@/services/user";
import { redirect } from "next/navigation";
import { getSubscriptionCopy } from "@/i18n/subscription";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: true,
  },
};

export default async function ({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const userInfo = await getUserInfo();
  if (!userInfo || !userInfo.email) {
    redirect("/auth/signin");
  }

  const [t, subscriptionCopy] = await Promise.all([
    getTranslations(),
    getSubscriptionCopy(locale),
  ]);

  const sidebar: Sidebar = {
    nav: {
      items: [
        {
          title: t("user.my_orders"),
          url: "/my-orders",
          icon: "RiOrderPlayLine",
          is_active: false,
        },
        {
          title: subscriptionCopy.nav_title,
          url: "/my-subscription",
          icon: "RiRefreshLine",
          is_active: false,
        },
        {
          title: t("my_credits.title"),
          url: "/my-credits",
          icon: "RiBankCardLine",
          is_active: false,
        },
        {
          title: t("my_images.title"),
          url: "/my-images",
          icon: "RiImageLine",
          is_active: false,
        },
        {
          title: "My Videos",
          url: "/my-videos",
          icon: "RiVideoLine",
          is_active: false,
        },
      ],
    },
  };

  return <ConsoleLayout sidebar={sidebar}>{children}</ConsoleLayout>;
}
