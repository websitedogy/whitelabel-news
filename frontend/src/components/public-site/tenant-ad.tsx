"use client";

import { useEffect, useRef } from "react";

export interface PublicAdSlot {
  id: string;
  name: string;
  placement:
    | "header"
    | "below-navigation"
    | "homepage-banner"
    | "sidebar"
    | "in-article"
    | "between-articles"
    | "footer"
    | "mobile";
  imageUrl: string;
  linkUrl: string;
  altText: string;
  enabled: boolean;
  deviceTarget: "all" | "desktop" | "mobile";
}

function trackAdEvent(adId: string, eventType: "IMPRESSION" | "CLICK") {
  const body = JSON.stringify({ adId, eventType });
  const endpoint = "/api/v1/public/site/ads/events";
  if (
    typeof navigator.sendBeacon === "function" &&
    navigator.sendBeacon(
      endpoint,
      new Blob([body], { type: "application/json" }),
    )
  ) {
    return;
  }
  void fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
    keepalive: true,
  }).catch((error: unknown) => {
    console.error("Ad event tracking failed.", error);
  });
}

function TenantAd({ slot }: { slot: PublicAdSlot }) {
  const elementRef = useRef<HTMLDivElement>(null);
  const impressionSent = useRef(false);

  useEffect(() => {
    const element = elementRef.current;
    if (!element) return;
    const recordImpression = () => {
      if (impressionSent.current) return;
      impressionSent.current = true;
      trackAdEvent(slot.id, "IMPRESSION");
    };
    if (!("IntersectionObserver" in window)) {
      recordImpression();
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting && entry.intersectionRatio >= 0.5)) {
          recordImpression();
          observer.disconnect();
        }
      },
      { threshold: 0.5 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [slot.id]);

  const className = [
    "tenant-ad",
    `tenant-ad-placement--${slot.placement}`,
    slot.deviceTarget === "all" ? "" : `tenant-ad-device--${slot.deviceTarget}`,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div ref={elementRef} className={className} aria-label="Advertisement">
      {slot.linkUrl ? (
        <a
          href={slot.linkUrl}
          target="_blank"
          rel="noopener noreferrer sponsored"
          onClick={() => trackAdEvent(slot.id, "CLICK")}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={slot.imageUrl}
            alt={slot.altText || slot.name}
            loading="lazy"
            decoding="async"
          />
        </a>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={slot.imageUrl}
          alt={slot.altText || slot.name}
          loading="lazy"
          decoding="async"
        />
      )}
    </div>
  );
}

export function TenantAdPlacements({
  ads,
  placement,
}: {
  ads?: PublicAdSlot[];
  placement: PublicAdSlot["placement"];
}) {
  const slots = (ads ?? []).filter(
    (slot) => slot.enabled && slot.placement === placement && slot.imageUrl,
  );
  if (!slots.length) return null;
  return (
    <div className={`tenant-ad-group tenant-ad-group--${placement}`}>
      {slots.map((slot) => (
        <TenantAd key={slot.id} slot={slot} />
      ))}
    </div>
  );
}
