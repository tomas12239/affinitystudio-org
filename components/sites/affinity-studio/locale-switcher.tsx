"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLocale } from "next-intl";
import { Check, ChevronDown, Globe } from "lucide-react";
import {
  locales,
  localeNames,
  localizePath,
  normalizeLocale,
  type AppLocale,
} from "@/i18n/locale";
import { stripSupportedLocale } from "@/lib/phase-one-routes";

export default function AffinityLocaleSwitcher({
  placement = "header",
}: {
  placement?: "header" | "footer";
}) {
  const currentLocale = normalizeLocale(useLocale());
  const pathname = usePathname() || "/";
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const basePath = stripSupportedLocale(pathname);
  const normalizedBase =
    basePath === "/" ? "/" : `${basePath.replace(/\/+$/, "")}/`;

  const hrefFor = (targetLocale: AppLocale) =>
    localizePath(targetLocale, normalizedBase);

  const currentLabel = localeNames[currentLocale] || "English";

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Language: ${currentLabel}`}
        title={`Language: ${currentLabel}`}
        data-locale-switcher-trigger
        className="inline-flex h-9 items-center gap-1 rounded-xl border border-white/15 bg-white/[0.04] px-2 text-xs font-semibold text-[#d6d1c8] transition hover:border-[#a7f175]/50 hover:bg-white/[0.08] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a7f175] sm:gap-1.5 sm:px-2.5"
      >
        <Globe className="size-3.5 shrink-0 text-[#a7f175]" aria-hidden="true" />
        <span
          aria-hidden="true"
          data-code={currentLocale.toUpperCase()}
          className="hidden font-mono text-[11px] font-bold tracking-wider after:content-[attr(data-code)] sm:inline"
        />
        <ChevronDown
          className={`size-3 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Select language"
          data-locale-switcher-menu
          className={`absolute end-0 z-50 w-64 rounded-2xl border border-white/15 bg-[#141312] p-2 shadow-2xl ${
            placement === "footer" ? "bottom-full mb-2" : "top-full mt-2"
          }`}
        >
          <div className="grid max-h-80 grid-cols-2 gap-1 overflow-y-auto">
            {locales.map((loc) => {
              const active = loc === currentLocale;
              return (
                <Link
                  key={loc}
                  href={hrefFor(loc)}
                  hrefLang={loc}
                  role="menuitemradio"
                  aria-checked={active}
                  onClick={() => setOpen(false)}
                  dir={loc === "ar" ? "rtl" : "ltr"}
                  className={`flex items-center justify-between gap-1.5 rounded-xl px-2.5 py-2 text-xs font-medium transition ${
                    active
                      ? "bg-[#a7f175]/15 text-[#a7f175] font-bold"
                      : "text-[#e5e0d8] hover:bg-white/[0.07] hover:text-white"
                  }`}
                >
                  <span translate="no" className="notranslate truncate">
                    {localeNames[loc]}
                  </span>
                  {active && (
                    <Check className="size-3.5 shrink-0" aria-hidden="true" />
                  )}
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
