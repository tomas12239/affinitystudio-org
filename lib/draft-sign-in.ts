"use client";

import { signIn as authSignIn } from "next-auth/react";
import { toast } from "sonner";
import { flushLoginDrafts, loginDraftReturnUrl } from "@/lib/login-draft";

// Return to the originating generator, including its locale and query parameters.
export const signIn = (async (...args: Parameters<typeof authSignIn>) => {
  try {
    await flushLoginDrafts();
  } catch {
    toast.error(document.documentElement.lang.startsWith("zh")
      ? "图片和提示词还未保存成功，请稍后重新点击登录。"
      : "Your images and prompt could not be saved. Please try signing in again.");
    return { error: "draft_save_failed", ok: false, status: 0, url: null };
  }
  const callbackUrl = loginDraftReturnUrl();
  if (callbackUrl) args[1] = { ...args[1], callbackUrl };
  return authSignIn(...args);
}) as typeof authSignIn;
