import { MdLanguage } from "react-icons/md";

export default function LocaleToggle({ isIcon = false }: { isIcon?: boolean }) {
  return (
    <div
      className="flex min-h-11 items-center gap-1.5 rounded-lg px-1.5 text-muted-foreground sm:gap-2 sm:px-2"
      aria-label="Language: English"
    >
      <MdLanguage className="shrink-0 text-lg sm:text-xl" aria-hidden="true" />
      <span className="text-xs font-semibold sm:text-sm">
        {isIcon ? "EN" : "English"}
      </span>
    </div>
  );
}
