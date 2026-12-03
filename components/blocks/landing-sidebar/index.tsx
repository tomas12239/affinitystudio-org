"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type MouseEvent,
} from "react";
import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Crown,
  Menu,
  X,
} from "lucide-react";

import { Link, usePathname } from "@/i18n/routing";
import { useAppContext } from "@/contexts/app";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarSeparator,
  useSidebar,
} from "@/components/ui/sidebar";
import { getCreateCopy } from "@/components/create/create-copy";
import { trackAnalyticsEvent } from "@/lib/analytics";
import type { Header as HeaderType } from "@/types/blocks/header";
import {
  getEnabledSidebarSections,
  getSidebarSubmenus,
  type LandingSidebarItem,
  type LandingSidebarLinkItem,
  type LandingSidebarSection,
  type LandingSidebarSubmenuItem,
} from "./navigation";

type TranslatedTitles = Partial<
  Record<NonNullable<LandingSidebarLinkItem["translationKey"]>, string>
>;

type SearchParamsLike = Pick<URLSearchParams, "get" | "has">;

function trackSidebarClick(
  action: string,
  source: string,
  isMobile: boolean,
) {
  trackAnalyticsEvent("sidebar_item_clicked", {
    action,
    source,
    deviceType: isMobile ? "mobile" : "desktop",
  });
}

function getInterfaceCopy(isZh: boolean) {
  return isZh
    ? {
        collapse: "收起侧边栏",
        expand: "展开侧边栏",
        back: "返回工具菜单",
        close: "关闭二级菜单",
        options: "可用工具",
        upgrade: "解锁更多创作",
        createWithoutLimits: "无限创作",
      }
    : {
        collapse: "Collapse sidebar",
        expand: "Expand sidebar",
        back: "Back to tools",
        close: "Close secondary menu",
        options: "Available tools",
        upgrade: "Unlock more creations",
        createWithoutLimits: "Create without limits",
      };
}

function getLocalizedTitle(
  item: LandingSidebarItem,
  isZh: boolean,
  translatedTitles: TranslatedTitles,
  titleByUrl: Map<string, string>,
) {
  if (item.type === "link" && item.translationKey) {
    const translated = translatedTitles[item.translationKey];
    if (translated) return translated;
  }
  if (isZh && item.titleZh) return item.titleZh;
  if (item.type === "link" && item.localizeFromHeader) {
    return titleByUrl.get(item.href.split("?")[0]) || item.title;
  }
  return item.title;
}

function linkIsActive(
  item: LandingSidebarLinkItem,
  pathname: string,
  searchParams: SearchParamsLike,
) {
  const itemPath = item.href.split("?")[0] || "/";
  const pathMatches =
    itemPath === "/"
      ? pathname === "/"
      : pathname === itemPath || pathname.startsWith(`${itemPath}/`);
  const queryMatches = item.matchQuery
    ? Object.entries(item.matchQuery).every(
        ([key, value]) => searchParams.get(key) === value,
      )
    : true;
  const hasExcludedQuery = item.inactiveWhenQueryPresent?.some((key) =>
    searchParams.has(key),
  );
  return pathMatches && queryMatches && !hasExcludedQuery;
}

function submenuIsActive(
  submenu: LandingSidebarSubmenuItem,
  pathname: string,
  searchParams: SearchParamsLike,
) {
  return submenu.items.some((item) =>
    linkIsActive(item, pathname, searchParams),
  );
}

