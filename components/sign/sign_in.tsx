"use client";

import { Button } from "@/components/ui/button";
import { useAppContext } from "@/contexts/app";
import { useTranslations } from "next-intl";

export default function SignIn() {
  const t = useTranslations();
  const { setShowSignModal } = useAppContext();

  return (
    <Button
      type="button"
      variant="default"
      onClick={() => setShowSignModal(true)}
      className="h-9 whitespace-nowrap rounded-full bg-green-700 px-3 text-xs font-bold text-white shadow-xs transition hover:bg-green-800 sm:px-4 sm:text-sm"
    >
      <span>{t("user.sign_in")}</span>
    </Button>
  );
}
