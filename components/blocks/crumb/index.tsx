import { ChevronRight } from "lucide-react";
import { Link } from "@/i18n/routing";
import { NavItem } from "@/types/blocks/base";

export default function Crumb({ items }: { items: NavItem[] }) {
  return (
    <nav className="flex items-center text-sm text-muted-foreground">
      {items.map((item, index) => {
        const isActive = item.is_active;
        return (
          <div key={index} className="flex items-center">
            {item.url?.startsWith('#') || item.url?.startsWith('http') ? (
              <a
                href={item.url || ""}
                className={`hover:text-foreground transition-colors ${
                  isActive ? "text-primary font-medium hover:text-primary" : ""
                }`}
              >
                <span>{item.title}</span>
              </a>
            ) : (
              <Link
                href={(item.url || "") as any}
                className={`hover:text-foreground transition-colors ${
                  isActive ? "text-primary font-medium hover:text-primary" : ""
                }`}
              >
                <span>{item.title}</span>
              </Link>
            )}

            {!isActive && (
              <ChevronRight className="h-4 w-4 mx-2 text-muted-foreground/40" />
            )}
          </div>
        );
      })}
    </nav>
  );
}
