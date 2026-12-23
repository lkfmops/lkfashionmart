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

export type CategorySummary = {
  productCount: number;
  minPriceBdt: number | null;
  maxPriceBdt: number | null;
  sizes: string[];
  productNames: string[];
};

export function formatBdt(amount: number): string {
  return `৳${amount.toLocaleString("en-US")}`;
}

function pricePhrase(summary?: CategorySummary | null): string | null {
  if (!summary || summary.minPriceBdt === null) return null;
  return summary.maxPriceBdt !== null &&
    summary.maxPriceBdt !== summary.minPriceBdt
    ? `${formatBdt(summary.minPriceBdt)}–${formatBdt(summary.maxPriceBdt)}`
    : formatBdt(summary.minPriceBdt);
}

/**
 * Category SEO from live catalog data only: count, prices and sizes come
 * from the published products the server returns, never from constants, so
 * copy cannot go stale when the catalog changes.
 */
export function categorySeo(
  categoryName: string,
  siteName: string,
  summary?: CategorySummary | null,
) {
  const price = pricePhrase(summary);
  const sizes = summary?.sizes.length
    ? ` Sizes: ${summary.sizes.join(", ")}.`
    : "";
  return {
    title: `${categoryName}${price ? ` ${price}` : ""} | Buy Online in Bangladesh with Cash on Delivery | ${siteName}`,
    description: `Shop ${categoryName} at ${siteName} online in Bangladesh${price ? ` from ${price}` : ""} with cash on delivery.${sizes} Order on the website, or visit our Bhuighar, Narayanganj showroom.`,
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

export type CategoryFaq = { question: string; answer: string };

/**
 * Category-page FAQs. Every answer restates only what the published Terms
 * and Refund Policy already say: cash on delivery across Bangladesh, the
 * delivery charge depends on the area and is shown at checkout, phone
 * confirmation before courier dispatch, and a 3-day return/exchange window
 * for unused items with tags. No delivery charge amount, delivery timeframe
 * or fabric claim is stated, because none is confirmed. The same strings
 * render visibly on the category page and in FAQPage structured data, so
 * the schema can never promise more than the page itself says.
 */
export function categoryFaqs(
  categoryName: string,
  summary?: CategorySummary | null,
): CategoryFaq[] {
  const price = pricePhrase(summary);
  const sizes = summary?.sizes.length ? summary.sizes.join(", ") : null;
  const names = summary?.productNames.length
    ? summary.productNames.slice(0, 6).join(", ")
    : null;
  const faqs: CategoryFaq[] = [];
  if (price) {
    faqs.push({
      question: `How much does ${categoryName} cost at LK Fashion Mart?`,
      answer: `Current ${categoryName} prices are ${price}. The delivery charge is separate, depends on your delivery area, and is shown at checkout before you place your order.`,
    });
  }
  if (sizes || names) {
    faqs.push({
      question: `What sizes and designs are available in ${categoryName}?`,
      answer: `${sizes ? `Sizes: ${sizes}. ` : ""}${names ? `Available now: ${names}. ` : ""}Open a product above to check its photos, colours and price.`,
    });
  }
  faqs.push(
    {
      question: "Do you offer cash on delivery?",
      answer:
        "Yes. All orders are paid by cash on delivery within Bangladesh: you pay the courier the amount due when your parcel is delivered. The delivery charge depends on your delivery area and is shown at checkout before you place your order. We contact you by phone to confirm your order before handing it to the courier.",
    },
    {
      question: "সারা বাংলাদেশে ক্যাশ অন ডেলিভারি আছে কি?",
      answer: `হ্যাঁ। কুরিয়ারে দেওয়ার আগে আমরা ফোন করে অর্ডার নিশ্চিত করি, পার্সেল পাওয়ার সময় টাকা পরিশোধ করবেন।${price ? ` বর্তমান দাম ${price}।` : ""}${sizes ? ` সাইজ: ${sizes}।` : ""} শোরুম: ${SHOWROOM_ADDRESS_LINES.join(", ")}। কল: ${PUBLIC_PHONE_DISPLAY}।`,
    },
    {
      question: "Can I return or exchange an item?",
      answer:
        "Contact us within 3 days of receiving your parcel to request a return or exchange. Items must be unused and unwashed, with their original tags and packaging. You can choose a refund or an exchange, subject to the size, colour or item you want being in stock.",
    },
    {
      question: "Can I visit the LK Fashion Mart showroom?",
      answer: `Yes. Our showroom is at ${SHOWROOM_ADDRESS_LINES.join(", ")}. Opening hours are ${SHOWROOM_HOURS_LINES[0].toLowerCase()}, and ${SHOWROOM_HOURS_LINES[1].toLowerCase()}. Call ${PUBLIC_PHONE_DISPLAY} if you need help before visiting.`,
    },
  );
  return faqs;
}

export function faqJsonLd(faqs: CategoryFaq[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map(({ question, answer }) => ({
      "@type": "Question",
      name: question,
      acceptedAnswer: { "@type": "Answer", text: answer },
    })),
  };
}

export function productBrandJsonLd() {
  return { "@type": "Brand", name: BRAND_NAME };
}

/**
 * Return policy for product offers, taken from the published Refund Policy
 * (3-day window, refund or exchange). Return method and return fees are
 * deliberately omitted: the policy asks customers to contact us for how to
 * send items back, and return delivery is paid by the customer except for
 * defective items, which schema.org cannot express exactly. The policy URL
 * carries the full terms. Shipping details are likewise omitted from
 * offers until a delivery charge and timeframe are confirmed, rather than
 * inventing a rate or delivery window for structured data.
 */
export function merchantReturnPolicyJsonLd(origin: string) {
  return {
    "@type": "MerchantReturnPolicy",
    applicableCountry: "BD",
    returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
    merchantReturnDays: 3,
    url: new URL("/refund-policy", origin).toString(),
  };
}

export function offerSellerJsonLd(origin: string) {
  return {
    "@type": "Organization",
    "@id": `${origin}/#organization`,
    name: BRAND_NAME,
    url: `${origin}/`,
  };
}
