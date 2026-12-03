import { Image as ImageIcon, Layers3, Shirt, ShoppingBag, UserCircle, Wand2 } from "lucide-react";
import { getTranslations } from "next-intl/server";
import Image from "next/image";

export default async function PopularUses() {
  const t = await getTranslations("popular_uses");

  const uses = [
    {
      icon: ShoppingBag,
      title: t("uses.ecommerce.title"),
      description: t("uses.ecommerce.description"),
      image: "/imgs/popularcases/1.webp",
    },
    {
      icon: ImageIcon,
      title: t("uses.restoration.title"),
      description: t("uses.restoration.description"),
      image: "/imgs/popularcases/2.webp",
    },
    {
      icon: Shirt,
      title: t("uses.tryon.title"),
      description: t("uses.tryon.description"),
      image: "/imgs/popularcases/3.webp",
    },
    {
      icon: Wand2,
      title: t("uses.background.title"),
      description: t("uses.background.description"),
      image: "/imgs/popularcases/4.webp",
    },
    {
      icon: Layers3,
      title: t("uses.text_editing.title"),
      description: t("uses.text_editing.description"),
      image: "/imgs/popularcases/5.webp",
    },
    {
      icon: UserCircle,
      title: t("uses.avatar.title"),
      description: t("uses.avatar.description"),
      image: "/imgs/popularcases/6.webp",
    },
  ];

  return (
    <section
      id="popular-uses"
      className="relative overflow-hidden bg-black py-14 text-white md:py-24"
    >
      <div className="absolute left-1/2 top-0 h-px w-1/3 bg-gradient-to-r from-transparent via-emerald-200/50 to-transparent" />

      <div className="landing-wide-shell">
        <div className="mb-12 text-center md:mb-14">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/10 px-4 py-1.5 text-xs font-bold text-emerald-300 shadow-sm backdrop-blur">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            Use cases
          </div>
          <h2 className="mx-auto max-w-3xl text-balance text-4xl font-black leading-[1.02] tracking-[-0.03em] text-white md:text-6xl">
            {t("title")}
          </h2>
          <p className="mx-auto mt-4 max-w-2xl text-lg leading-8 text-slate-400">
            {t("description")}
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-3">
          {uses.map((use, index) => (
            <div
              key={index}
              className="group overflow-hidden rounded-[24px] border border-white/10 bg-[#0b100e] shadow-sm transition-all duration-300 hover:-translate-y-1 hover:border-emerald-400/25 hover:shadow-xl"
            >
              <div className="p-5 sm:p-6">
                <div className="mb-4 flex items-center justify-between gap-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-slate-800 to-slate-950 text-white shadow-md transition-all duration-300 group-hover:from-emerald-800 group-hover:to-emerald-700">
                    <use.icon className="h-5 w-5" />
                  </div>
                  <span className="rounded-full bg-white/[0.06] px-2 py-0.5 font-mono text-[10px] font-bold text-slate-500">
                    0{index + 1}
                  </span>
                </div>

                <h3 className="text-lg font-black leading-tight text-white transition-colors group-hover:text-emerald-300">
                  {use.title}
                </h3>
                <p className="mt-2 text-sm leading-6 text-slate-400">
                  {use.description}
                </p>
              </div>

              <div className="relative h-48 w-full overflow-hidden bg-slate-950">
                <Image
                  src={use.image}
                  alt={use.title}
                  fill
                  className="object-cover transition duration-500 group-hover:scale-105"
                  sizes="(max-width: 768px) 100vw, (max-width: 1200px) 33vw, 400px"
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
