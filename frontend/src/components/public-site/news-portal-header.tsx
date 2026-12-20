"use client";

import { useState } from "react";
import Link from "next/link";
import { Menu, Search, Smartphone, X } from "lucide-react";
import type { PublicTenantInfo } from "@/lib/public-site";
import type { PublicNavigationItem } from "./public-site-header";
import {
  TenantAdPlacements,
  type PublicAdSlot,
} from "./tenant-ad";

export function NewsPortalHeader({
  tenant,
  navigationItems,
  breakingStories,
  searchQuery = "",
  showBreakingTicker = true,
  adSlots = [],
}: {
  tenant: PublicTenantInfo;
  navigationItems: PublicNavigationItem[];
  breakingStories: string[];
  searchQuery?: string;
  showBreakingTicker?: boolean;
  adSlots?: PublicAdSlot[];
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const date = new Intl.DateTimeFormat(tenant.locale, {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  }).format(new Date());
  const brandTagline = tenant.organizationName ?? "VOICE OF TELANGANA";

  return (
    <>
      <div className="news-topline">
        <div className="news-shell news-topline-inner">
          <span className="news-date">▣ {date} | ఉదయం 9:30</span>
          <div className="news-top-links">
            <a href="#about">మా గురించి</a>
            <a href="#contact">సంప్రదించండి</a>
            <a href="#epaper">▣ E-Paper</a>
            <a href="#social" aria-label="Facebook">f</a>
            <a href="#social" aria-label="YouTube">▶</a>
            <a href="#social" aria-label="Instagram">◎</a>
          </div>
        </div>
      </div>

      <header className="news-header news-shell">
        <Link
          className="news-brand"
          href="/"
          aria-label={`${tenant.name} home`}
        >
          {tenant.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="news-brand-logo" src={tenant.logoUrl} alt="" />
          ) : null}
          <span className="news-brand-name">{tenant.name}</span>
          <span className="news-brand-tagline">{brandTagline}</span>
        </Link>

        <form className="news-search" action="/" method="get" role="search">
          <label className="sr-only" htmlFor="news-search-input">
            వార్తల కోసం వెతకండి
          </label>
          <input
            id="news-search-input"
            name="q"
            defaultValue={searchQuery}
            placeholder="వార్తల కోసం వెతకండి"
          />
          <button type="submit" aria-label="వెతకండి">
            <Search aria-hidden="true" />
          </button>
        </form>

        <div className="news-app-links">
          <a href="#apps" className="news-app-badge">
            <Smartphone aria-hidden="true" />
            <span><small>GET IT ON</small>Google Play</span>
          </a>
          <a href="#apps" className="news-app-badge">
            <Smartphone aria-hidden="true" />
            <span><small>Download on the</small>App Store</span>
          </a>
        </div>

        <button
          className="news-menu-toggle"
          type="button"
          aria-label={menuOpen ? "మెనూ మూసివేయండి" : "మెనూ తెరవండి"}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? <X /> : <Menu />}
        </button>
      </header>
      <TenantAdPlacements ads={adSlots} placement="header" />

      <nav
        className={`news-navigation${menuOpen ? " is-open" : ""}`}
        aria-label="ప్రధాన నావిగేషన్"
      >
        <div className="news-shell news-navigation-inner">
          {navigationItems.map((item, index) => (
            <Link
              key={`${item.label}-${item.href}`}
              className={item.active || index === 0 ? "is-current" : ""}
              href={item.href}
              onClick={() => setMenuOpen(false)}
            >
              {item.label}
            </Link>
          ))}
        </div>
      </nav>
      <TenantAdPlacements ads={adSlots} placement="below-navigation" />
      <TenantAdPlacements ads={adSlots} placement="mobile" />

      {showBreakingTicker ? (
        <div className="news-breaking">
          <div className="news-shell news-breaking-inner">
            <span className="news-breaking-label">బ్రేకింగ్ న్యూస్</span>
            <div className="news-breaking-copy" aria-label="బ్రేకింగ్ వార్తలు">
              <div className="news-breaking-motion">
                {[false, true].map((isDuplicate) => (
                  <div
                    className="news-breaking-track"
                    aria-hidden={isDuplicate || undefined}
                    key={String(isDuplicate)}
                  >
                    {breakingStories.map((story, index) => (
                      <span
                        className="news-breaking-item"
                        key={`${story}-${index}`}
                      >
                        {index > 0 ? <i aria-hidden="true">•</i> : null}
                        {story}
                      </span>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
