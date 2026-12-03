"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Users, Gift, Sparkles } from "lucide-react";

const THIRTY_MINUTES = 30 * 60 * 1000;
const SPOTS_LEFT = 32;

interface TimeLeft {
  minutes: number;
  seconds: number;
  milliseconds: number;
}

export default function CountdownTimer() {
  const t = useTranslations("pricing.countdown");
  const [timeLeft, setTimeLeft] = useState<TimeLeft>({ minutes: 0, seconds: 0, milliseconds: 0 });
  const deadlineRef = useRef<number>(Date.now() + THIRTY_MINUTES);

  const getTimeLeft = (remainingMs: number): TimeLeft => {
    const displayMs = Math.max(remainingMs - 10, 0);
    return {
      minutes: Math.floor(displayMs / (1000 * 60)),
      seconds: Math.floor((displayMs / 1000) % 60),
      milliseconds: Math.floor((displayMs % 1000) / 10),
    };
  };

  useEffect(() => {
    const tick = () => {
      const now = Date.now();
      let remaining = deadlineRef.current - now;

      if (remaining <= 0) {
        deadlineRef.current = now + THIRTY_MINUTES;
        remaining = deadlineRef.current - now;
      }

      setTimeLeft(getTimeLeft(remaining));
    };

    tick();
    const interval = setInterval(tick, 10);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    // no-op: reserved for future simple animations if needed
  }, []);

  const formatNumber = (num: number, digits: number = 2): string => {
    return num.toString().padStart(digits, "0");
  };

  const structuredData = {
    "@context": "https://schema.org",
    "@type": "Offer",
    "name": t("save_50_annual"),
    "description": t("save_50_annual"),
    "price": "40% off",
    "priceCurrency": "USD",
    "availability": "https://schema.org/LimitedAvailability",
    "inventoryLevel": {
      "@type": "QuantitativeValue",
      "value": SPOTS_LEFT,
    },
    "validFrom": new Date().toISOString(),
    "category": "Subscription",
    "seller": {
      "@type": "Organization",
      "name": "AffinityStudio Pro",
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(structuredData),
        }}
      />

      <div className="mx-auto mb-3 w-full max-w-7xl px-4">
        <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl shadow-slate-950/8 backdrop-blur-sm">
          <div className="absolute inset-0 bg-[linear-gradient(110deg,rgba(255,255,255,0),rgba(16,185,129,0.10),rgba(255,255,255,0))] bg-[length:220%_100%] animate-shimmer opacity-80" />

          <div className="relative z-10 px-3 py-3 sm:px-6 sm:py-4">
            <div className="flex items-center justify-center gap-2 whitespace-nowrap md:gap-4">
              <div className="flex shrink-0 items-center gap-1.5 md:gap-3">
                <div className="flex items-center gap-1">
                  <div className="min-w-[30px] rounded-lg bg-slate-950 px-1 py-1 text-center text-white shadow-sm md:min-w-[42px] md:px-1.5">
                    <span className="text-xs font-black leading-none tabular-nums md:text-lg">
                      {formatNumber(timeLeft.minutes)}
                    </span>
                  </div>
                  <span className="text-xs font-black leading-none text-slate-400 md:text-base">:</span>
                  <div className="min-w-[30px] rounded-lg bg-slate-950 px-1 py-1 text-center text-white shadow-sm md:min-w-[42px] md:px-1.5">
                    <span className="text-xs font-black leading-none tabular-nums md:text-lg">
                      {formatNumber(timeLeft.seconds)}
                    </span>
                  </div>
                  <span className="text-xs font-black leading-none text-slate-400 md:text-base">:</span>
                  <div className="min-w-[30px] rounded-lg bg-slate-950 px-1 py-1 text-center text-white shadow-sm md:min-w-[42px] md:px-1.5">
                    <span className="text-xs font-black leading-none tabular-nums md:text-lg">
                      {formatNumber(timeLeft.milliseconds, 2)}
                    </span>
                  </div>
                </div>
                <Gift className="hidden h-4 w-4 text-emerald-600 sm:block md:h-5 md:w-5" />
                <div className="hidden items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-slate-950 ring-1 ring-slate-200 sm:flex md:px-3 md:py-1">
                  <Sparkles className="h-3 w-3 text-emerald-500 md:h-4 md:w-4" />
                  <span className="whitespace-nowrap text-[10px] font-bold md:text-sm">
                    {t("limited_offer")}
                  </span>
                </div>
                <div className="hidden items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 shadow-sm ring-1 ring-emerald-100 sm:flex md:px-3 md:py-1">
                  <Users className="h-3 w-3 text-emerald-700 md:h-4 md:w-4" />
                  <span className="whitespace-nowrap text-[11px] font-bold text-slate-950 md:text-sm">
                    {t("black_friday_special", { count: SPOTS_LEFT })}
                  </span>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5 md:gap-2.5">
                <Gift className="hidden h-4 w-4 text-emerald-600 sm:block md:h-5 md:w-5" />
                <div className="whitespace-nowrap text-center text-[11px] font-black leading-tight text-slate-950 sm:text-sm md:text-left md:text-base">
                  {t("save_50_annual")}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <style jsx>{`
        @keyframes shimmer {
          0% {
            transform: translateX(-100%);
          }
          100% {
            transform: translateX(100%);
          }
        }
        .animate-shimmer {
          animation: shimmer 3s infinite;
        }
      `}</style>
    </>
  );
}
