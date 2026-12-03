"use client";

import Icon from "@/components/icon";
import { Link } from "@/i18n/routing";
import { NavItem } from "@/types/blocks/base";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { usePathname } from "next/navigation";

export default function ({
  className,
  items,
  ...props
}: {
  className?: string;
  items: NavItem[];
}) {
  const pathname = usePathname();

  return (
    <nav
      aria-label="User center"
      className={cn(
        "-mx-1 flex max-w-full gap-1 overflow-x-auto px-1 pb-2 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0 lg:pb-0",
        className
      )}
      {...props}
    >
      {items.map((item, index) => {
        const href = item.url || "";
        const isExternal = href.startsWith("#") || href.startsWith("http");
        const isActive =
          !isExternal &&
          (pathname === href ||
            pathname.endsWith(href) ||
            (href !== "/" && pathname.startsWith(`${href}/`)));
        const itemClassName = cn(
          buttonVariants({ variant: "ghost" }),
          isActive
            ? "bg-muted/50 text-primary hover:bg-muted hover:text-primary"
            : "hover:bg-transparent hover:underline",
          "min-h-11 shrink-0 justify-start whitespace-nowrap lg:w-full"
        );

        return isExternal ? (
          <a
            key={index}
            href={href}
            className={itemClassName}
          >
            {item.icon && <Icon name={item.icon} className="w-4 h-4" />}
            <span>{item.title}</span>
          </a>
        ) : (
          <Link
            key={index}
            href={href as any}
            className={itemClassName}
            aria-current={isActive ? "page" : undefined}
          >
            {item.icon && <Icon name={item.icon} className="w-4 h-4" />}
            <span>{item.title}</span>
          </Link>
        );
      })}
    </nav>
  );
}
