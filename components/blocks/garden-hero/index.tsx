"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarImage } from "@/components/ui/avatar";
import { Star, Activity, Zap } from "lucide-react";
import { useScrollAnimation } from "@/components/hooks/useScrollAnimation";
import { useTranslations } from "next-intl";
import { useAppContext } from "@/contexts/app";
import Icon from "@/components/icon";

export default function GardenHero() {
  const t = useTranslations('hero');
  const { ref, isVisible } = useScrollAnimation();
  const { setShowSignModal } = useAppContext();
  const [userCount, setUserCount] = React.useState(0);
  const targetUsers = 99;
  
  // 轮播图片配置
  const heroImages = [
    "/imgs/heroimages/showcase1.avif",
    "/imgs/heroimages/showcase2.avif",
    "/imgs/heroimages/showcase3.avif",
    "/imgs/heroimages/showcase4.avif",
  ];
  const [currentImageIndex, setCurrentImageIndex] = React.useState(0);

  React.useEffect(() => {
    if (!isVisible) return;
    // 动态递增到 99
    let raf = 0;
    const start = performance.now();
    const duration = 1200; // 1.2s 平滑增长
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3); // easeOutCubic
      const value = Math.floor(eased * targetUsers);
      setUserCount(value);
      if (progress < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        setUserCount(targetUsers);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isVisible]);

  // 图片轮播效果 - 每2秒切换一次
  React.useEffect(() => {
    const interval = setInterval(() => {
      setCurrentImageIndex((prevIndex) => (prevIndex + 1) % heroImages.length);
    }, 2000); // 2秒切换一次

    return () => clearInterval(interval);
  }, [heroImages.length]);
  return (
    <section 
      ref={ref}
      id="home"
      className={`relative overflow-hidden bg-background py-7 transition-all duration-1000 sm:py-10 lg:flex lg:min-h-[calc(100vh-104px)] lg:items-center lg:py-8 ${
        isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-20'
      }`}
    >
      {/* 深色主题渐变背景 */}
      <div className="absolute inset-0 hero-gradient opacity-90"></div>
      <div className="absolute inset-0 bg-gradient-to-br from-emerald-200/5 via-transparent to-teal-200/5"></div>
      
      {/* 暖黑风格装饰元素（移动端隐藏，减少视觉噪音） */}
      <div className="hidden md:block absolute inset-0 overflow-hidden">
        <div className="absolute -top-10 -left-10 md:top-20 md:left-20 w-72 h-72 md:w-96 md:h-96 bg-gradient-radial from-emerald-200/10 to-transparent rounded-full blur-3xl"></div>
        <div className="absolute -bottom-10 -right-10 md:bottom-20 md:right-20 w-64 h-64 md:w-80 md:h-80 bg-gradient-radial from-teal-200/14 to-transparent rounded-full blur-3xl"></div>
      </div>
      
      <div className="container mx-auto px-4 sm:px-6 relative z-10">
        {/* 左右分栏布局 */}
        <div className="grid items-center gap-8 lg:grid-cols-[0.95fr_1.05fr] lg:gap-14">
          {/* 左侧内容区域 */}
          <div className="space-y-4 sm:space-y-5 lg:space-y-5">
            {/* Sign-in incentive banner */}
            <div className="hidden justify-start sm:flex">
              <button
                aria-label="open sign in"
                onClick={() => setShowSignModal(true)}
                className="group inline-flex items-center gap-2 rounded-full border border-emerald-400/35 bg-emerald-500/10 px-3 py-1.5 text-left shadow-sm backdrop-blur hover:bg-emerald-500/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary md:gap-3 md:px-4 md:py-2"
              >
                <span className="inline-flex items-center gap-1.5 sm:gap-2 text-xs md:text-sm text-slate-700">
                  <span className="inline-flex h-5 w-5 sm:h-6 sm:w-6 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                    <Icon name="RiSparkling2Line" className="size-3 sm:size-4" />
                  </span>
                  {t('banner')}
                </span>
                <span className="shrink-0 rounded-full border border-emerald-300 bg-emerald-50 px-2 sm:px-3 py-0.5 sm:py-1 text-xs font-semibold text-emerald-700 group-hover:bg-emerald-100">
                  <Icon name="RiArrowRightSLine" className="size-3 sm:size-4" />
                </span>
              </button>
            </div>
            {/* Highlight Subtitle - Google's new image model style */}
            {t("highlight_subtitle") && (
              <div className="-mt-2 mb-2 sm:mb-3 overflow-visible pb-1">
                <p className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl xl:text-6xl font-bold leading-[1.2] sm:leading-[1.3] whitespace-nowrap overflow-visible">
                  <span className="inline-block bg-gradient-to-r from-emerald-700 via-emerald-500 to-teal-500 bg-clip-text text-transparent overflow-visible pb-0.5">
                    {t("highlight_subtitle")}
                  </span>
                </p>
              </div>
            )}
            {/* Main Title with gradient */}
            <h1 className="max-w-2xl text-[2.15rem] font-black leading-[1.05] tracking-[-0.035em] sm:text-5xl md:text-6xl lg:text-[3.85rem] xl:text-[4.25rem]">
              <span className="text-slate-950">
                {t("title")}
              </span>
            </h1>
            
            {/* Subtitle */}
            <p className="max-w-2xl text-lg font-bold leading-7 text-muted-foreground sm:text-xl lg:text-[1.35rem]">
              {t("subtitle")}
            </p>

            <Button
              size="lg"
              className="hidden h-14 w-fit rounded-xl bg-gradient-to-r from-emerald-500 via-emerald-400 to-teal-400 px-8 text-lg font-black text-white shadow-[0_18px_50px_rgba(5,150,105,0.20)] transition-all duration-300 hover:-translate-y-0.5 hover:from-emerald-600 hover:via-emerald-500 hover:to-teal-500 hover:shadow-[0_22px_60px_rgba(5,150,105,0.28)] lg:inline-flex"
              onClick={() => {
                const uploadSection = document.getElementById('upload-section');
                if (uploadSection) {
                  uploadSection.scrollIntoView({ behavior: 'smooth' });
                }
              }}
            >
              {t("button")}
            </Button>
            
            {/* Description - Hidden on mobile for space, but still in HTML for SEO */}
            <p className="hidden max-w-xl text-base leading-7 text-muted-foreground md:block">
              {t("description")}
            </p>

            {/* 特色功能标签 */}
            <div className="flex flex-wrap gap-2 sm:gap-3">
              <div className="rounded-full border border-emerald-200 bg-white/80 px-2.5 py-1 text-[10px] font-semibold text-slate-700 shadow-sm backdrop-blur-sm sm:px-4 sm:py-2 sm:text-sm">
                Support 100+ Languages
              </div>
              <div className="rounded-full border border-emerald-200 bg-white/80 px-2.5 py-1 text-[10px] font-semibold text-slate-700 shadow-sm backdrop-blur-sm sm:px-4 sm:py-2 sm:text-sm">
                Keep Original Layout
              </div>
              <div className="rounded-full border border-emerald-200 bg-white/80 px-2.5 py-1 text-[10px] font-semibold text-slate-700 shadow-sm backdrop-blur-sm sm:px-4 sm:py-2 sm:text-sm">
                Fast & Accurate
              </div>
            </div>
          
            {/* CTA Button */}
            <Button 
              size="lg"
              className="h-12 w-full rounded-xl bg-gradient-to-r from-emerald-500 via-emerald-400 to-teal-400 px-6 text-base font-black text-white shadow-[0_18px_50px_rgba(5,150,105,0.20)] transition-all duration-300 hover:-translate-y-0.5 hover:from-emerald-600 hover:via-emerald-500 hover:to-teal-500 hover:shadow-[0_22px_60px_rgba(5,150,105,0.28)] sm:h-14 sm:w-auto sm:px-8 sm:text-lg lg:hidden"
              onClick={() => {
                const uploadSection = document.getElementById('upload-section');
                if (uploadSection) {
                  uploadSection.scrollIntoView({ behavior: 'smooth' });
                }
              }}
            >
              {t("button")}
            </Button>

            {/* Trust / Social proof card with bordered style - 移动端隐藏 */}
            <div className="hidden lg:block w-full max-w-md">
              <div className="rounded-2xl border border-emerald-900/10 bg-white/75 px-5 py-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur">
                <div className="flex flex-col items-start gap-4">
                  {/* Avatars + LIVE */}
                  <div className="flex items-center gap-3">
                    <div className="inline-flex -space-x-2">
                      {Array.from({ length: 5 }).map((_, index) => (
                        <Avatar
                          className={`size-10 border ${index === 1 ? "ring-2 ring-emerald-400" : ""}`}
                          key={index}
                        >
                          <AvatarImage src={`/imgs/users/${index + 6}.png`} alt={`User ${index + 1}`} />
                        </Avatar>
                      ))}
                    </div>
                    <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200">
                      <Activity className="h-3.5 w-3.5" /> LIVE
                    </span>
                  </div>

                  {/* Rating + counts */}
                  <div className="flex flex-col items-start gap-1">
                    <div className="flex items-center gap-1">
                      {Array.from({ length: 5 }).map((_, index) => (
                        <Star key={index} className="size-4 fill-emerald-500 text-emerald-500" />
                      ))}
                      <span className="ml-1 inline-flex items-center gap-1 text-sm font-semibold text-emerald-700">
                        5.0
                        <span className="ml-1 inline-flex items-center rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                          <Zap className="mr-1 h-3 w-3" />
                          fast
                        </span>
                      </span>
                    </div>
                    <div className="text-sm font-medium text-muted-foreground">
                      from <span className="text-foreground">{userCount >= targetUsers ? `${targetUsers}+` : `${userCount}+`}</span> happy users
                      <span className="mx-2">•</span>
                      <span className="text-foreground">30+</span> verified reviews
                    </div>
                  </div>

                  {/* Status row */}
                  <div className="flex items-center gap-3 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-1 text-emerald-700 ring-1 ring-emerald-200">
                      <Activity className="h-3.5 w-3.5" /> Active now
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50/80 px-2 py-1 text-foreground/80 ring-1 ring-emerald-900/10">
                      ✓ Verified
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 右侧图片区域 - 移动端隐藏 */}
          <div className="relative mt-3 hidden justify-center lg:mt-0 lg:block">
            <div className="relative mx-auto w-full max-w-xl overflow-hidden rounded-2xl border border-emerald-900/10 bg-white/85 p-2 shadow-[0_30px_100px_rgba(15,23,42,0.12)]">
              {/* 轮播容器 */}
              <div className="relative w-full aspect-[3/2]">
                {heroImages.map((image, index) => (
                  <div
                    key={index}
                    className={`absolute inset-0 transition-opacity duration-500 ${
                      index === currentImageIndex ? 'opacity-100 z-10' : 'opacity-0 z-0'
                    }`}
                  >
                    <img
                      src={image}
                      alt={`Showcase ${index + 1}`}
                      className="h-full w-full rounded-xl object-cover shadow-2xl"
                      loading={index === 0 ? "eager" : "lazy"}
                      fetchPriority={index === 0 ? "high" : "auto"}
                    />
                  </div>
                ))}
              </div>
              {/* 轮播指示器 */}
              <div className="absolute bottom-4 left-1/2 transform -translate-x-1/2 z-20 flex gap-2">
                {heroImages.map((_, index) => (
                  <button
                    key={index}
                    onClick={() => setCurrentImageIndex(index)}
                    className={`h-2 rounded-full transition-all duration-300 ${
                      index === currentImageIndex
                        ? 'w-8 bg-white'
                        : 'w-2 bg-emerald-50/800 hover:bg-white/75'
                    }`}
                    aria-label={`Go to slide ${index + 1}`}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
