"use client";

import { useMemo } from "react";
import dynamic from "next/dynamic";
import { NextIntlClientProvider, useMessages } from "next-intl";
import type { IntlMessages } from "@/components/blocks/homepage-generator-tabs";

const FreeImageGenerator = dynamic(
  () => import("@/components/blocks/free-image-generator"),
);

export function FreeImageEntry({
  locale,
  messages,
}: {
  locale: string;
  messages: IntlMessages;
}) {
  const sharedMessages = useMessages();
  const generatorMessages = useMemo(
    () => ({
      ...sharedMessages,
      ...messages,
    }),
    [sharedMessages, messages],
  );

  return (
    <NextIntlClientProvider locale={locale} messages={generatorMessages}>
      <FreeImageGenerator embedded />
    </NextIntlClientProvider>
  );
}