function Brand({
  header,
  isZh,
}: {
  header: HeaderType;
  isZh: boolean;
}) {
  const { state, toggleSidebar, isMobile } = useSidebar();
  const collapsed = state === "collapsed";
  const copy = getInterfaceCopy(isZh);

  return (
    <div className="flex h-14 items-center gap-2 px-1">
      <button
        type="button"
        onClick={() => {
          trackSidebarClick(
            collapsed ? "expand" : "collapse",
            "sidebar_toggle",
            isMobile,
          );
          toggleSidebar();
        }}
        className="grid size-9 shrink-0 place-items-center rounded-xl text-emerald-100/70 transition hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
        aria-label={collapsed ? copy.expand : copy.collapse}
      >
        {collapsed ? (
          <Menu className="size-4.5" aria-hidden="true" />
        ) : (
          <ChevronLeft className="size-4.5" aria-hidden="true" />
        )}
      </button>

      <Link
        href={(header.brand?.url || "/") as any}
        onClick={() =>
          trackSidebarClick("home_brand", "sidebar_brand", isMobile)
        }
        className="flex min-w-0 flex-1 items-center gap-2.5 group-data-[collapsible=icon]:hidden"
      >
        {header.brand?.logo?.src && (
          <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-white/10 bg-white/[0.07] shadow-[0_8px_24px_rgba(0,0,0,0.2)]">
            <img
              src={header.brand.logo.src}
              alt={header.brand.logo.alt || header.brand.title || "AI studio"}
              className="size-6 object-contain"
            />
          </span>
        )}
        <span className="min-w-0">
          <span className="block truncate text-base font-extrabold tracking-[-0.02em] text-white">
            <span>{header.brand?.title || "AffinityStudio"}</span>
          </span>
          <span className="block truncate text-[11px] font-bold uppercase tracking-[0.16em] text-emerald-300/65">
            <span>{isZh ? "创意工作室" : "Creative studio"}</span>
          </span>
        </span>
      </Link>
    </div>
  );
}

