"use client";

import { useState, type MouseEvent } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  Camera,
  ChevronDown,
  Eraser,
  ImageUp,
  Menu,
  PenTool,
  Scissors,
  Sparkles,
  Wand2,
  X,
} from "lucide-react";
import CreditsDisplay from "@/components/blocks/credits-display";
import SignToggle from "@/components/sign/toggle";
import AffinityLocaleSwitcher from "@/components/sites/affinity-studio/locale-switcher";
import { localizePath } from "@/i18n/locale";
import { stripSupportedLocale } from "@/lib/phase-one-routes";

export default function AffinityHeader() {
  const locale = useLocale();
  const t = useTranslations("affinityNav");
  const pathname = usePathname();
  const [toolsOpen, setToolsOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const studioToolLinks = [
    {
      href: "/ai-background-remover/",
      label: t("tools.bgLabel"),
      desc: t("tools.bgDesc"),
      icon: Scissors,
      accent: "text-[#c084fc]",
    },
    {
      href: "/ai-object-remover/",
      label: t("tools.objLabel"),
      desc: t("tools.objDesc"),
      icon: Eraser,
      accent: "text-[#fb7185]",
    },
    {
      href: "/ai-photo-upscaler/",
      label: t("tools.upLabel"),
      desc: t("tools.upDesc"),
      icon: ImageUp,
      accent: "text-[#fbbf24]",
    },
    {
      href: "/ai-photo-enhancer/",
      label: t("tools.enhLabel"),
      desc: t("tools.enhDesc"),
      icon: Wand2,
      accent: "text-[#a7f175]",
    },
    {
      href: "/ai-product-photography/",
      label: t("tools.prodLabel"),
      desc: t("tools.prodDesc"),
      icon: Camera,
      accent: "text-[#38bdf8]",
    },
    {
      href: "/ai-vector-generator/",
      label: t("tools.vecLabel"),
      desc: t("tools.vecDesc"),
      icon: PenTool,
      accent: "text-[#f472b6]",
    },
  ];

  const isActive = (href: string) => {
    const clean = href.replace(/\/+$/, "") || "/";
    const cur = stripSupportedLocale(pathname || "/").replace(/\/+$/, "") || "/";
    return cur === clean;
  };

  const handleOpenStudioClick = (
    event: MouseEvent<HTMLAnchorElement>,
    closeMobileDrawer = false,
  ) => {
    if (closeMobileDrawer) {
      setMobileOpen(false);
    }
    if (!isActive("/")) {
      return;
    }
    event.preventDefault();
    const studioEl = document.getElementById("studio");
    const promptEl = document.querySelector<HTMLTextAreaElement>(
      "textarea.home-image-creator__prompt",
    );
    if (studioEl) {
      studioEl.scrollIntoView({ behavior: "smooth", block: "start" });
    } else if (promptEl) {
      promptEl.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    if (promptEl) {
      promptEl.focus({ preventScroll: true });
      promptEl.classList.add(
        "ring-2",
        "ring-[#a7f175]",
        "ring-offset-2",
        "ring-offset-[#0c100b]",
      );
      window.setTimeout(() => {
        promptEl.classList.remove(
          "ring-2",
          "ring-[#a7f175]",
          "ring-offset-2",
          "ring-offset-[#0c100b]",
        );
      }, 1200);
    }
  };

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#050505]/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-3 sm:gap-3 sm:px-6 lg:px-8">
        {/* Left: Brand mark + Nav */}
        <div className="flex min-w-0 items-center gap-3 lg:gap-5 xl:gap-7">
          <Link
            href={localizePath(locale, "/")}
            className="group flex shrink-0 items-center gap-1.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a7f175] sm:gap-2.5"
          >
            <img
              src="/logo.svg"
              alt="AffinityStudio logo"
              width={32}
              height={32}
              className="size-7 shrink-0 rounded-lg transition-transform group-hover:scale-105 sm:size-8"
            />
            <span
              translate="no"
              className="notranslate whitespace-nowrap font-serif text-[15px] font-bold tracking-tight text-white sm:text-xl"
            >
              AffinityStudio
            </span>
          </Link>

          <nav
            aria-label={t("primaryNavLabel")}
            className="hidden items-center gap-0.5 md:flex lg:gap-1"
          >
            <div
              className="relative"
              onMouseEnter={() => setToolsOpen(true)}
              onMouseLeave={() => setToolsOpen(false)}
            >
              <button
                type="button"
                onClick={() => setToolsOpen((v) => !v)}
                aria-expanded={toolsOpen}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-2 text-sm font-medium text-[#d6d1c8] transition hover:bg-white/[0.06] hover:text-white lg:px-3"
              >
                <span>{t("studioTools")}</span>
                <ChevronDown
                  className={`size-3.5 transition-transform ${toolsOpen ? "rotate-180" : ""}`}
                  aria-hidden="true"
                />
              </button>

              {toolsOpen && (
                <div className="absolute start-0 top-full w-80 pt-2">
                  <div className="rounded-2xl border border-white/10 bg-[#141312] p-2 shadow-2xl">
                    {studioToolLinks.map((item) => {
                      const Icon = item.icon;
                      return (
                        <Link
                          key={item.href}
                          href={localizePath(locale, item.href)}
                          onClick={() => setToolsOpen(false)}
                          className="flex items-start gap-3 rounded-xl px-3 py-2.5 transition hover:bg-white/[0.06]"
                        >
                          <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg border border-white/10 bg-[#1c1a18]">
                            <Icon
                              className={`size-4 ${item.accent}`}
                              aria-hidden="true"
                            />
                          </span>
                          <span className="min-w-0">
                            <span className="block text-sm font-semibold text-white">
                              {item.label}
                            </span>
                            <span className="mt-0.5 block text-xs leading-relaxed text-[#a8a39b]">
                              {item.desc}
                            </span>
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <Link
              href={localizePath(locale, "/pricing/")}
              className={`whitespace-nowrap rounded-lg px-2.5 py-2 text-sm font-medium transition lg:px-3 ${
                isActive("/pricing")
                  ? "bg-white/[0.08] text-white"
                  : "text-[#d6d1c8] hover:bg-white/[0.06] hover:text-white"
              }`}
            >
              <span>{t("pricing")}</span>
            </Link>
            <Link
              href={localizePath(locale, "/about/")}
              className={`hidden whitespace-nowrap rounded-lg px-2.5 py-2 text-sm font-medium transition xl:inline-flex xl:px-3 ${
                isActive("/about")
                  ? "bg-white/[0.08] text-white"
                  : "text-[#d6d1c8] hover:bg-white/[0.06] hover:text-white"
              }`}
            >
              <span>{t("about")}</span>
            </Link>
            <Link
              href={localizePath(locale, "/contact/")}
              className={`hidden whitespace-nowrap rounded-lg px-2.5 py-2 text-sm font-medium transition xl:inline-flex xl:px-3 ${
                isActive("/contact")
                  ? "bg-white/[0.08] text-white"
                  : "text-[#d6d1c8] hover:bg-white/[0.06] hover:text-white"
              }`}
            >
              <span>{t("contact")}</span>
            </Link>
          </nav>
        </div>

        {/* Right: Locale Switcher + Credits + SignIn + Electric Lime Studio CTA */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <AffinityLocaleSwitcher placement="header" />
          <div className="hidden lg:block">
            <CreditsDisplay />
          </div>
          <SignToggle />
          <Link
            href={localizePath(locale, "/#studio")}
            onClick={(event) => handleOpenStudioClick(event)}
            className="hidden items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#a7f175] px-3.5 py-2 text-sm font-bold text-[#0c100b] transition hover:bg-[#baf690] xl:inline-flex"
          >
            <Sparkles className="size-3.5" aria-hidden="true" />
            <span>{t("openStudio")}</span>
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? t("closeMenu") : t("openMenu")}
            aria-expanded={mobileOpen}
            className="grid size-9 shrink-0 place-items-center rounded-xl border border-white/15 bg-white/[0.05] text-white sm:size-10 md:hidden"
          >
            {mobileOpen ? (
              <X className="size-4" aria-hidden="true" />
            ) : (
              <Menu className="size-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile Nav Drawer */}
      {mobileOpen && (
        <div className="border-t border-white/10 bg-[#0d0c0b] px-4 py-4 md:hidden">
          <div className="space-y-1">
            <p className="px-2 pb-1 text-[11px] font-bold uppercase tracking-widest text-[#8f8a82]">
              <span>{t("studioTools")}</span>
            </p>
            {studioToolLinks.map((item) => (
              <Link
                key={item.href}
                href={localizePath(locale, item.href)}
                onClick={() => setMobileOpen(false)}
                className="block rounded-xl px-3 py-2.5 text-sm font-medium text-[#e5e0d8] hover:bg-white/[0.06] hover:text-white"
              >
                <span>{item.label}</span>
              </Link>
            ))}
            <div className="my-2 border-t border-white/10" />
            <Link
              href={localizePath(locale, "/pricing/")}
              onClick={() => setMobileOpen(false)}
              className="block rounded-xl px-3 py-2.5 text-sm font-medium text-[#e5e0d8] hover:bg-white/[0.06]"
            >
              <span>{t("pricing")}</span>
            </Link>
            <Link
              href={localizePath(locale, "/about/")}
              onClick={() => setMobileOpen(false)}
              className="block rounded-xl px-3 py-2.5 text-sm font-medium text-[#e5e0d8] hover:bg-white/[0.06]"
            >
              <span>{t("about")}</span>
            </Link>
            <Link
              href={localizePath(locale, "/contact/")}
              onClick={() => setMobileOpen(false)}
              className="block rounded-xl px-3 py-2.5 text-sm font-medium text-[#e5e0d8] hover:bg-white/[0.06]"
            >
              <span>{t("contact")}</span>
            </Link>
            <div className="pt-2">
              <Link
                href={localizePath(locale, "/#studio")}
                onClick={(event) => handleOpenStudioClick(event, true)}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#a7f175] px-4 py-2.5 text-sm font-bold text-[#0c100b]"
              >
                <Sparkles className="size-4" aria-hidden="true" />
                <span>{t("openStudioWorkbench")}</span>
              </Link>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
