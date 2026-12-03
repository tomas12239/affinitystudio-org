import { Button } from "@/components/ui/button";
import { Button as ButtonType } from "@/types/blocks/base";
import Icon from "@/components/icon";
import { Link } from "@/i18n/routing";

export default function Toolbar({ items }: { items?: ButtonType[] }) {
  return (
    <div className="flex space-x-4 mb-8">
      {items?.map((item, idx) => (
        <Button
          key={idx}
          variant={item.variant}
          size="sm"
          className={item.className}
        >
          {item.url?.startsWith('#') || item.url?.startsWith('http') ? (
            <a
              href={item.url || ""}
              target={item.target}
              className="flex items-center gap-1"
            >
              <span>{item.title}</span>
              {item.icon && <Icon name={item.icon} />}
            </a>
          ) : (
            <Link
              href={(item.url || "") as any}
              className="flex items-center gap-1"
            >
              <span>{item.title}</span>
              {item.icon && <Icon name={item.icon} />}
            </Link>
          )}
        </Button>
      ))}
    </div>
  );
}
