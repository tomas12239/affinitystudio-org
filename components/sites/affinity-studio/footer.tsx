import Link from "next/link";
import { Mail } from "lucide-react";
import { SITE_EMAIL } from "@/lib/seo";

const TOOL_LINKS = [
  { href: "/#studio", label: "AI Photo Editor" },
  { href: "/ai-background-remover/", label: "AI Background Remover" },
  { href: "/ai-object-remover/", label: "AI Object Remover" },
  { href: "/ai-photo-upscaler/", label: "AI Photo Upscaler" },
  { href: "/ai-photo-enhancer/", label: "AI Photo Enhancer" },
];

const PLATFORM_LINKS = [
  { href: "/pricing/", label: "Pricing & Credit Packs" },
  { href: "/about/", label: "About AffinityStudio" },
  { href: "/contact/", label: "Contact Support" },
  { href: "/cookie-settings/", label: "Cookie Settings" },
];

const LEGAL_LINKS = [
  { href: "/privacy-policy/", label: "Privacy Policy" },
  { href: "/terms-of-service/", label: "Terms of Service" },
  { href: "/refund-policy/", label: "Refund Policy" },
  { href: "/cookie-policy/", label: "Cookie Policy" },
];

export default function AffinityFooter() {
  return (
    <footer className="relative overflow-hidden border-t border-white/[0.08] bg-[#050505] pt-16 text-[#d6d1c8]">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-12 pb-14 lg:grid-cols-12">
          {/* Brand + Independence disclosure */}
          <div className="lg:col-span-5">
            <Link href="/" className="inline-flex items-center gap-2.5">
              <img
                src="/logo.svg"
                alt="AffinityStudio logo"
                width={34}
                height={34}
                className="size-8 rounded-lg"
              />
              <span
                translate="no"
                className="notranslate font-serif text-xl font-bold tracking-tight text-white"
              >
                AffinityStudio
              </span>
            </Link>

            <p className="mt-4 max-w-md text-sm leading-6 text-[#a8a39b]">
              <span>
                Independent browser-based AI photo editor for prompt retouching,
                pixel color grading, alpha cutouts, object erasure, and 4K
                super-resolution exports.
              </span>
            </p>

            <div className="mt-5 inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#121110] px-3.5 py-2 text-sm text-[#e5e0d8]">
              <Mail className="size-4 text-[#a7f175]" aria-hidden="true" />
              <a
                href={`mailto:${SITE_EMAIL}`}
                className="hover:text-[#a7f175] transition-colors"
              >
                <span translate="no" className="notranslate">
                  {SITE_EMAIL}
                </span>
              </a>
            </div>

            <p className="mt-5 max-w-md text-xs leading-5 text-[#7f7a72]">
              <span>
                Independent web service: AffinityStudio (affinitystudio.org) is
                not affiliated with, endorsed by, or sponsored by Serif (Europe)
                Ltd. or Canva Pty Ltd.
              </span>
            </p>
          </div>

          {/* 3 Link columns */}
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:col-span-7">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#a7f175]">
                <span>Studio Tools</span>
              </p>
              <ul className="mt-4 space-y-2.5 text-sm">
                {TOOL_LINKS.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className="text-[#c5c0b7] transition hover:text-white"
                    >
                      <span>{item.label}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#a7f175]">
                <span>Platform</span>
              </p>
              <ul className="mt-4 space-y-2.5 text-sm">
                {PLATFORM_LINKS.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className="text-[#c5c0b7] transition hover:text-white"
                    >
                      <span>{item.label}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#a7f175]">
                <span>Legal & Trust</span>
              </p>
              <ul className="mt-4 space-y-2.5 text-sm">
                {LEGAL_LINKS.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className="text-[#c5c0b7] transition hover:text-white"
                    >
                      <span>{item.label}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        {/* Bottom copyright bar */}
        <div className="flex flex-col items-start justify-between gap-3 border-t border-white/[0.08] py-5 text-xs text-[#8a857d] sm:flex-row sm:items-center">
          <p>
            <span>
              © 2026 AffinityStudio (www.affinitystudio.org). All rights
              reserved.
            </span>
          </p>
          <p>
            <span>Browser AI Photo Editor · Support: {SITE_EMAIL}</span>
          </p>
        </div>
      </div>

      {/* Signature oversized obsidian studio watermark inspired by Affinity.studio */}
      <div
        aria-hidden="true"
        className="pointer-events-none relative mx-auto max-w-[1440px] select-none overflow-hidden px-4 pb-2 pt-4"
      >
        <div className="border-t border-white/[0.06] pt-3">
          <p
            translate="no"
            className="notranslate text-center font-serif text-[clamp(3.2rem,11.5vw,10.5rem)] font-bold leading-[0.86] tracking-[-0.04em] text-white/[0.055]"
          >
            affinitystudio
          </p>
        </div>
      </div>
    </footer>
  );
}
