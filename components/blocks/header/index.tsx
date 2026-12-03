"use client";

import { Header as HeaderType } from "@/types/blocks/header";
import { Link } from "@/i18n/routing";
import LocaleToggle from "@/components/locale/toggle";
import SignToggle from "@/components/sign/toggle";
import CreditsDisplay from "@/components/blocks/credits-display";
import { useSidebar } from "@/components/ui/sidebar";
import { Menu } from "lucide-react";

function Brand({ header }: { header: HeaderType }) {
  return (
    <Link
      href={(header.brand?.url || "/") as any}
      className="flex min-w-0 items-center gap-2.5"
    >
      {header.brand?.logo?.src && (
        <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-white/10 bg-white/[0.07] shadow-sm">
          <img
            src={header.brand.logo.src}
            alt={header.brand.logo.alt || header.brand.title || "AI studio"}
            className="size-6 object-contain"
          />
        </span>
      )}
      <span className="truncate text-sm font-black tracking-[-0.02em] text-white sm:text-base">
        {header.brand?.title || "AffinityStudio"}
      </span>
    </Link>
  );
}

export default function Header({ header }: { header: HeaderType }) {
  const { toggleSidebar } = useSidebar();

  if (header.disabled) {
    return null;
  }

  return (
    <header className="sticky top-[var(--brand-upgrade-notice-height)] z-20 border-b border-white/[0.08] bg-black/95 text-white backdrop-blur-sm md:bg-black/85 md:backdrop-blur-xl">
      <div className="flex h-16 min-w-0 items-center justify-between gap-3 px-3 sm:px-5 lg:px-7">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={toggleSidebar}
            className="grid size-10 shrink-0 place-items-center rounded-xl border border-white/10 bg-white/[0.06] text-white shadow-sm transition hover:border-emerald-400/50 hover:bg-emerald-400/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 md:hidden"
            aria-label="Open navigation"
          >
            <Menu className="size-4.5" />
          </button>

          <div className="md:hidden">
            <Brand header={header} />
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-0.5 sm:gap-1.5">
          {header.show_locale && (
            <div className="hidden sm:block">
              <LocaleToggle />
            </div>
          )}
          <div className="hidden md:block">
            <CreditsDisplay />
          </div>
          {header.show_sign && <SignToggle />}
        </div>
      </div>
    </header>
  );
}
