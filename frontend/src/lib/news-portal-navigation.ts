import type { PublicNavigationItem } from "@/components/public-site/public-site-header";

const DEFAULT_SECTIONS = [
  "జాతీయం",
  "జిల్లాలు",
  "క్రైమ్",
  "వ్యాపారం/ఆరోగ్యం",
  "క్రీడలు/విద్య",
  "మహిళలు",
  "సినిమా",
  "ఇతరాలు",
];

export function buildNewsPortalNavigation(
  sections: PublicNavigationItem[] = [],
): PublicNavigationItem[] {
  const fallbackSections = DEFAULT_SECTIONS.filter(
    (label) => !sections.some((section) => section.label === label),
  ).map((label) => ({ label, href: "/#latest" }));

  return [
    { label: "హోమ్", href: "/" },
    { label: "తాజా వార్తలు", href: "/#latest" },
    ...sections,
    ...fallbackSections,
  ].slice(0, 10);
}
