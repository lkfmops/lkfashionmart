import type { PublicStorefrontSettings } from "@lkfashionmart/contracts";

/**
 * Brand-profile helpers. Every brand fact (name, short name, tagline,
 * public phone, email, address, opening hours, social links) comes from
 * the admin-managed storefront settings passed in by the caller; nothing
 * brand-specific is hardcoded here, so WhatsApp, JSON-LD and the trust
 * pages cannot drift from the settings. The public phone is
 * `settings.supportPhone` (E.164) and is the only phone ever rendered.
 * Delivery charges/timeframes are not confirmed and are never stated.
 */
export type BrandProfile = Pick<
  PublicStorefrontSettings,
  | "siteName"
  | "brandShortName"
  | "brandTagline"
  | "supportPhone"
  | "supportEmail"
  | "businessAddress"
  | "openingHours"
  | "socialLinks"
  | "seoDescription"
>;

/** Display form of the settings phone: +8801… renders as 01…, else as-is. */
export function phoneDisplay(phone: string | null): string | null {
  if (!phone) return null;
  return phone.startsWith("+880") ? `0${phone.slice(4)}` : phone;
}

export function whatsappUrl(phone: string | null): string | null {
  if (!phone) return null;
  return `https://wa.me/${phone.replace(/\D/g, "")}`;
}

export function addressLines(address: string | null): string[] {
  if (!address) return [];
  return address
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
}

const WEEK_DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
] as const;

export function openingHoursLines(
  openingHours: BrandProfile["openingHours"],
): string[] {
  if (openingHours.length === 0) return [];
  const lines = openingHours.map(
    ({ dayOfWeek, opens, closes }) =>
      `${dayOfWeek.join(", ")}: ${opens} – ${closes}`,
  );
  const openDays = new Set(openingHours.flatMap(({ dayOfWeek }) => dayOfWeek));
  const closedDays = WEEK_DAYS.filter((day) => !openDays.has(day));
  if (closedDays.length > 0) lines.push(`${closedDays.join(", ")}: Closed`);
  return lines;
}

export function socialLinkEntries(
  socialLinks: BrandProfile["socialLinks"],
): Array<{ label: string; href: string }> {
  const labels = [
    ["facebook", "Facebook"],
    ["instagram", "Instagram"],
    ["tiktok", "TikTok"],
    ["youtube", "YouTube"],
    ["x", "X"],
    ["linkedin", "LinkedIn"],
  ] as const;
  return labels.flatMap(([key, label]) => {
    const href = socialLinks[key];
    return href ? [{ label, href }] : [];
  });
}

/** Word-boundary truncation for meta descriptions (default ~160 chars). */
export function truncateText(text: string, maxLength = 160): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLength) return clean;
  const cut = clean.slice(0, maxLength - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > maxLength / 2 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

export function defaultSeo(
  settings: BrandProfile & { seoTitle: string | null },
) {
  const { siteName } = settings;
  return {
    title:
      settings.seoTitle ??
      `${siteName} | Clothing Online in Bangladesh with Cash on Delivery`,
    description:
      settings.seoDescription ??
      `Shop clothing online in Bangladesh at ${siteName} with cash on delivery${settings.businessAddress ? `. Showroom: ${settings.businessAddress}` : ""}.`,
    keywords: [
      siteName,
      ...(settings.brandShortName ? [settings.brandShortName] : []),
      "clothing online Bangladesh",
      "buy clothes online Bangladesh",
      "cash on delivery Bangladesh",
    ],
  };
}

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
    description: `See the latest clothing arrivals at ${siteName}. Order online in Bangladesh with cash on delivery.`,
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
 * from the published products the server returns, never from constants.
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
    description: truncateText(
      `Shop ${categoryName} at ${siteName} online in Bangladesh${price ? ` from ${price}` : ""} with cash on delivery.${sizes}`,
    ),
    keywords: [
      `${categoryName} Bangladesh`,
      `buy ${categoryName} online Bangladesh`,
      "cash on delivery",
      siteName,
    ],
  };
}

/**
 * Product (PDP) SEO from live product data only: name and the current
 * selling price (lowest variant / combo price) lead the title, followed
 * by Bangladesh + cash on delivery; the description is the product's own
 * plain-text description truncated to snippet length, with price/COD
 * first so truncation can never cut them. No compare-at price is used.
 */
