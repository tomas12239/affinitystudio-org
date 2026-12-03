import { Pathnames } from "next-intl/routing";

export const locales = ["en"] as const;

export const localeNames: Record<string, string> = {
  en: "English",
};

export const defaultLocale = "en";
export const localePrefix = "as-needed";
export const localeDetection = false;

export const pathnames = {
  "/": "/",
  "/ai-background-remover": "/ai-background-remover",
  "/ai-object-remover": "/ai-object-remover",
  "/ai-photo-upscaler": "/ai-photo-upscaler",
  "/ai-photo-enhancer": "/ai-photo-enhancer",
  "/pricing": "/pricing",
  "/about": "/about",
  "/contact": "/contact",
  "/create": "/create",
  "/s/[shareId]": "/s/[shareId]",
  "/my-credits": "/my-credits",
  "/my-images": "/my-images",
  "/my-orders": "/my-orders",
  "/my-subscription": "/my-subscription",
  "/my-videos": "/my-videos",
  "/cookie-settings": "/cookie-settings",
  "/privacy-policy": "/privacy-policy",
  "/terms-of-service": "/terms-of-service",
  "/refund-policy": "/refund-policy",
  "/cookie-policy": "/cookie-policy",
} satisfies Pathnames<typeof locales>;
