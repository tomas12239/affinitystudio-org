import { Link } from "@/i18n/routing";
import { getTranslations } from "next-intl/server";

export default async function SeoBreadcrumbs({
  locale,
  currentLabel,
  className = "",
}: {
  locale: string;
  currentLabel: string;
  className?: string;
}) {
  const t = await getTranslations({ locale, namespace: "seo_breadcrumbs" });

  return (
    <nav
      aria-label={t("aria_label")}
      className={`bg-black px-4 pt-5 text-sm text-slate-400 sm:px-6 lg:px-8 ${className}`}
    >
      <ol className="landing-wide-shell flex min-w-0 flex-wrap items-center gap-2">
        <li>
          <Link
            href="/"
            className="font-medium text-slate-400 transition hover:text-emerald-300"
          >
            <span>{t("home")}</span>
          </Link>
        </li>
        <li aria-hidden="true" className="text-slate-600">
          /
        </li>
        <li className="font-medium text-slate-400">{t("category")}</li>
        <li aria-hidden="true" className="text-slate-600">
          /
        </li>
        <li
          aria-current="page"
          className="min-w-0 truncate font-semibold text-slate-200"
        >
          {currentLabel}
        </li>
      </ol>
    </nav>
  );
}
