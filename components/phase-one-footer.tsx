import Link from "next/link";
import Image from "next/image";
import { Mail } from "lucide-react";

import FooterPartners from "@/components/blocks/footer/footer-partners";
import { SITE_DESCRIPTION, SITE_NAME } from "@/lib/seo";

const footerLinks = [
  { href: "/about/", label: "About" },
  { href: "/privacy-policy/", label: "Privacy Policy" },
  { href: "/terms-of-service/", label: "Terms of Service" },
  { href: "/refund-policy/", label: "Refund Policy" },
];

export default function PhaseOneFooter() {
  return (
    <footer
      data-phase-one-footer
      className="border-t border-white/[0.08] bg-black py-10 text-white"
    >
      <div className="landing-wide-shell flex flex-col gap-8 md:flex-row md:items-end md:justify-between">
        <div className="max-w-xl">
          <p className="text-xl font-black tracking-tight">{SITE_NAME}</p>
          <p className="mt-3 text-sm leading-6 text-slate-400">
            {SITE_DESCRIPTION}
          </p>
          <a
            href="mailto:support@affinitystudio.org"
            className="mt-4 inline-flex items-center gap-2 text-sm text-slate-400 transition-colors hover:text-white"
          >
            <Mail className="size-4" aria-hidden="true" />
            <span>support@affinitystudio.org</span>
          </a>
        </div>

        <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-3 text-sm text-slate-400">
          {footerLinks.map((link) => (
            <Link key={link.href} href={link.href} className="transition-colors hover:text-white">
              <span>{link.label}</span>
            </Link>
          ))}
        </nav>
      </div>

      <div className="landing-wide-shell mt-8 border-t border-white/[0.06] pt-5 text-xs text-slate-600">
        © {new Date().getFullYear()} {SITE_NAME}. All rights reserved.
      </div>

      <div className="landing-wide-shell mt-6 flex flex-wrap items-center justify-center gap-4">
        <a
          href="https://aiextension.ai/photo-tea"
          target="_blank"
          rel="noopener"
          className="inline-flex items-center"
        >
          <Image
            src="https://aiextension.ai/badges/aiextension-light.svg"
            alt="Featured on AIExtension.ai"
            width={200}
            height={54}
            style={{ height: 15, width: "auto" }}
            className="h-[15px] w-auto"
            loading="lazy"
            unoptimized
          />
        </a>
        <a
          href="https://stremit.io"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex max-w-full"
        >
          <Image
            src="https://stremit.io/static/img/badges/featured-on-stremit.png"
            alt="Featured on Stremit"
            width={240}
            height={89}
            className="h-auto w-40 max-w-full"
            loading="lazy"
            unoptimized
          />
        </a>
      </div>

      <FooterPartners />
    </footer>
  );
}
