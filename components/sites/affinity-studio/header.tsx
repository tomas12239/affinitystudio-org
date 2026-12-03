"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChevronDown,
  Eraser,
  ImageUp,
  Menu,
  Scissors,
  Sparkles,
  Wand2,
  X,
} from "lucide-react";
import CreditsDisplay from "@/components/blocks/credits-display";
import SignToggle from "@/components/sign/toggle";

const STUDIO_TOOL_LINKS = [
  {
    href: "/ai-background-remover/",
    label: "AI Background Remover",
    desc: "Clean alpha PNG cutouts for portraits & products",
    icon: Scissors,
    accent: "text-[#c084fc]",
  },
  {
    href: "/ai-object-remover/",
    label: "AI Object Remover",
    desc: "Erase wires, clutter, blemishes & draft marks",
    icon: Eraser,
    accent: "text-[#fb7185]",
  },
  {
    href: "/ai-photo-upscaler/",
    label: "AI Photo Upscaler",
    desc: "2x–4x super-resolution clarity for web & print",
    icon: ImageUp,
    accent: "text-[#fbbf24]",
  },
  {
    href: "/ai-photo-enhancer/",
    label: "AI Photo Enhancer",
    desc: "Prompt-guided lighting, color & tone recovery",
    icon: Wand2,
    accent: "text-[#a7f175]",
  },
];

export default function AffinityHeader() {
  const pathname = usePathname();
  const [toolsOpen, setToolsOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const isActive = (href: string) => {
    const clean = href.replace(/\/+$/, "") || "/";
    const cur = (pathname || "/").replace(/\/+$/, "") || "/";
    return cur === clean;
  };

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#050505]/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        {/* Left: Brand mark + Nav */}
        <div className="flex items-center gap-7">
          <Link
            href="/"
            className="group flex items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a7f175] rounded-lg"
          >
            <img
              src="/logo.svg"
              alt="AffinityStudio logo"
              width={32}
              height={32}
              className="size-8 rounded-lg transition-transform group-hover:scale-105"
            />
            <span
              translate="no"
              className="notranslate font-serif text-lg font-bold tracking-tight text-white sm:text-xl"
            >
              AffinityStudio
            </span>
          </Link>

          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-1 md:flex"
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
                className="inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm font-medium text-[#d6d1c8] transition hover:bg-white/[0.06] hover:text-white"
              >
                <span>Studio Tools</span>
                <ChevronDown
                  className={`size-3.5 transition-transform ${toolsOpen ? "rotate-180" : ""}`}
                  aria-hidden="true"
                />
              </button>

              {toolsOpen && (
                <div className="absolute left-0 top-full pt-2 w-80">
                  <div className="rounded-2xl border border-white/10 bg-[#141312] p-2 shadow-2xl">
                    {STUDIO_TOOL_LINKS.map((item) => {
                      const Icon = item.icon;
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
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
              href="/pricing/"
              className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
                isActive("/pricing")
                  ? "bg-white/[0.08] text-white"
                  : "text-[#d6d1c8] hover:bg-white/[0.06] hover:text-white"
              }`}
            >
              <span>Pricing</span>
            </Link>
            <Link
              href="/about/"
              className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
                isActive("/about")
                  ? "bg-white/[0.08] text-white"
                  : "text-[#d6d1c8] hover:bg-white/[0.06] hover:text-white"
              }`}
            >
              <span>About</span>
            </Link>
            <Link
              href="/contact/"
              className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
                isActive("/contact")
                  ? "bg-white/[0.08] text-white"
                  : "text-[#d6d1c8] hover:bg-white/[0.06] hover:text-white"
              }`}
            >
              <span>Contact</span>
            </Link>
          </nav>
        </div>

        {/* Right: Credits + SignIn + Electric Lime Studio CTA */}
        <div className="flex items-center gap-2 sm:gap-3">
          <div className="hidden lg:block">
            <CreditsDisplay />
          </div>
          <SignToggle />
          <Link
            href="/#studio"
            className="hidden items-center gap-1.5 rounded-xl bg-[#a7f175] px-4 py-2 text-sm font-bold text-[#0c100b] transition hover:bg-[#baf690] sm:inline-flex"
          >
            <Sparkles className="size-3.5" aria-hidden="true" />
            <span>Open Studio</span>
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileOpen}
            className="grid size-10 place-items-center rounded-xl border border-white/15 bg-white/[0.05] text-white md:hidden"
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
              <span>Studio Tools</span>
            </p>
            {STUDIO_TOOL_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="block rounded-xl px-3 py-2.5 text-sm font-medium text-[#e5e0d8] hover:bg-white/[0.06] hover:text-white"
              >
                <span>{item.label}</span>
              </Link>
            ))}
            <div className="my-2 border-t border-white/10" />
            <Link
              href="/pricing/"
              onClick={() => setMobileOpen(false)}
              className="block rounded-xl px-3 py-2.5 text-sm font-medium text-[#e5e0d8] hover:bg-white/[0.06]"
            >
              <span>Pricing</span>
            </Link>
            <Link
              href="/about/"
              onClick={() => setMobileOpen(false)}
              className="block rounded-xl px-3 py-2.5 text-sm font-medium text-[#e5e0d8] hover:bg-white/[0.06]"
            >
              <span>About</span>
            </Link>
            <Link
              href="/contact/"
              onClick={() => setMobileOpen(false)}
              className="block rounded-xl px-3 py-2.5 text-sm font-medium text-[#e5e0d8] hover:bg-white/[0.06]"
            >
              <span>Contact</span>
            </Link>
            <div className="pt-2">
              <Link
                href="/#studio"
                onClick={() => setMobileOpen(false)}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#a7f175] px-4 py-2.5 text-sm font-bold text-[#0c100b]"
              >
                <Sparkles className="size-4" aria-hidden="true" />
                <span>Open Studio Workbench</span>
              </Link>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
