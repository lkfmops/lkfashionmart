/**
 * Verified public facts for LK Fashion Mart (LKFM), confirmed by the owner.
 * Customer-facing pages and structured data read from here so the public
 * phone, showroom address and opening hours cannot drift between pages.
 * The official accounts number is internal and must never be added here.
 * Delivery charges and timeframes are not confirmed, so they are not
 * stated anywhere in this module.
 */

export const BRAND_NAME = "LK Fashion Mart";
export const BRAND_SHORT_NAME = "LKFM";
export const BRAND_TAGLINE = "Your Style, Our Passion";

/** Public customer number, as shown on the brand profiles. */
export const PUBLIC_PHONE_DISPLAY = "01894948009";
export const PUBLIC_PHONE_E164 = "+8801894948009";
export const PUBLIC_WHATSAPP_URL = "https://wa.me/8801894948009";
export const PUBLIC_EMAIL = "lkfashionmart.official@gmail.com";

export const SHOWROOM_ADDRESS_LINES = [
  "Zamzam Tower, Rupayan Town 2nd Gate",
  "Bhuighar, Narayanganj, Bangladesh",
] as const;

export const SHOWROOM_HOURS_LINES = [
  "Saturday to Thursday: 10:00 AM – 9:00 PM",
  "Friday: Closed",
] as const;

export const BRAND_SOCIAL_LINKS = [
  "https://www.facebook.com/lkfashionmart.official",
  "https://www.instagram.com/lkfashionmart",
  "https://www.tiktok.com/@lkfashionmart.official",
  "https://www.youtube.com/@lkfashionmart.official",
] as const;

export const DEFAULT_SEO_TITLE =
  "LK Fashion Mart | Clothing Online in Bangladesh with Cash on Delivery";
export const DEFAULT_SEO_DESCRIPTION =
  "Shop clothing online in Bangladesh at LK Fashion Mart: jackets, sweatshirts, T-shirts, trousers, combos and kids sets, with cash on delivery. Showroom in Bhuighar, Narayanganj.";
export const DEFAULT_SEO_KEYWORDS = [
  "LK Fashion Mart",
  "LKFM",
  "clothing online Bangladesh",
  "buy clothes online Bangladesh",
  "cash on delivery Bangladesh",
  "jacket Bangladesh",
  "sweatshirt Bangladesh",
  "T-shirt Bangladesh",
  "trousers Bangladesh",
  "kids clothing Bangladesh",
  "clothing store Narayanganj",
];

export function shopSeo(siteName: string) {
  return {
    title: `Shop Clothing Online in Bangladesh | Cash on Delivery | ${siteName}`,
    description: `Browse clothing at ${siteName} and order online in Bangladesh with cash on delivery: jackets, sweatshirts, T-shirts, trousers, combos and kids sets.`,
    keywords: [
      "shop clothing online Bangladesh",
      "buy clothes online Bangladesh",
      "cash on delivery",
      siteName,
    ],
  };
}

export function newArrivalsSeo(siteName: string) {
  return {
    title: `New Arrivals | Clothing Online in Bangladesh | ${siteName}`,
    description: `See the latest clothing arrivals at ${siteName}. Order online in Bangladesh with cash on delivery, or visit our Bhuighar, Narayanganj showroom.`,
    keywords: [
      "new arrivals clothing Bangladesh",
      "latest fashion Bangladesh",
      "cash on delivery",
      siteName,
    ],
  };
}

export function categorySeo(categoryName: string, siteName: string) {
  return {
    title: `${categoryName} | Buy Online in Bangladesh with Cash on Delivery | ${siteName}`,
    description: `Shop ${categoryName} at ${siteName} online in Bangladesh with cash on delivery. Check sizes, colours and prices, order on the website, or visit our Bhuighar, Narayanganj showroom.`,
    keywords: [
      `${categoryName} Bangladesh`,
      `buy ${categoryName} online Bangladesh`,
      "cash on delivery",
      siteName,
    ],
  };
}

export type BreadcrumbItem = { name: string; path: string };

export function breadcrumbJsonLd(origin: string, items: BreadcrumbItem[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: new URL(item.path, origin).toString(),
    })),
  };
}

export function storefrontJsonLd({
  origin,
  siteName,
  logoUrl,
  socialLinks,
}: {
  origin: string;
  siteName: string;
  logoUrl: string;
  socialLinks: string[];
}) {
  const sameAs = [...new Set([...socialLinks, ...BRAND_SOCIAL_LINKS])];
  const address = {
    "@type": "PostalAddress",
    streetAddress: "Zamzam Tower, Rupayan Town 2nd Gate, Bhuighar",
    addressLocality: "Narayanganj",
    postalCode: "1421",
    addressCountry: "BD",
  };
  const contactPoint = {
    "@type": "ContactPoint",
    telephone: PUBLIC_PHONE_E164,
    email: PUBLIC_EMAIL,
    contactType: "customer service",
    areaServed: "BD",
    availableLanguage: ["en", "bn"],
  };

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${origin}/#organization`,
        name: siteName,
        alternateName: BRAND_SHORT_NAME,
        slogan: BRAND_TAGLINE,
        url: `${origin}/`,
        logo: logoUrl,
        email: PUBLIC_EMAIL,
        telephone: PUBLIC_PHONE_E164,
        address,
        contactPoint,
        sameAs,
      },
      {
        "@type": "ClothingStore",
        "@id": `${origin}/#store`,
        name: siteName,
        alternateName: BRAND_SHORT_NAME,
        slogan: BRAND_TAGLINE,
        description: DEFAULT_SEO_DESCRIPTION,
        url: `${origin}/`,
        logo: logoUrl,
        image: logoUrl,
        email: PUBLIC_EMAIL,
        telephone: PUBLIC_PHONE_E164,
        address,
        contactPoint,
        parentOrganization: { "@id": `${origin}/#organization` },
        currenciesAccepted: "BDT",
        paymentAccepted: "Cash on delivery",
        areaServed: { "@type": "Country", name: "Bangladesh" },
        openingHoursSpecification: [
          {
            "@type": "OpeningHoursSpecification",
            dayOfWeek: [
              "Saturday",
              "Sunday",
              "Monday",
              "Tuesday",
              "Wednesday",
              "Thursday",
            ],
            opens: "10:00",
            closes: "21:00",
          },
        ],
        sameAs,
      },
      {
        "@type": "WebSite",
        "@id": `${origin}/#website`,
        name: siteName,
        alternateName: BRAND_SHORT_NAME,
        url: `${origin}/`,
        inLanguage: "en",
        publisher: { "@id": `${origin}/#organization` },
      },
    ],
  };
}
