import type { Metadata } from "next";
import Image from "next/image";
import { getTranslations } from "next-intl/server";

import AuthErrorActions from "@/components/auth/auth-error-actions";

export const metadata: Metadata = {
  title: "Sign-in issue | AffinityStudio",
  robots: {
    index: false,
    follow: true,
  },
};

export default async function AuthErrorPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string | string[] }>;
}) {
  const t = await getTranslations("auth_error");
  const params = await searchParams;
  const rawCode = Array.isArray(params.error) ? params.error[0] : params.error;
  const errorCode = rawCode?.trim().slice(0, 80);

  return (
    <main className="relative flex min-h-svh w-full items-center justify-center overflow-x-hidden bg-[#020806] px-4 py-8 text-white sm:px-6">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_20%,rgba(16,185,129,0.16),transparent_38%),linear-gradient(180deg,rgba(5,28,19,0.45),transparent_62%)]"
      />

      <section className="relative w-full max-w-lg rounded-3xl border border-emerald-100/15 bg-[#07110d]/95 p-6 shadow-[0_30px_100px_rgba(0,0,0,0.55)] sm:p-9">
        <a href="/" className="inline-flex items-center gap-3" aria-label="AffinityStudio home">
          <span className="grid size-11 place-items-center overflow-hidden rounded-xl border border-emerald-100/15 bg-emerald-100/[0.06]">
            <Image src="/logo.svg" alt="" width={28} height={28} priority />
          </span>
          <span className="text-base font-extrabold tracking-tight">AffinityStudio</span>
        </a>

        <div className="mt-8">
          <h1 className="text-balance text-3xl font-black tracking-[-0.04em] sm:text-4xl">
            {t("title")}
          </h1>
          <p className="mt-4 text-pretty text-base leading-7 text-emerald-50/65">
            {t("description")}
          </p>

          {errorCode ? (
            <p className="mt-5 max-w-full break-all rounded-xl border border-amber-200/15 bg-amber-200/[0.06] px-4 py-3 font-mono text-xs leading-5 text-amber-100/75">
              {t("error_code", { code: errorCode })}
            </p>
          ) : null}

          <p className="mt-5 rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-sm leading-6 text-emerald-50/55">
            {t("hint")}
          </p>
        </div>

        <div className="mt-7">
          <AuthErrorActions
            errorCode={errorCode}
            retryLabel={t("retry_google")}
            retryingLabel={t("retrying")}
            backHomeLabel={t("back_home")}
          />
        </div>
      </section>
    </main>
  );
}
