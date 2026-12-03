import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import HappyUsers from "./happy-users";
import HeroBg from "./bg";
import { Hero as HeroType } from "@/types/blocks/hero";
import Icon from "@/components/icon";
import { Link } from "@/i18n/routing";
import { BeforeAfterSlider } from "@/components/ui/before-after-slider";

export default function Hero({ hero }: { hero: HeroType }) {
  if (hero.disabled) {
    return null;
  }

  const highlightText = hero.highlight_text;
  let texts = null;
  if (highlightText) {
    texts = hero.title?.split(highlightText, 2);
  }

  return (
    <>
      <HeroBg />
      <section className="py-24 relative overflow-hidden bg-background min-h-screen flex items-center">
        {/* 美丽的渐变背景层 */}
        <div className="absolute inset-0 hero-gradient opacity-90"></div>
        <div className="absolute inset-0 bg-gradient-to-br from-amber-200/5 via-transparent to-yellow-200/5"></div>
        
        {/* 动态背景装饰 - 暖黑风格 */}
        <div className="absolute top-0 left-1/4 w-72 h-72 bg-gradient-to-r from-amber-200/10 to-yellow-100/10 rounded-full blur-3xl animate-pulse"></div>
        <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-gradient-to-r from-amber-100/8 to-yellow-100/8 rounded-full blur-3xl animate-pulse delay-1000"></div>
        <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 w-64 h-64 bg-gradient-to-r from-yellow-100/6 to-amber-100/6 rounded-full blur-2xl animate-bounce"></div>
        
        <div className="container relative z-10">
          {/* 左右分栏布局 */}
          <div className="grid lg:grid-cols-2 gap-12 items-center">
            {/* 左侧内容区域 */}
            <div className="space-y-8">
              {hero.show_badge && (
                <div className="flex items-center justify-start mb-8">
                  <div className="gradient-card rounded-lg p-4">
                    <img
                      src="/imgs/badges/phdaily.svg"
                      alt="Product Hunt Daily Badge - AffinityStudio"
                      width={120}
                      height={40}
                      className="h-10 object-cover"
                    />
                  </div>
                </div>
              )}
              {hero.announcement && (
                hero.announcement.url?.startsWith('#') || hero.announcement.url?.startsWith('http') ? (
                  <a
                    href={hero.announcement.url}
                    className="inline-flex items-center gap-3 rounded-full gradient-card border-0 px-4 py-2 text-sm backdrop-blur-md hover:scale-105 transition-transform duration-300"
                  >
                    {hero.announcement.label && (
                      <Badge className="bg-gradient-to-r from-purple-500 to-pink-500 text-white border-0">{hero.announcement.label}</Badge>
                    )}
                    <span className="font-medium">{hero.announcement.title}</span>
                  </a>
                ) : (
                  <Link
                    href={(hero.announcement.url || "") as any}
                    className="inline-flex items-center gap-3 rounded-full gradient-card border-0 px-4 py-2 text-sm backdrop-blur-md hover:scale-105 transition-transform duration-300"
                  >
                    {hero.announcement.label && (
                      <Badge className="bg-gradient-to-r from-purple-500 to-pink-500 text-white border-0">{hero.announcement.label}</Badge>
                    )}
                    <span className="font-medium">{hero.announcement.title}</span>
                  </Link>
                )
              )}

              {texts && texts.length > 1 ? (
                <h1 className="text-3xl sm:text-4xl md:text-5xl lg:text-6xl font-bold leading-tight drop-shadow-sm text-white text-balance max-w-4xl">
                  {texts[0]}
                  <span className="text-white">
                    {highlightText}
                  </span>
                  {texts[1]}
                </h1>
              ) : (
                <h1 className="text-3xl sm:text-4xl md:text-5xl lg:text-6xl font-bold leading-tight drop-shadow-sm text-white text-balance max-w-4xl">
                  {hero.title}
                </h1>
              )}

              <p
                className="text-xl md:text-2xl text-muted-foreground font-bold"
              >
                AI Image Generation • Creative Visual Platform
              </p>
              
              <p
                className="text-lg text-muted-foreground leading-relaxed"
                dangerouslySetInnerHTML={{ __html: hero.description || "" }}
              />

              {/* 特色功能标签 */}
              <div className="flex flex-wrap gap-3">
                <div className="bg-gradient-to-r from-purple-500/20 to-pink-500/20 backdrop-blur-sm border border-purple-500/30 rounded-full px-4 py-2 text-sm font-medium text-white">
                  Support 100+ Languages
                </div>
                <div className="bg-gradient-to-r from-blue-500/20 to-cyan-500/20 backdrop-blur-sm border border-blue-500/30 rounded-full px-4 py-2 text-sm font-medium text-white">
                  Keep Original Layout
                </div>
                <div className="bg-gradient-to-r from-green-500/20 to-emerald-500/20 backdrop-blur-sm border border-green-500/30 rounded-full px-4 py-2 text-sm font-medium text-white">
                  Fast & Accurate
                </div>
              </div>
              {hero.buttons && (
                <div className="flex flex-col gap-4 sm:flex-row">
                  {hero.buttons.map((item, i) => {
                    const isPrimary = item.variant === "default" || !item.variant;
                    const isAnchor = item.url?.startsWith('#') || item.url?.startsWith('http');
                    return (
                      isAnchor ? (
                        <a key={i} href={item.url} className="flex items-center group">
                          <Button
                            className={`transition-all duration-300 hover:scale-105 ${
                              isPrimary 
                                ? "bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-400 hover:from-amber-600 hover:via-amber-500 hover:to-yellow-500 text-black border-0 shadow-lg hover:shadow-xl" 
                                : "gradient-card border-0 hover:shadow-lg text-foreground hover:text-primary"
                            }`}
                            size="lg"
                            variant={item.variant || "default"}
                          >
                            {item.title}
                            {item.icon && (
                              <Icon name={item.icon} className="ml-2 group-hover:translate-x-1 transition-transform" />
                            )}
                          </Button>
                        </a>
                      ) : (
                        <Link key={i} href={(item.url || "") as any} className="flex items-center group">
                          <Button
                            className={`transition-all duration-300 hover:scale-105 ${
                              isPrimary 
                                ? "bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-400 hover:from-amber-600 hover:via-amber-500 hover:to-yellow-500 text-black border-0 shadow-lg hover:shadow-xl" 
                                : "gradient-card border-0 hover:shadow-lg text-foreground hover:text-primary"
                            }`}
                            size="lg"
                            variant={item.variant || "default"}
                          >
                            {item.title}
                            {item.icon && (
                              <Icon name={item.icon} className="ml-2 group-hover:translate-x-1 transition-transform" />
                            )}
                          </Button>
                        </Link>
                      )
                    );
                  })}
                </div>
              )}
              {hero.tip && (
                <p className="text-md text-muted-foreground font-medium">{hero.tip}</p>
              )}
              {hero.show_happy_users && <HappyUsers />}
            </div>

            {/* 右侧图片区域 */}
            <div className="relative">
              <BeforeAfterSlider
                beforeImage="/imgs/heroimages/before.webp"
                afterImage="/imgs/heroimages/after.webp"
                beforeLabel="Original"
                afterLabel="AI Generated"
                className="w-full max-w-lg mx-auto"
              />
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