function RootLink({
  item,
  title,
}: {
  item: LandingSidebarLinkItem;
  title: string;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { user, setShowSignModal } = useAppContext();
  const { setOpenMobile, isMobile } = useSidebar();
  const isActive = linkIsActive(item, pathname, searchParams);
  const Icon = item.icon;
  const ItemLink = item.id === "blog" ? "a" : Link;

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    trackSidebarClick(item.id, "sidebar_root", isMobile);
    if (item.authRequired && !user) {
      event.preventDefault();
      setOpenMobile(false);
      setShowSignModal(true);
      return;
    }
    setOpenMobile(false);
  };

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        asChild
        isActive={isActive}
        tooltip={title}
        className="h-11 rounded-xl px-3 text-base font-bold text-emerald-50/65 hover:bg-white/[0.07] hover:text-white data-[active=true]:bg-emerald-400/15 data-[active=true]:text-emerald-200 data-[active=true]:shadow-[inset_0_0_0_1px_rgba(52,211,153,0.12)] group-data-[collapsible=icon]:!size-10 group-data-[collapsible=icon]:!p-0"
      >
        <ItemLink
          href={item.href as any}
          onClick={handleClick}
          className="flex w-full items-center group-data-[collapsible=icon]:justify-center"
        >
          <Icon className="size-[17px]" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate group-data-[collapsible=icon]:hidden">
            <span>{title}</span>
          </span>
        </ItemLink>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

function SubmenuTrigger({
  item,
  title,
  open,
  active,
  onOpen,
}: {
  item: LandingSidebarSubmenuItem;
  title: string;
  open: boolean;
  active: boolean;
  onOpen: (trigger: HTMLButtonElement) => void;
}) {
  const Icon = item.icon;

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        type="button"
        isActive={active || open}
        tooltip={title}
        onClick={(event) => onOpen(event.currentTarget)}
        aria-expanded={open}
        aria-controls={`desktop-submenu-${item.id}`}
        data-submenu-trigger={item.id}
        className="h-11 rounded-xl px-3 text-base font-bold text-emerald-50/65 hover:bg-white/[0.07] hover:text-white data-[active=true]:bg-emerald-400/15 data-[active=true]:text-emerald-200 data-[active=true]:shadow-[inset_0_0_0_1px_rgba(52,211,153,0.12)] group-data-[collapsible=icon]:!size-10 group-data-[collapsible=icon]:!p-0"
      >
        <Icon className="size-[17px]" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate group-data-[collapsible=icon]:hidden">
          <span>{title}</span>
        </span>
        <ChevronRight
          className={`size-4 shrink-0 text-emerald-100/35 transition-transform group-data-[collapsible=icon]:hidden ${
            open ? "translate-x-0.5 text-emerald-300" : ""
          }`}
          aria-hidden="true"
        />
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

function RootSection({
  section,
  activeSubmenuId,
  onOpenSubmenu,
  isZh,
  translatedTitles,
  titleByUrl,
}: {
  section: LandingSidebarSection;
  activeSubmenuId: string | null;
  onOpenSubmenu: (id: string, trigger: HTMLButtonElement) => void;
  isZh: boolean;
  translatedTitles: TranslatedTitles;
  titleByUrl: Map<string, string>;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const sectionLabel = (isZh && section.labelZh) || section.label;
  const SectionIcon = section.icon;

  return (
    <SidebarGroup className="px-2 py-2">
      {sectionLabel && (
        <SidebarGroupLabel className="gap-2 px-2 text-[11px] font-black uppercase tracking-[0.14em] text-emerald-100/45">
          {SectionIcon && (
            <SectionIcon className="size-3.5" aria-hidden="true" />
          )}
          <span>{sectionLabel}</span>
        </SidebarGroupLabel>
      )}

      <SidebarGroupContent>
        <SidebarMenu className="gap-1">
          {section.items.map((item) => {
            const title = getLocalizedTitle(
              item,
              isZh,
              translatedTitles,
              titleByUrl,
            );

            return item.type === "link" ? (
              <RootLink key={item.id} item={item} title={title} />
            ) : (
              <SubmenuTrigger
                key={item.id}
                item={item}
                title={title}
                open={activeSubmenuId === item.id}
                active={submenuIsActive(item, pathname, searchParams)}
                onOpen={(trigger) => onOpenSubmenu(item.id, trigger)}
              />
            );
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

function SecondaryLink({
  item,
  isZh,
  onNavigate,
}: {
  item: LandingSidebarLinkItem;
  isZh: boolean;
  onNavigate: () => void;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { user, setShowSignModal } = useAppContext();
  const { setOpenMobile, isMobile } = useSidebar();
  const isActive = linkIsActive(item, pathname, searchParams);
  const Icon = item.icon;
  const title = (isZh && item.titleZh) || item.title;

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    trackSidebarClick(item.id, "sidebar_submenu", isMobile);
    if (item.authRequired && !user) {
      event.preventDefault();
      setOpenMobile(false);
      setShowSignModal(true);
      return;
    }
    onNavigate();
    setOpenMobile(false);
  };

  return (
    <Link
      href={item.href as any}
      onClick={handleClick}
      aria-current={isActive ? "page" : undefined}
      className={`group flex min-h-14 items-center gap-3 rounded-xl border px-3.5 py-3 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 ${
        isActive
          ? "border-emerald-300/25 bg-emerald-300/15 text-emerald-100"
          : "border-white/[0.07] bg-white/[0.025] text-emerald-50/65 hover:border-emerald-300/25 hover:bg-emerald-300/[0.07] hover:text-white"
      }`}
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-white/[0.07] bg-black/20 text-emerald-300">
        <Icon className="size-4.5" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1 text-base font-bold leading-5">
        <span>{title}</span>
      </span>
      <ChevronRight
        className="size-4 shrink-0 text-emerald-100/25 transition group-hover:translate-x-0.5 group-hover:text-emerald-300"
        aria-hidden="true"
      />
    </Link>
  );
}

function DesktopSecondaryPanels({
  submenus,
  activeSubmenuId,
  anchorTop,
  isZh,
  onClose,
}: {
  submenus: LandingSidebarSubmenuItem[];
  activeSubmenuId: string | null;
  anchorTop: number | null;
  isZh: boolean;
  onClose: () => void;
}) {
  const copy = getInterfaceCopy(isZh);
  const [panelTop, setPanelTop] = useState(0);

  const alignActivePanel = useCallback(() => {
    if (!activeSubmenuId || anchorTop === null) return;

    const panel = document.getElementById(
      `desktop-submenu-${activeSubmenuId}`,
    );
    if (!panel) return;

    const viewportPadding = 12;
    const panelHeight = panel.getBoundingClientRect().height;
    const maximumTop = Math.max(
      viewportPadding,
      window.innerHeight - panelHeight - viewportPadding,
    );

    setPanelTop(
      Math.min(Math.max(anchorTop, viewportPadding), maximumTop),
    );
  }, [activeSubmenuId, anchorTop]);

  useLayoutEffect(() => {
    alignActivePanel();
    window.addEventListener("resize", alignActivePanel);
    return () => window.removeEventListener("resize", alignActivePanel);
  }, [alignActivePanel]);

  return (
    <div
      data-secondary-nav="desktop"
      className="pointer-events-none fixed left-[calc(var(--sidebar-width)+0.75rem)] top-0 z-[1010] hidden h-screen w-[min(32rem,calc(100vw-var(--sidebar-width)-1.5rem))] md:block group-data-[collapsible=icon]:hidden"
    >
      {submenus.map((submenu) => {
        const active = submenu.id === activeSubmenuId;
        const title =
          (isZh && submenu.panelTitleZh) || submenu.panelTitle;
        const description =
          (isZh && submenu.panelDescriptionZh) || submenu.panelDescription;

        return (
          <section
            key={submenu.id}
            id={`desktop-submenu-${submenu.id}`}
            aria-label={title}
            aria-hidden={!active}
            style={{ top: panelTop }}
            className={`absolute left-0 max-h-[calc(100svh-var(--brand-upgrade-notice-height)-1.5rem)] w-full overflow-y-auto rounded-[1.35rem] border border-white/10 bg-[#07100d]/[0.98] p-4 text-white shadow-[0_30px_100px_rgba(0,0,0,0.58)] backdrop-blur-xl transition-[opacity,transform] duration-200 ${
              active
                ? "pointer-events-auto visible translate-x-0 opacity-100"
                : "pointer-events-none invisible -translate-x-2 opacity-0"
            }`}
          >
            <header className="flex items-start justify-between gap-5 border-b border-white/10 pb-4">
              <div>
                <p className="text-[0.65rem] font-black uppercase tracking-[0.18em] text-emerald-300/65">
                  <span>{copy.options}</span>
                </p>
                <p className="mt-1.5 text-xl font-black tracking-[-0.025em]">
                  <span>{title}</span>
                </p>
                <p className="mt-2 max-w-md text-sm leading-6 text-slate-400">
                  <span>{description}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={copy.close}
                className="grid size-9 shrink-0 place-items-center rounded-xl border border-white/10 text-slate-400 transition hover:border-emerald-300/30 hover:bg-emerald-300/10 hover:text-emerald-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </header>

            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {submenu.items.map((item) => (
                <SecondaryLink
                  key={item.id}
                  item={item}
                  isZh={isZh}
                  onNavigate={onClose}
                />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function MobileSecondaryPanels({
  submenus,
  activeSubmenuId,
  isZh,
  onBack,
}: {
  submenus: LandingSidebarSubmenuItem[];
  activeSubmenuId: string | null;
  isZh: boolean;
  onBack: () => void;
}) {
  const copy = getInterfaceCopy(isZh);

  return (
    <div
      data-secondary-nav="mobile"
      className={`min-h-full px-3 pb-4 md:hidden ${
        activeSubmenuId ? "block" : "hidden"
      }`}
    >
      {submenus.map((submenu) => {
        const active = submenu.id === activeSubmenuId;
        const title =
          (isZh && submenu.panelTitleZh) || submenu.panelTitle;
        const description =
          (isZh && submenu.panelDescriptionZh) || submenu.panelDescription;

        return (
          <section
            key={submenu.id}
            aria-label={title}
            aria-hidden={!active}
            className={active ? "block" : "hidden"}
          >
            <button
              type="button"
              onClick={onBack}
              data-mobile-submenu-back
              className="flex min-h-11 w-full items-center gap-2 rounded-xl px-2 text-left text-sm font-bold text-emerald-200/80 transition hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              <span>{copy.back}</span>
            </button>

            <header className="mt-3 rounded-[1.2rem] border border-white/[0.07] bg-white/[0.025] p-4">
              <p className="text-[0.65rem] font-black uppercase tracking-[0.18em] text-emerald-300/65">
                <span>{copy.options}</span>
              </p>
              <p className="mt-1.5 text-xl font-black tracking-[-0.025em] text-white">
                <span>{title}</span>
              </p>
              <p className="mt-2 text-sm leading-6 text-slate-400">
                <span>{description}</span>
              </p>
            </header>

            <div className="mt-3 grid gap-2">
              {submenu.items.map((item) => (
                <SecondaryLink
                  key={item.id}
                  item={item}
                  isZh={isZh}
                  onNavigate={onBack}
                />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function UpgradeCard({ isZh }: { isZh: boolean }) {
  const t = useTranslations("pricing");
  const { setShowPricingModal } = useAppContext();
  const { isMobile } = useSidebar();
  const copy = getInterfaceCopy(isZh);

  return (
    <div className="px-2 pb-2 group-data-[collapsible=icon]:px-1.5">
      <button
        type="button"
        onClick={() => {
          trackSidebarClick("open_pricing", "sidebar_footer", isMobile);
          setShowPricingModal(true);
        }}
        className="group relative w-full overflow-hidden rounded-2xl border border-emerald-300/15 bg-[radial-gradient(circle_at_top_right,rgba(52,211,153,0.2),transparent_48%),linear-gradient(145deg,rgba(255,255,255,0.08),rgba(255,255,255,0.025))] p-3.5 text-left shadow-[0_18px_50px_rgba(0,0,0,0.2)] transition hover:-translate-y-0.5 hover:border-emerald-300/30 group-data-[collapsible=icon]:grid group-data-[collapsible=icon]:size-10 group-data-[collapsible=icon]:place-items-center group-data-[collapsible=icon]:rounded-xl group-data-[collapsible=icon]:p-0"
      >
        <span className="absolute -right-7 -top-7 size-20 rounded-full bg-emerald-400/10 blur-xl" />
        <span className="relative flex items-center gap-2 group-data-[collapsible=icon]:justify-center">
          <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-emerald-300 text-emerald-950 shadow-[0_8px_24px_rgba(52,211,153,0.25)]">
            <Crown className="size-4" aria-hidden="true" />
          </span>
          <span className="min-w-0 group-data-[collapsible=icon]:hidden">
            <span className="block text-[13px] font-black text-white">
              <span>{copy.upgrade}</span>
            </span>
            <span className="mt-0.5 block text-[11px] font-semibold text-emerald-100/55">
              <span>
                {t("save_50", { default: "Save on annual plans" })}
              </span>
            </span>
          </span>
        </span>
      </button>
    </div>
  );
}

export default function LandingSidebar({ header }: { header: HeaderType }) {
  const locale = useLocale();
  const isZh = locale.toLowerCase().startsWith("zh");
  const tHeader = useTranslations("header");
  const pathname = usePathname();
  const {
    state,
    setOpen,
    isMobile,
    openMobile,
  } = useSidebar();
  const sections = getEnabledSidebarSections();
  const submenus = getSidebarSubmenus();
  const [activeSubmenuId, setActiveSubmenuId] = useState<string | null>(null);
  const [submenuAnchorTop, setSubmenuAnchorTop] = useState<number | null>(null);
  const copy = getInterfaceCopy(isZh);
  const translatedTitles: TranslatedTitles = {
    home: tHeader("home"),
    create: getCreateCopy(locale).title,
    my_creations: tHeader("my_creations"),
  };
  const titleByUrl = useMemo(
    () =>
      new Map(
        (header.nav?.items || [])
          .filter((item) => item.url && item.title)
          .map((item) => [item.url as string, item.title as string]),
      ),
    [header.nav?.items],
  );

  const openSubmenu = (id: string, trigger: HTMLButtonElement) => {
    trackSidebarClick(id, "sidebar_submenu_trigger", isMobile);
    if (!isMobile && state === "collapsed") setOpen(true);
    if (!isMobile) setSubmenuAnchorTop(trigger.getBoundingClientRect().top);
    setActiveSubmenuId((current) => (current === id ? null : id));
  };

  useEffect(() => {
    setActiveSubmenuId(null);
  }, [pathname]);

  useEffect(() => {
    if (!openMobile) setActiveSubmenuId(null);
  }, [openMobile]);

  useEffect(() => {
    if (state === "collapsed") setActiveSubmenuId(null);
  }, [state]);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (
        target.closest("[data-secondary-nav]") ||
        target.closest("[data-submenu-trigger]")
      ) {
        return;
      }
      setActiveSubmenuId(null);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setActiveSubmenuId(null);
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  return (
    <Sidebar
      collapsible="icon"
      className="top-[var(--brand-upgrade-notice-height)] z-[1000] h-[calc(100svh-var(--brand-upgrade-notice-height))] border-r border-white/[0.06] shadow-[18px_0_60px_rgba(5,24,17,0.09)]"
    >
      <SidebarHeader className="border-b border-white/[0.06] px-2 py-1">
        <Brand header={header} isZh={isZh} />
      </SidebarHeader>

      <SidebarContent className="scrollbar-thin scrollbar-thumb-white/10">
        <div
          data-sidebar-root-nav
          className={activeSubmenuId ? "hidden md:block" : "block"}
          aria-hidden={Boolean(activeSubmenuId && isMobile)}
        >
          {sections.map((section, index) => (
            <div key={section.id}>
              {index > 0 && (
                <SidebarSeparator className="mx-4 w-auto bg-white/[0.06]" />
              )}
              <RootSection
                section={section}
                activeSubmenuId={activeSubmenuId}
                onOpenSubmenu={openSubmenu}
                isZh={isZh}
                translatedTitles={translatedTitles}
                titleByUrl={titleByUrl}
              />
            </div>
          ))}
        </div>

        <MobileSecondaryPanels
          submenus={submenus}
          activeSubmenuId={activeSubmenuId}
          isZh={isZh}
          onBack={() => {
            trackSidebarClick("back", "sidebar_submenu", true);
            setActiveSubmenuId(null);
          }}
        />
      </SidebarContent>

      <DesktopSecondaryPanels
        submenus={submenus}
        activeSubmenuId={activeSubmenuId}
        anchorTop={submenuAnchorTop}
        isZh={isZh}
        onClose={() => {
          trackSidebarClick("close", "sidebar_submenu", false);
          setActiveSubmenuId(null);
        }}
      />

      <SidebarFooter
        className={`border-t border-white/[0.06] p-2 ${
          activeSubmenuId ? "hidden md:flex" : "flex"
        }`}
      >
        <UpgradeCard isZh={isZh} />
        <p className="px-3 pb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-emerald-100/25 group-data-[collapsible=icon]:hidden">
          <span>{copy.createWithoutLimits}</span>
        </p>
      </SidebarFooter>
      <SidebarRail className="hover:bg-emerald-300/5" />
    </Sidebar>
  );
}
