import { Newspaper } from "lucide-react";
import type { HomepageLocale } from "@/lib/homepage-layout";
import { getPublicSiteCopy } from "@/lib/public-site-copy";

export function EditorialImagePlaceholder({
  brandName,
  kicker,
  locale,
  className = "",
}: {
  brandName: string;
  kicker: string;
  locale: HomepageLocale;
  className?: string;
}) {
  const copy = getPublicSiteCopy(locale);

  return (
    <div
      role="img"
      aria-label={copy.imageDescription(kicker, brandName)}
      className={`portal-feature-art relative flex min-h-64 items-center overflow-hidden text-white ${className}`}
    >
      <div
        aria-hidden="true"
        className="absolute inset-5 border border-white/15 sm:inset-8"
      />
      <div
        aria-hidden="true"
        className="portal-accent-bg absolute -right-20 top-1/4 size-64 rounded-full opacity-20 blur-3xl sm:size-80"
      />
      <div className="relative z-10 flex w-full flex-col justify-between gap-10 px-8 py-8 sm:px-12 sm:py-10">
        <div className="flex items-center gap-3 text-white/80">
          <Newspaper className="size-5" aria-hidden="true" />
          <span className="text-xs font-bold uppercase tracking-[0.2em]">
            {copy.localEdition}
          </span>
        </div>
        <div>
          <p className="portal-accent-light text-xs font-bold uppercase tracking-[0.18em]">
            {kicker}
          </p>
          <p
            aria-hidden="true"
            className="mt-1 text-5xl font-black uppercase leading-none tracking-[-0.06em] text-white/10 sm:text-7xl"
          >
            {locale === "te-IN" ? "వార్తలు" : "News"}
          </p>
          <p className="mt-2 max-w-md text-lg font-bold leading-tight sm:text-2xl">
            {brandName}
          </p>
        </div>
      </div>
    </div>
  );
}
