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
      className="h-9 rounded-full bg-green-700 px-4 text-sm font-bold text-white shadow-xs transition hover:bg-green-800"
    >
      <span>{t("user.sign_in")}</span>
    </Button>
  );
}
