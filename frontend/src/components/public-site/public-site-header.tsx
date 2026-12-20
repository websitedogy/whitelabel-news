import Link from "next/link";
import { Newspaper } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import type { PublicTenantInfo } from "@/lib/public-site";
import { getPublicSiteCopy } from "@/lib/public-site-copy";

export interface PublicNavigationItem {
  label: string;
  href: string;
  active?: boolean;
}

export function PublicSiteHeader({
  tenant,
  navigationItems = [],
}: {
  tenant: PublicTenantInfo;
  navigationItems?: PublicNavigationItem[];
}) {
  const copy = getPublicSiteCopy(tenant.locale);
  const today = new Intl.DateTimeFormat(tenant.locale, {
    dateStyle: "full",
    timeZone: "Asia/Kolkata",
  }).format(new Date());

  return (
    <>
      <div className="bg-slate-950 text-slate-200">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-2 text-xs sm:px-8">
          <span className="font-medium tracking-wide">{copy.tagline}</span>
          <time className="hidden sm:block">{today}</time>
        </div>
      </div>
      <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-4 sm:gap-4 sm:px-8 sm:py-5">
          <Link
            href="/"
            className="flex min-w-0 items-center gap-3"
            aria-label={`${tenant.name} home`}
          >
            {tenant.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={tenant.logoUrl}
                alt=""
                className="size-10 shrink-0 rounded-lg object-contain sm:size-12 sm:rounded-xl"
              />
            ) : (
              <span className="portal-accent-bg flex size-10 shrink-0 items-center justify-center rounded-lg text-white sm:size-12 sm:rounded-xl">
                <Newspaper className="size-5 sm:size-6" aria-hidden="true" />
              </span>
            )}
            <span className="min-w-0">
              <span className="block truncate text-lg font-extrabold leading-tight tracking-tight text-slate-950 dark:text-white sm:text-2xl">
                {tenant.name}
              </span>
              <span className="mt-1 block truncate text-[10px] font-medium uppercase tracking-[0.12em] text-slate-500 sm:text-xs sm:tracking-[0.18em]">
                {tenant.organizationName || copy.newsAndStories}
              </span>
            </span>
          </Link>
          <div className="flex shrink-0 items-center gap-2">
            <ThemeToggle locale={tenant.locale} />
            <Link href="/login">
              <Button
                variant="outline"
                size="sm"
                className="border-slate-300 px-4 font-semibold dark:border-slate-700"
              >
                {copy.signIn}
              </Button>
            </Link>
          </div>
        </div>
        <nav
          aria-label={copy.mainNavigation}
          className="sticky top-0 z-30 border-t border-slate-100 bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-slate-950/95"
        >
          <div className="mx-auto flex max-w-7xl items-center gap-6 overflow-x-auto px-5 py-3 text-sm font-semibold sm:px-8">
            <Link
              href="/"
              className="whitespace-nowrap text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white"
            >
              {copy.home}
            </Link>
            <Link
              href="/#latest"
              className="portal-accent whitespace-nowrap hover:opacity-80"
            >
              {copy.latest}
            </Link>
            {navigationItems.map((item) => (
              <Link
                key={`${item.label}-${item.href}`}
                href={item.href}
                aria-current={item.active ? "page" : undefined}
                className={`whitespace-nowrap border-b-2 py-1 transition-colors ${
                  item.active
                    ? "portal-accent-border portal-accent"
                    : "border-transparent text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white"
                }`}
              >
                {item.label}
              </Link>
            ))}
            <Link
              href="/#about"
              className="whitespace-nowrap text-slate-600 hover:text-slate-950 dark:text-slate-300 dark:hover:text-white"
            >
              {copy.about}
            </Link>
          </div>
        </nav>
      </header>
    </>
  );
}
