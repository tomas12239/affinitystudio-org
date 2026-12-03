"use client";

import { useEffect, useRef } from "react";
import { useScrollAnimation } from "@/components/hooks/useScrollAnimation";
import { useTranslations } from "next-intl";
import Image from "next/image";

export default function GardenStyles() {
  const { ref: animationRef, isVisible } = useScrollAnimation();
  const scrollRef = useRef<HTMLDivElement>(null);
  const t = useTranslations('garden_styles');

  const rawStyles = t.raw('styles');
  const gardenStyles = Array.isArray(rawStyles) ? rawStyles : [];

  // 确保 gardenStyles 是数组，添加安全检查
  const stylesArray = Array.isArray(gardenStyles) ? gardenStyles : [];
  
  // 复制数组以创建无限滚动效果
  const duplicatedStyles = [...stylesArray, ...stylesArray];

  useEffect(() => {
    const scrollContainer = scrollRef.current;
    if (!scrollContainer) return;

    const scrollWidth = scrollContainer.scrollWidth;
    const clientWidth = scrollContainer.clientWidth;
    const scrollDistance = scrollWidth / 2;

    let scrollPosition = 0;
    const scrollSpeed = 0.5; // 滚动速度

    const scroll = () => {
      scrollPosition += scrollSpeed;
      
      // 当滚动到一半时重置到开始位置，创建无限滚动
      if (scrollPosition >= scrollDistance) {
        scrollPosition = 0;
      }
      
      scrollContainer.scrollLeft = scrollPosition;
    };

    const intervalId = setInterval(scroll, 16); // 约60fps

    return () => clearInterval(intervalId);
  }, []);

  return (
    <section 
      ref={animationRef}
      id="garden-styles"
      className={`py-12 md:py-24 bg-background relative overflow-hidden transition-all duration-1000 ${
        isVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-20'
      }`}
    >
      <div className="absolute inset-0 hero-gradient opacity-90"></div>
      <div className="absolute inset-0 bg-gradient-to-br from-amber-200/5 via-transparent to-yellow-200/5"></div>
      {/* 标题区域 */}
      <div className="container mx-auto px-6 mb-12 md:mb-20">
        <div className="text-center relative z-10">
          <h2 className="text-4xl md:text-5xl font-bold mb-6 text-white">
            {t('title')}
          </h2>
          <p className="text-xl text-foreground max-w-4xl mx-auto leading-relaxed">
            {t('description')}
          </p>
        </div>
      </div>
      
      {/* 全屏滚动区域 */}
      <div 
        ref={scrollRef}
        className="flex gap-8 overflow-hidden w-full"
        style={{ scrollBehavior: 'auto' }}
      >
        {duplicatedStyles.map((style, index) => (
          <div 
            key={index} 
            className="group cursor-pointer flex-shrink-0"
            style={{ width: '200px' }}
          >
            <div className="relative aspect-[9/16] overflow-hidden rounded-2xl shadow-xl hover:shadow-2xl transition-all duration-500">
              <Image 
                src={style.image} 
                alt={`${style.name} AI image generation style - AffinityStudio professional image creation`}
                width={200}
                height={356}
                sizes="(max-width: 768px) 200px, (max-width: 1024px) 200px, 200px"
                loading="lazy"
                className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700"
              />
              

              


              {/* Hover effect */}
              <div className="absolute inset-0 bg-amber-400/20 opacity-0 group-hover:opacity-100 transition-opacity duration-500"></div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
