"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import type { HomepageLocale } from "@/lib/homepage-layout";
import { getPublicSiteCopy } from "@/lib/public-site-copy";

export function ThemeToggle({ locale }: { locale?: HomepageLocale } = {}) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const copy = locale ? getPublicSiteCopy(locale) : null;

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return (
      <Button
        variant="outline"
        size="icon-sm"
        aria-label={copy?.toggleTheme ?? "Toggle theme"}
        disabled
      >
        <Sun className="size-4" />
      </Button>
    );
  }

  const isDark = resolvedTheme === "dark";

  return (
    <Button
      type="button"
      variant="outline"
      size="icon-sm"
      aria-label={
        isDark
          ? (copy?.switchToLightMode ?? "Switch to light mode")
          : (copy?.switchToDarkMode ?? "Switch to dark mode")
      }
      onClick={() => setTheme(isDark ? "light" : "dark")}
    >
      {isDark ? <Sun className="size-4" /> : <Moon className="size-4" />}
    </Button>
  );
}
