"use client";

import * as React from "react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useAppContext } from "@/contexts/app";
import {
  rememberAuthSource,
  trackAnalyticsEvent,
} from "@/lib/analytics";
import { cn } from "@/lib/utils";
import { Check, Sparkles } from "lucide-react";
import { signIn } from "@/lib/draft-sign-in";
import { startGoogleOAuthSignIn } from "@/lib/google-oauth-signin";
import { useAvailableAuthProviders } from "@/hooks/useAvailableAuthProviders";
import { NEW_USER_TRIAL_CREDITS } from "@/lib/new-user-trial";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { SiGithub, SiGoogle } from "react-icons/si";
import { localizePath } from "@/i18n/locale";

const SIGN_IN_WINDOW_SECONDS = 10 * 60;
const SHOWCASE_SLIDE_DURATION_MS = 4500;

export default function SignModal() {
  const t = useTranslations();
  const locale = useLocale();
  const { showSignModal, setShowSignModal } = useAppContext();
  const [secondsLeft, setSecondsLeft] = React.useState(
    SIGN_IN_WINDOW_SECONDS
  );

  React.useEffect(() => {
    if (!showSignModal) return;

    setSecondsLeft(SIGN_IN_WINDOW_SECONDS);
    trackAnalyticsEvent("SignModalViewed", { source: "sign_modal" });

    const interval = window.setInterval(() => {
      setSecondsLeft((current) => Math.max(0, current - 1));
    }, 1000);

    return () => window.clearInterval(interval);
  }, [showSignModal]);

  const minutes = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const seconds = String(secondsLeft % 60).padStart(2, "0");

  const benefits = [
    t("sign_modal.benefit_free_credits", {
      defaultMessage: `${NEW_USER_TRIAL_CREDITS} free starter credits when you sign in (3 AI photo edits)`,
    }),
    t("sign_modal.benefit_video_models", {
      defaultMessage: "Edit photos & create visuals with studio AI models",
    }),
    t("sign_modal.benefit_image_models", {
      defaultMessage: "Download watermark-free images in full resolution",
    }),
    t("sign_modal.benefit_library", {
      defaultMessage: "Save and manage every creation in your cloud library",
    }),
  ];

  return (
    <Dialog open={showSignModal} onOpenChange={setShowSignModal}>
      <DialogContent
        overlayClassName="bg-black/75 backdrop-blur-sm"
        className="max-h-[calc(100dvh-20px)] w-[calc(100vw-20px)] max-w-[440px] gap-0 overflow-y-auto rounded-[24px] border border-white/15 bg-[#121110] p-0 text-[#f5f2eb] shadow-[0_32px_100px_rgba(0,0,0,0.65)] sm:w-[calc(100vw-32px)] sm:rounded-[28px] lg:grid lg:min-h-[640px] lg:max-w-[1040px] lg:grid-cols-[0.92fr_1.08fr] lg:overflow-hidden [&>button]:right-4 [&>button]:top-4 [&>button]:z-30 [&>button]:grid [&>button]:size-9 [&>button]:place-items-center [&>button]:rounded-full [&>button]:bg-white/10 [&>button]:text-[#d8d3ca] [&>button]:opacity-100 [&>button]:ring-0 [&>button:hover]:bg-white/20 [&>button:hover]:text-white"
      >
        <DialogHeader className="sr-only">
          <DialogTitle>
            {t("sign_modal.welcome_title", {
              defaultMessage: "Welcome to AffinityStudio",
            })}
          </DialogTitle>
          <DialogDescription>
            {t("sign_modal.sign_in_description", {
              defaultMessage:
                "Sign in to edit photos, claim free credits, and save your work.",
            })}
          </DialogDescription>
        </DialogHeader>

        <ShowcasePanel />

        <section className="relative flex min-h-0 flex-col justify-center overflow-hidden bg-[#121110] px-6 pb-6 pt-8 sm:px-10 sm:pb-9 sm:pt-10 lg:px-12 lg:pb-10 lg:pt-12">
          <header className="relative flex items-start gap-4 pr-9 sm:gap-5">
            <div className="mt-1 grid size-11 shrink-0 place-items-center rounded-2xl bg-[#a7f175] text-[#0c100b] shadow-[0_0_24px_rgba(167,241,117,0.28)] sm:size-12">
              <Sparkles className="size-6 sm:size-7" strokeWidth={2.4} />
            </div>
            <div>
              <p className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-[#a7f175]">
                <span>
                  {t("sign_modal.eyebrow", {
                    defaultMessage: "Create without limits",
                  })}
                </span>
              </p>
              <h2 className="max-w-md text-[28px] font-black leading-[1.08] tracking-[-0.03em] text-[#f5f2eb] sm:text-[34px] lg:text-[38px]">
                <span>
                  {t("sign_modal.welcome_title", {
                    defaultMessage: "Welcome to AffinityStudio",
                  })}
                </span>
              </h2>
            </div>
          </header>

          <div className="relative mt-6 flex flex-wrap items-center gap-x-2.5 gap-y-2 text-sm text-[#c4bfb6] sm:mt-8 sm:text-base">
            <span>
              {t("sign_modal.countdown_prefix", {
                defaultMessage: "Sign in within",
              })}
            </span>
            <span
              aria-live="polite"
              aria-label={`${minutes} minutes ${seconds} seconds`}
              translate="no"
              className="rounded-xl border border-[#a7f175]/35 bg-[#a7f175]/10 px-3.5 py-1.5 font-mono text-lg font-black tracking-[0.14em] text-[#a7f175]"
            >
              <span>{minutes}</span>
              <span aria-hidden="true"> : </span>
              <span>{seconds}</span>
            </span>
            <span>
              {t("sign_modal.countdown_suffix", {
                defaultMessage: "to unlock:",
              })}
            </span>
          </div>

          <ul className="relative mt-6 space-y-3.5 sm:mt-7 sm:space-y-4">
            {benefits.map((benefit) => (
              <li
                className="grid grid-cols-[24px_minmax(0,1fr)] items-start gap-3 text-sm font-semibold leading-6 text-[#ebe6de] sm:grid-cols-[28px_minmax(0,1fr)] sm:gap-3.5 sm:text-[15px]"
                key={benefit}
              >
                <span
                  aria-hidden="true"
                  className="mt-0.5 grid size-6 place-items-center rounded-full bg-[#a7f175]/15 text-[#a7f175] sm:size-7"
                >
                  <Check className="size-3.5 sm:size-4" strokeWidth={3} />
                </span>
                <span>{benefit}</span>
              </li>
            ))}
          </ul>

          <div className="relative my-6 flex items-center gap-3 text-center text-xs font-medium text-[#8e8980] sm:my-7 sm:text-sm">
            <span className="h-px flex-1 bg-white/10" />
            <Sparkles
              aria-hidden="true"
              className="size-4 shrink-0 text-[#a7f175]"
            />
            <span className="text-[#aba69d]">
              {t("sign_modal.one_account", {
                defaultMessage: "One studio account. Every photo workflow.",
              })}
            </span>
            <span className="h-px flex-1 bg-white/10" />
          </div>

          <AuthButtons />

          <p className="relative mt-5 text-center text-[11px] leading-5 text-[#9c978e] sm:text-xs">
            <span>
              {t("sign_modal.disclaimer", {
                defaultMessage: "By continuing, you agree to our",
              })}
            </span>{" "}
            <Link
              href={localizePath(locale, "/terms-of-service/")}
              className="font-medium text-[#e4dfd7] underline decoration-white/25 underline-offset-4 transition hover:text-[#a7f175]"
            >
              <span>
                {t("sign_modal.terms", {
                  defaultMessage: "Terms of Service",
                })}
              </span>
            </Link>{" "}
            <span>{t("sign_modal.and", { defaultMessage: "and" })}</span>{" "}
            <Link
              href={localizePath(locale, "/privacy-policy/")}
              className="font-medium text-[#e4dfd7] underline decoration-white/25 underline-offset-4 transition hover:text-[#a7f175]"
            >
              <span>
                {t("sign_modal.privacy", {
                  defaultMessage: "Privacy Policy",
                })}
              </span>
            </Link>
            <span>.</span>
          </p>
        </section>
      </DialogContent>
    </Dialog>
  );
}

function ShowcasePanel() {
  const t = useTranslations();
  const [activeSlide, setActiveSlide] = React.useState(0);

  const slides = [
    {
      model: "AffinityStudio Portrait",
      image: "/images/affinity-studio/studio-portrait.webp",
      backgroundSize: "cover",
      backgroundPosition: "center",
      badge: t("sign_modal.showcase_studio_badge", {
        defaultMessage: "AffinityStudio Online",
      }),
      title: t("sign_modal.showcase_studio_title", {
        defaultMessage: "Shape every detail",
      }),
      description: t("sign_modal.showcase_studio_description", {
        defaultMessage:
          "Turn raw photos and prompts into polished, studio-grade visuals in seconds.",
      }),
    },
    {
      model: "Street & Color Grade",
      image: "/images/affinity-studio/studio-street-grade.webp",
      backgroundSize: "cover",
      backgroundPosition: "center",
      badge: t("sign_modal.showcase_color_badge", {
        defaultMessage: "Pixel Darkroom",
      }),
      title: t("sign_modal.showcase_color_title", {
        defaultMessage: "Make every frame shine",
      }),
      description: t("sign_modal.showcase_color_description", {
        defaultMessage:
          "Apply balanced tonal curves, shadow recovery, and one-click retouching right in your browser.",
      }),
    },
    {
      model: "Architecture & 4K Upscale",
      image: "/images/affinity-studio/studio-architecture.webp",
      backgroundSize: "cover",
      backgroundPosition: "center",
      badge: t("sign_modal.showcase_badge", {
        defaultMessage: "AI Photo Lab",
      }),
      title: t("sign_modal.showcase_title", {
        defaultMessage: "Create without limits",
      }),
      description: t("sign_modal.showcase_description", {
        defaultMessage:
          "Edit, upscale, and export crisp watermark-free photography in one workspace.",
      }),
    },
  ];

  React.useEffect(() => {
    const interval = window.setInterval(() => {
      setActiveSlide((current) => (current + 1) % slides.length);
    }, SHOWCASE_SLIDE_DURATION_MS);

    return () => window.clearInterval(interval);
  }, [slides.length]);

  const slide = slides[activeSlide];

  return (
    <aside
      aria-label={t("sign_modal.showcase_region_label", {
        defaultMessage: "Featured AffinityStudio photography",
      })}
      className="relative hidden min-h-[640px] overflow-hidden border-r border-white/10 bg-[#090908] lg:block"
    >
      {slides.map((item, index) => (
        <div
          aria-hidden="true"
          className={cn(
            "absolute inset-0 bg-no-repeat transition-opacity duration-700 ease-out motion-reduce:transition-none",
            index === activeSlide ? "opacity-100" : "opacity-0"
          )}
          key={item.model}
          style={{
            backgroundImage: `url("${item.image}")`,
            backgroundPosition: item.backgroundPosition,
            backgroundSize: item.backgroundSize,
          }}
        />
      ))}
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(9,9,8,0.12)_20%,rgba(9,9,8,0.45)_58%,rgba(9,9,8,0.92)_100%)]" />
      <div className="absolute inset-x-0 bottom-0 p-8">
        <span className="inline-flex rounded-full bg-[#a7f175] px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#0c100b] shadow-xs">
          <span>{slide.badge}</span>
        </span>
        <h3 className="mt-3.5 text-[28px] font-black leading-tight tracking-[-0.03em] text-white">
          <span>{slide.title}</span>
        </h3>
        <p className="mt-2.5 max-w-sm text-sm leading-6 text-white/85">
          <span>{slide.description}</span>
        </p>
        <div className="mt-6 grid grid-cols-3 gap-2.5">
          {slides.map((item, index) => (
            <button
              aria-label={t("sign_modal.showcase_select_model", {
                defaultMessage: "Show {model} example",
                model: item.model,
              })}
              aria-pressed={index === activeSlide}
              className="group text-left"
              key={item.model}
              onClick={() => setActiveSlide(index)}
              type="button"
            >
              <span
                className={cn(
                  "block h-1 rounded-full transition-colors duration-300",
                  index === activeSlide
                    ? "bg-[#a7f175]"
                    : "bg-white/30 group-hover:bg-white/55"
                )}
              />
              <span
                className={cn(
                  "mt-2 block text-[10px] font-bold transition-colors duration-300",
                  index === activeSlide
                    ? "text-white"
                    : "text-white/60 group-hover:text-white/90"
                )}
              >
                <span>{item.model}</span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </aside>
  );
}

function AuthButtons({ className }: React.ComponentProps<"div">) {
  const t = useTranslations();
  const [signingProvider, setSigningProvider] = React.useState<string | null>(null);
  const availableProviders = useAvailableAuthProviders();

  return (
    <div className={cn("relative w-full space-y-3", className)}>
      {availableProviders.google && (
        <Button
          className="flex min-h-[50px] w-full items-center justify-center gap-3 rounded-xl border-0 bg-[#a7f175] px-5 py-3 text-[15px] font-bold text-[#0c100b] shadow-[0_14px_32px_rgba(167,241,117,0.22)] transition hover:bg-[#baf690] sm:text-base"
          disabled={Boolean(signingProvider)}
          onClick={() => {
            if (signingProvider) return;
            rememberAuthSource("sign_modal");
            trackAnalyticsEvent("AuthProviderClicked", {
              source: "sign_modal",
              provider: "google",
            });
            const currentReturnUrl =
              typeof window !== "undefined"
                ? `${window.location.pathname}${window.location.search}` || "/"
                : "/";
            const signInAttempt = startGoogleOAuthSignIn(currentReturnUrl);
            if (!signInAttempt) return;
            setSigningProvider("google");
            void signInAttempt.catch(() => setSigningProvider(null));
          }}
          type="button"
        >
          <SiGoogle aria-hidden="true" className="size-4.5 shrink-0" />
          <span>
            {signingProvider === "google"
              ? t("sign_modal.signing_in")
              : t("sign_modal.google_sign_in", {
                  defaultMessage: "Continue with Google",
                })}
          </span>
        </Button>
      )}

      {availableProviders.github && (
        <Button
          className="flex min-h-[48px] w-full items-center justify-center gap-3 rounded-xl border border-white/15 bg-white/[0.06] px-5 py-3 font-bold text-[#f5f2eb] transition hover:bg-white/[0.12]"
          disabled={Boolean(signingProvider)}
          onClick={() => {
            if (signingProvider) return;
            setSigningProvider("github");
            rememberAuthSource("sign_modal");
            trackAnalyticsEvent("AuthProviderClicked", {
              source: "sign_modal",
              provider: "github",
            });
            void signIn("github").finally(() => setSigningProvider(null));
          }}
          type="button"
          variant="outline"
        >
          <SiGithub aria-hidden="true" className="size-4.5 shrink-0" />
          <span>
            {signingProvider === "github"
              ? t("sign_modal.signing_in")
              : t("sign_modal.github_sign_in", {
                  defaultMessage: "Sign in with GitHub",
                })}
          </span>
        </Button>
      )}
    </div>
  );
}
