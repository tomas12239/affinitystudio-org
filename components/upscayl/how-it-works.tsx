import {
  Columns2,
  Download,
  Maximize2,
  ScanSearch,
  Upload,
} from "lucide-react";
import type { UpscaylSectionContent } from "./types";

const stepIcons = [Upload, Maximize2, ScanSearch, Columns2, Download];

export default function UpscaylHowItWorks({
  content,
}: {
  content: UpscaylSectionContent;
}) {
  if (!content.title && content.items.length === 0) return null;

  const desktopGridClass =
    content.items.length === 4
      ? "xl:mx-auto xl:max-w-[100rem] xl:grid-cols-4"
      : "xl:grid-cols-5";

  return (
    <section className="relative overflow-hidden bg-black px-4 py-16 text-white sm:px-6 sm:py-20 lg:px-8 lg:py-24">
      <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-gradient-to-r from-transparent via-emerald-300/15 to-transparent" />
      <div className="landing-wide-shell">
        <header className="mx-auto w-full text-center">
          {content.eyebrow && (
            <p className="text-xs font-black uppercase tracking-[0.2em] text-emerald-300">
              {content.eyebrow}
            </p>
          )}
          {(content.title || content.title_accent) && (
            <h2 className="mt-4 text-balance text-4xl font-black leading-[0.95] tracking-[-0.03em] text-white md:text-[clamp(2rem,3vw,3.75rem)] xl:whitespace-nowrap">
              {content.title}{" "}
              {content.title_accent && (
                <span className="text-emerald-300">{content.title_accent}</span>
              )}
            </h2>
          )}
          {content.description && (
            <p className="mx-auto mt-4 max-w-3xl text-lg leading-8 text-slate-400">
              {content.description}
            </p>
          )}
        </header>

        <div
          className={`mt-12 grid gap-4 sm:grid-cols-2 ${desktopGridClass}`}
        >
          {content.items.map((item, index) => {
            const Icon = stepIcons[index] || Upload;
            return (
              <div
                key={`${item.title}-${index}`}
                className="relative flex min-h-64 flex-col rounded-3xl border border-white/10 bg-[#07100e] p-6 sm:p-7"
              >
                <div className="flex items-center justify-between">
                  <span className="text-5xl font-black tracking-[-0.06em] text-white/[0.07]">
                    0{index + 1}
                  </span>
                  <Icon className="size-6 text-emerald-300" />
                </div>
                <h3 className="mt-8 text-2xl font-black leading-tight">
                  {item.title}
                </h3>
                <p className="mt-3 text-sm leading-7 text-slate-400">
                  {item.description}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
