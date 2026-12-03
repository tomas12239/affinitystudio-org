"use client";

import { useContext, useMemo } from "react";
import dynamic from "next/dynamic";
import { NextIntlClientProvider, useMessages } from "next-intl";
import type { IntlMessages } from "@/components/blocks/homepage-generator-tabs";
import { HomeToolHandoffContext } from "./tool-handoff";

const FreeImageGenerator = dynamic(() => import("@/components/blocks/free-image-generator"));

export function FreeImageEntry({ locale, messages }: { locale: string; messages: IntlMessages }) {
  const sharedMessages = useMessages();
  const handoff = useContext(HomeToolHandoffContext);
  const generatorMessages = useMemo(() => {
    const toolMessages = {...sharedMessages};
    // Home copy includes filename-keyed image metadata, not an Intl namespace.
    // The server gallery still reads the complete home copy independently.
    delete toolMessages.photoTeaHome;
    return {...toolMessages, ...messages};
  }, [sharedMessages, messages]);
  return <NextIntlClientProvider locale={locale} messages={generatorMessages}>
    <FreeImageGenerator embedded onImageToVideo={handoff} />
  </NextIntlClientProvider>;
}