export function productSeo({
  name,
  priceBdt,
  priceVaries,
  description,
  categoryName,
  siteName,
}: {
  name: string;
  priceBdt: number | null;
  priceVaries?: boolean;
  description?: string | null;
  categoryName?: string | null;
  siteName: string;
}) {
  const price =
    priceBdt === null
      ? null
      : `${priceVaries ? "from " : ""}${formatBdt(priceBdt)}`;
  const title = `${name}${price ? ` ${price}` : ""} | Buy Online in Bangladesh with Cash on Delivery | ${siteName}`;
  const lead = `${name}${price ? ` ${price}` : ""} at ${siteName}. Order online in Bangladesh with cash on delivery.`;
  const body = description?.trim();
  return {
    title,
    description: truncateText(body ? `${lead} ${body}` : lead),
    keywords: [
      `${name} Bangladesh`,
      ...(categoryName ? [`${categoryName} Bangladesh`] : []),
      "buy clothes online Bangladesh",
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
  settings,
  logoUrl,
}: {
  origin: string;
  settings: BrandProfile & { seoTitle: string | null };
  logoUrl: string;
}) {
  const { siteName } = settings;
  const sameAs = socialLinkEntries(settings.socialLinks).map(
    ({ href }) => href,
  );
  // businessAddress is the single address source; it is emitted as the
  // street address verbatim rather than split into guessed parts.
  const address = settings.businessAddress
    ? {
        "@type": "PostalAddress",
        streetAddress: settings.businessAddress,
        addressCountry: "BD",
      }
    : undefined;
  const contactPoint =
    settings.supportPhone || settings.supportEmail
      ? {
          "@type": "ContactPoint",
          ...(settings.supportPhone
            ? { telephone: settings.supportPhone }
            : {}),
          ...(settings.supportEmail ? { email: settings.supportEmail } : {}),
          contactType: "customer service",
          areaServed: "BD",
          availableLanguage: ["en", "bn"],
        }
      : undefined;
  const identity = {
    name: siteName,
    ...(settings.brandShortName
      ? { alternateName: settings.brandShortName }
      : {}),
    ...(settings.brandTagline ? { slogan: settings.brandTagline } : {}),
    url: `${origin}/`,
    logo: logoUrl,
    ...(settings.supportEmail ? { email: settings.supportEmail } : {}),
    ...(settings.supportPhone ? { telephone: settings.supportPhone } : {}),
    ...(address ? { address } : {}),
    ...(contactPoint ? { contactPoint } : {}),
    ...(sameAs.length > 0 ? { sameAs } : {}),
  };

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${origin}/#organization`,
        ...identity,
      },
      {
        "@type": "ClothingStore",
        "@id": `${origin}/#store`,
        ...identity,
        description: defaultSeo(settings).description,
        image: logoUrl,
        parentOrganization: { "@id": `${origin}/#organization` },
        currenciesAccepted: "BDT",
        paymentAccepted: "Cash on delivery",
        areaServed: { "@type": "Country", name: "Bangladesh" },
        ...(settings.openingHours.length > 0
          ? {
              openingHoursSpecification: settings.openingHours.map(
                ({ dayOfWeek, opens, closes }) => ({
                  "@type": "OpeningHoursSpecification",
                  dayOfWeek,
                  opens,
                  closes,
                }),
              ),
            }
          : {}),
      },
      {
        "@type": "WebSite",
        "@id": `${origin}/#website`,
        name: siteName,
        ...(settings.brandShortName
          ? { alternateName: settings.brandShortName }
          : {}),
        url: `${origin}/`,
        inLanguage: "en",
        publisher: { "@id": `${origin}/#organization` },
      },
    ],
  };
}

export type CategoryFaq = { question: string; answer: string };

/**
 * Category-page FAQs. Answers restate only the published Terms/Refund
 * Policy (COD across Bangladesh, area-based charge shown at checkout,
 * phone confirmation, 3-day return window) plus brand facts read from
 * settings. The same strings render visibly and in FAQPage schema.
 */
export function categoryFaqs(
  categoryName: string,
  summary: CategorySummary | null | undefined,
  profile: BrandProfile,
): CategoryFaq[] {
  const price = pricePhrase(summary);
  const sizes = summary?.sizes.length ? summary.sizes.join(", ") : null;
  const names = summary?.productNames.length
    ? summary.productNames.slice(0, 6).join(", ")
    : null;
  const phone = phoneDisplay(profile.supportPhone);
  const faqs: CategoryFaq[] = [];
  if (price) {
    faqs.push({
      question: `How much does ${categoryName} cost at ${profile.siteName}?`,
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
      answer: `হ্যাঁ। কুরিয়ারে দেওয়ার আগে আমরা ফোন করে অর্ডার নিশ্চিত করি, পার্সেল পাওয়ার সময় টাকা পরিশোধ করবেন।${price ? ` বর্তমান দাম ${price}।` : ""}${sizes ? ` সাইজ: ${sizes}।` : ""}${profile.businessAddress ? ` শোরুম: ${profile.businessAddress}।` : ""}${phone ? ` কল: ${phone}।` : ""}`,
    },
    {
      question: "Can I return or exchange an item?",
      answer:
        "Contact us within 3 days of receiving your parcel to request a return or exchange. Items must be unused and unwashed, with their original tags and packaging. You can choose a refund or an exchange, subject to the size, colour or item you want being in stock.",
    },
  );
  if (profile.businessAddress || phone) {
    const hours = openingHoursLines(profile.openingHours);
    faqs.push({
      question: `Can I visit the ${profile.siteName} showroom?`,
      answer: `Yes.${profile.businessAddress ? ` Our showroom is at ${profile.businessAddress}.` : ""}${hours.length > 0 ? ` Opening hours: ${hours.join("; ")}.` : ""}${phone ? ` Call ${phone} if you need help before visiting.` : ""}`,
    });
  }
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

export function productBrandJsonLd(siteName: string) {
  return { "@type": "Brand", name: siteName };
}

/**
 * Return policy for product offers, from the published Refund Policy
 * (3-day window). Return method/fees and shipping details are omitted
 * until confirmed, rather than inventing terms for structured data.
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

export function offerSellerJsonLd(origin: string, siteName: string) {
  return {
    "@type": "Organization",
    "@id": `${origin}/#organization`,
    name: siteName,
    url: `${origin}/`,
  };
}
