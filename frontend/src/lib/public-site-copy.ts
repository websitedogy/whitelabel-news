import type { HomepageLocale } from "@/lib/homepage-layout";

export interface PublicSiteCopy {
  tagline: string;
  home: string;
  latest: string;
  about: string;
  signIn: string;
  mainNavigation: string;
  toggleTheme: string;
  switchToLightMode: string;
  switchToDarkMode: string;
  newsAndStories: string;
  localEdition: string;
  topStory: string;
  topNewsToday: string;
  latestStories: string;
  newsroom: string;
  story: string;
  stories: string;
  categoryBrowse: string;
  categoryStories: string;
  categoryEmpty: string;
  aboutNewsroom: string;
  newsroomFallback: string;
  readFullStory: string;
  allStories: string;
  emptyHomepageTitle: string;
  emptyHomepageMessage: string;
  emptyTopicTitle: string;
  emptyTypeTitle: (type: string) => string;
  emptyFilterMessage: string;
  missingBody: string;
  imageDescription: (kicker: string, brandName: string) => string;
}

const TELUGU_COPY: PublicSiteCopy = {
  tagline: "స్వతంత్ర జర్నలిజం • మీకు దగ్గరగా",
  home: "హోమ్",
  latest: "తాజా",
  about: "మా గురించి",
  signIn: "సైన్ ఇన్",
  mainNavigation: "ప్రధాన నావిగేషన్",
  toggleTheme: "థీమ్ మార్చండి",
  switchToLightMode: "లైట్ మోడ్‌కు మార్చండి",
  switchToDarkMode: "డార్క్ మోడ్‌కు మార్చండి",
  newsAndStories: "వార్తలు మరియు కథనాలు",
  localEdition: "స్థానిక వార్తలు",
  topStory: "ప్రధాన వార్త",
  topNewsToday: "ఈరోజు ముఖ్య వార్తలు",
  latestStories: "తాజా కథనాలు",
  newsroom: "వార్తా విభాగం",
  story: "కథనం",
  stories: "కథనాలు",
  categoryBrowse: "విభాగాల వారీగా",
  categoryStories: "విభాగాల వార్తలు",
  categoryEmpty: "ఈ విభాగంలో కథనాలు ఇంకా లేవు. ప్రచురించిన వార్తలకు విభాగాలు జోడించండి.",
  aboutNewsroom: "మా వార్తా విభాగం",
  newsroomFallback: "మీ సమాజానికి సంబంధించిన వార్తలు మరియు కథనాలు.",
  readFullStory: "పూర్తి కథనం చదవండి",
  allStories: "అన్ని వార్తలు",
  emptyHomepageTitle: "మీ స్థానిక వార్తలు ఇక్కడ ప్రారంభమవుతాయి",
  emptyHomepageMessage: "ప్రచురించిన వార్తలు ఇంకా లేవు. త్వరలో మళ్లీ చూడండి.",
  emptyTopicTitle: "ఈ అంశంపై కథనాలు ఇంకా లేవు",
  emptyTypeTitle: (type) => `${type} కథనాలు ఇంకా లేవు`,
  emptyFilterMessage: "మరో విభాగాన్ని ఎంచుకోండి లేదా తాజా వార్తలకు తిరిగి వెళ్లండి.",
  missingBody: "ఈ కథనానికి పూర్తి వివరాలు ఇంకా జోడించలేదు.",
  imageDescription: (kicker, brandName) => `${brandName} కోసం ${kicker} చిత్రరూపం`,
};

const ENGLISH_COPY: PublicSiteCopy = {
  tagline: "Independent journalism. Closer to home.",
  home: "Home",
  latest: "Latest",
  about: "About",
  signIn: "Sign in",
  mainNavigation: "Main navigation",
  toggleTheme: "Toggle theme",
  switchToLightMode: "Switch to light mode",
  switchToDarkMode: "Switch to dark mode",
  newsAndStories: "News and stories",
  localEdition: "Local edition",
  topStory: "Top story",
  topNewsToday: "Top news today",
  latestStories: "Latest stories",
  newsroom: "From the newsroom",
  story: "story",
  stories: "stories",
  categoryBrowse: "Browse by topic",
  categoryStories: "Category stories",
  categoryEmpty:
    "Add categories to published stories to show topic sections here.",
  aboutNewsroom: "About this newsroom",
  newsroomFallback: "Independent journalism and stories from your community.",
  readFullStory: "Read the full story",
  allStories: "All stories",
  emptyHomepageTitle: "Your local news starts here.",
  emptyHomepageMessage:
    "There are no published stories yet. Please check back soon.",
  emptyTopicTitle: "No stories in this topic yet",
  emptyTypeTitle: (type) => `No ${type.toLowerCase()} stories yet`,
  emptyFilterMessage:
    "Try another section or return to all the latest headlines.",
  missingBody: "No article body provided.",
  imageDescription: (kicker, brandName) => `${kicker} artwork for ${brandName}`,
};

export function getPublicSiteCopy(locale: HomepageLocale): PublicSiteCopy {
  return locale === "te-IN" ? TELUGU_COPY : ENGLISH_COPY;
}

export function formatPostType(type: string, locale: HomepageLocale): string {
  const normalized = type.toUpperCase();
  if (locale === "te-IN") {
    const teluguTypes: Record<string, string> = {
      NEWS: "వార్తలు",
      ARTICLE: "వ్యాసం",
      OPINION: "అభిప్రాయం",
      FEATURE: "ప్రత్యేక కథనం",
    };
    return teluguTypes[normalized] ?? type;
  }

  return type
    .split(/[_\s-]+/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
}

export function formatPortalDate(
  value: string,
  locale: HomepageLocale,
  dateStyle: Intl.DateTimeFormatOptions["dateStyle"] = "medium",
) {
  return new Intl.DateTimeFormat(locale, {
    dateStyle,
    timeZone: "Asia/Kolkata",
  }).format(new Date(value));
}
