import Link from "next/link";
import { ArrowUp, Globe, Newspaper } from "lucide-react";
import type { PublicTenantInfo } from "@/lib/public-site";
import type { PublicNavigationItem } from "./public-site-header";
import {
  TenantAdPlacements,
  type PublicAdSlot,
} from "./tenant-ad";

const ENGLISH_SECTION_LABELS: Record<string, string> = {
  "జాతీయం": "National",
  "జిల్లాలు": "Districts",
  "క్రైమ్": "Crime",
  "వ్యాపారం/ఆరోగ్యం": "Business & Health",
  "క్రీడలు/విద్య": "Sports & Education",
  "మహిళలు": "Women",
  "సినిమా": "Entertainment",
  "ఇతరాలు": "Other",
  "వార్తలు": "News",
  "వ్యాసం": "Article",
  "అభిప్రాయం": "Opinion",
  "ప్రత్యేక కథనం": "Feature",
  "తెలంగాణ": "Telangana",
  "రాజకీయం": "Politics",
  "హైదరాబాద్": "Hyderabad",
  "విద్య": "Education",
  "వ్యవసాయం": "Agriculture",
};

function getEnglishSectionLabel(label: string) {
  return ENGLISH_SECTION_LABELS[label] ?? label;
}

export interface NewsPortalFooterStory {
  title: string;
  href: string;
  category: string;
  date: string;
}

export function NewsPortalFooter({
  tenant,
  domain,
  sections,
  stories,
  adSlots = [],
}: {
  tenant: PublicTenantInfo;
  domain: string;
  sections: PublicNavigationItem[];
  stories: NewsPortalFooterStory[];
  adSlots?: PublicAdSlot[];
}) {
  const year = new Date().getFullYear();

  return (
    <>
    <TenantAdPlacements ads={adSlots} placement="footer" />
    <footer className="news-footer" id="about">
      <div className="news-footer-accent" />
      <div className="news-shell news-footer-grid">
        <section className="news-footer-brand" aria-label="News organization">
          <Link className="news-brand" href="/" aria-label={`${tenant.name} home`}>
            {tenant.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="news-brand-logo" src={tenant.logoUrl} alt="" />
            ) : null}
            <span className="news-brand-name">{tenant.name}</span>
            <span className="news-brand-tagline">
              {tenant.organizationName || "తెలంగాణ వార్తలు"}
            </span>
          </Link>
          <p>
            Independent journalism. Closer to home.
          </p>
          <span className="news-footer-edition">
            <Newspaper aria-hidden="true" />
            News · Analysis · Local Stories
          </span>
        </section>

        <nav className="news-footer-column" aria-label="Quick links">
          <h2>Quick Links</h2>
          <ul>
            <li><Link href="/">Home</Link></li>
            <li><Link href="/#latest">Latest News</Link></li>
            <li><Link href="/#about">About the Portal</Link></li>
            <li><Link href="/#contact">Contact the Publisher</Link></li>
          </ul>
        </nav>

        <nav className="news-footer-column" aria-label="News sections">
          <h2>Sections</h2>
          <ul>
            {sections.slice(0, 5).map((section) => (
              <li key={`${section.label}-${section.href}`}>
                <Link href={section.href}>
                  {getEnglishSectionLabel(section.label)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <section className="news-footer-column" id="contact">
          <h2>Publisher Details</h2>
          <p className="news-footer-organization">
            {tenant.organizationName || tenant.name}
          </p>
          <p className="news-footer-domain">
            <Globe aria-hidden="true" />
            <span>{domain}</span>
          </p>
          <p className="news-footer-column-note">
            Publisher of this news portal
          </p>
        </section>

        <section className="news-footer-column news-footer-latest">
          <h2>Latest Stories</h2>
          {stories.length ? (
            <ul>
              {stories.slice(0, 3).map((story) => (
                <li key={`${story.title}-${story.href}`}>
                  <Link href={story.href}>{story.title}</Link>
                  <span>{story.category} · {story.date}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p>Check back soon for the latest stories.</p>
          )}
        </section>
      </div>

      <div className="news-footer-bottom">
        <div className="news-shell">
          <span>
            © {year} {tenant.name}. All rights reserved.
          </span>
          <Link href="#top">
            Back to top <ArrowUp aria-hidden="true" />
          </Link>
        </div>
      </div>
    </footer>
    </>
  );
}
