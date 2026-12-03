"use client";

import type { ReactNode } from "react";

import {
  trackAnalyticsEvent,
  type AnalyticsProps,
} from "@/lib/analytics";

export default function TrackClick({
  eventName,
  eventProps,
  children,
}: {
  eventName: string;
  eventProps?: AnalyticsProps;
  children: ReactNode;
}) {
  return (
    <span
      className="contents"
      onClick={() => trackAnalyticsEvent(eventName, eventProps)}
    >
      {children}
    </span>
  );
}
