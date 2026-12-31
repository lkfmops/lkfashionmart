import type {
  PublicDeliveryTariff,
  PublicStorefrontSettings,
} from "@lkfashionmart/contracts";
import { RETURN_REQUEST_WINDOW_DAYS } from "@/features/legal/store-policy";

/**
 * Brand-profile helpers. Every brand fact (name, short name, tagline,
 * public phone, email, address, opening hours, social links) comes from
 * the admin-managed storefront settings passed in by the caller; nothing
 * brand-specific is hardcoded here, so WhatsApp, JSON-LD and the trust
 * pages cannot drift from the settings. The public phone is
 * `settings.supportPhone` (E.164) and is the only phone ever rendered.
 * Delivery rates/estimates come from the admin tariff (see
 * shippingDetailsJsonLd); unconfirmed zones are never stated.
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
    // Brand-first, kids & ladies centric positioning (owner decision
    // 2026-12-31). Admin seoTitle/seoDescription still win when set, so
    // the live homepage title is admin-controlled; this fallback only
    // applies when those fields are cleared.
    title:
      settings.seoTitle ??
      `${siteName} | Kids & Ladies Clothing in Bangladesh | Cash on Delivery`,
    description:
      settings.seoDescription ??
      `Shop kids clothing and family fashion online in Bangladesh at ${siteName} with cash on delivery${settings.businessAddress ? `. Showroom: ${settings.businessAddress}` : ""}.`,
    keywords: [
      siteName,
      ...(settings.brandShortName ? [settings.brandShortName] : []),
      "kids clothing Bangladesh",
      "baby girls set Bangladesh",
      "clothing online Bangladesh",
      "cash on delivery Bangladesh",
    ],
  };
}

export function shopSeo(siteName: string) {
  return {
    title: `Shop All Clothing in Bangladesh | Kids Sets, Combos & More | ${siteName}`,
    description: `Browse all clothing at ${siteName} and order online in Bangladesh with cash on delivery: kids sets and combos first, plus jackets, sweatshirts, T-shirts and trousers.`,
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
    ? ` Sizes: ${sortSizes(summary.sizes).join(", ")}.`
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
 * Product (PDP) SEO from live product data only. The title leads with the
 * product name and current selling price (lowest variant / combo price,
 * never compare-at) and adds Bangladesh/COD/brand only while it stays
 * snippet length, so long names are not buried under generic boilerplate.
 * The description leads with the product's own copy (generic COD/size/
 * showroom sentences removed, since those facts are appended from live
 * variant data instead) and ends with price, sizes, colours and fabric
 * from the catalog, so sibling products never share a duplicate meta
 * description even when their written copy is thin or missing.
 */
export function productSeo({
  name,
  priceBdt,
  priceVaries,
  description,
  categoryName,
  audience,
  colors = [],
  sizes = [],
  fabric,
  fit,
  siteName,
  brandShortName,
}: {
  name: string;
  priceBdt: number | null;
  priceVaries?: boolean;
  description?: string | null;
  categoryName?: string | null;
  audience?: string | null;
  colors?: string[];
  sizes?: string[];
  fabric?: string | null;
  fit?: string | null;
  siteName: string;
  brandShortName?: string | null;
}) {
  const price =
    priceBdt === null
      ? null
      : `${priceVaries ? "from " : ""}${formatBdt(priceBdt)}`;
  const baseTitle = `${name}${price ? ` ${price}` : ""}`;
  const shortName = brandShortName?.trim() || siteName;
  const title =
    [
      `${baseTitle} | Cash on Delivery in Bangladesh | ${siteName}`,
      `${baseTitle} | COD in Bangladesh | ${siteName}`,
      `${baseTitle} | COD in Bangladesh | ${shortName}`,
      `${baseTitle} | ${siteName}`,
      `${baseTitle} | ${shortName}`,
    ].find((candidate) => candidate.length <= 70) ?? baseTitle;

  const uniqueColors = uniqueValues(colors);
  const uniqueSizes = sortSizes(uniqueValues(sizes));
  const excerpt = productExcerpt(name, description);
  const facts: string[] = [];
  if (price) facts.push(price);
  if (uniqueSizes.length > 0) facts.push(`Sizes: ${uniqueSizes.join(", ")}`);
  const newColors = uniqueColors.filter(
    (color) => !containsValue(name, color) && !containsValue(excerpt, color),
  );
  if (newColors.length > 0) facts.push(`Colours: ${newColors.join(", ")}`);
  const optionalFacts: string[] = [];
  const fabricText = fabric?.trim();
  if (fabricText && !containsValue(excerpt, fabricText)) {
    optionalFacts.push(`Fabric: ${fabricText}`);
  }
  // Fit names adult cuts; a kids "Regular fit" says nothing to a parent.
  const fitText = fit?.trim();
  if (
    fitText &&
    audience !== "kids" &&
    !containsValue(excerpt, fitText) &&
    !containsValue(name, fitText)
  ) {
    optionalFacts.push(`${fitText} fit`);
  }
  facts.push("Cash on delivery in Bangladesh");
  // Fabric/fit join only when the product's own copy still fits whole;
  // they never push the excerpt into a mid-sentence truncation.
  for (const fact of optionalFacts) {
    const candidate = `${[...facts.slice(0, -1), fact, facts.at(-1)].join(". ")}.`;
    if (excerpt.length + 1 + candidate.length <= 160) {
      facts.splice(facts.length - 1, 0, fact);
    }
  }
  const suffix = `${facts.join(". ")}.`;

  const fallback = [
    name,
    categoryName && !containsValue(name, categoryName)
      ? `(${categoryName})`
      : null,
    audience &&
    audience !== "unisex" &&
    !containsValue(name, audience) &&
    !(categoryName && containsValue(categoryName, audience))
      ? `for ${audience}`
      : null,
  ]
    .filter(Boolean)
    .join(" ");
  const leadRaw = excerpt || fallback;
  const lead = /[.!?…]$/.test(leadRaw) ? leadRaw : `${leadRaw}.`;
  const budget = 160 - suffix.length - 1;
  const descriptionText =
    budget >= 40
      ? `${fitExcerpt(lead, budget)} ${suffix}`
      : truncateText(`${lead} ${suffix}`);

  return {
    title,
    description: descriptionText,
    keywords: [
      `${name} price in Bangladesh`,
      ...(categoryName ? [`${categoryName} Bangladesh`] : []),
      ...uniqueColors.map((color) => `${name} ${color}`),
      "cash on delivery Bangladesh",
      siteName,
    ],
  };
}

function uniqueValues(values: string[]): string[] {
  const seen = new Set<string>();
  return values.flatMap((value) => {
    const clean = value.replace(/\s+/g, " ").trim();
    const key = clean.toLocaleLowerCase("en-US");
    if (!clean || seen.has(key)) return [];
    seen.add(key);
    return [clean];
  });
}

const SIZE_ORDER = [
  "XXS",
  "XS",
  "S",
  "M",
  "L",
  "XL",
  "XXL",
  "2XL",
  "3XL",
  "4XL",
];

export function sortSizes(sizes: string[]): string[] {
  return [...sizes].sort((a, b) => {
    const rank = (size: string) => {
      const index = SIZE_ORDER.indexOf(size.toLocaleUpperCase("en-US"));
      return index === -1 ? SIZE_ORDER.length : index;
    };
    if (rank(a) !== rank(b)) return rank(a) - rank(b);
    const numeric = (size: string) =>
      Number.parseFloat(size.replace(/[^\d.]/g, ""));
    const [left, right] = [numeric(a), numeric(b)];
    if (!Number.isNaN(left) && !Number.isNaN(right) && left !== right) {
      return left - right;
    }
    return a.localeCompare(b, "en-US", { numeric: true });
  });
}

function containsValue(text: string, value: string): boolean {
  const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(
    `(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`,
    "iu",
  ).test(text);
}

/**
 * Fit the excerpt to the snippet budget at a sentence or clause boundary
 * where possible, so it never ends mid-phrase ("featuring an…").
 */
function fitExcerpt(lead: string, budget: number): string {
  if (lead.length <= budget) return lead;
  const sentences = lead.match(/[^.!?]+[.!?]+/g) ?? [lead];
  let fitted = "";
  for (const sentence of sentences) {
    const clean = sentence.trim();
    const candidate = fitted ? `${fitted} ${clean}` : clean;
    if (candidate.length <= budget) {
      fitted = candidate;
      continue;
    }
    const remaining = budget - (fitted ? fitted.length + 1 : 0);
    if (remaining < 25) break;
    const clause = clean.slice(0, remaining);
    const cut = Math.max(clause.lastIndexOf(","), clause.lastIndexOf(";"));
    if (cut > remaining / 2) {
      const partial = `${clause.slice(0, cut).trimEnd()}.`;
      return fitted ? `${fitted} ${partial}` : partial;
    }
    // A complete opening sentence beats a dangling fragment of the next.
    if (fitted.length >= 70) break;
    return truncateText(candidate, budget);
  }
  return fitted || truncateText(lead, budget);
}

/**
 * The product's own opening copy, cleaned for a snippet: first paragraph
 * only (detail bullets repeat the structured facts), generic ordering
 * sentences dropped, a leading repetition of the product name shortened,
 * and the migrated AARAJ brand token removed so meta never advertises
 * another brand.
 */
function productExcerpt(name: string, description?: string | null): string {
  if (!description?.trim()) return "";
  const firstParagraph = description.split(/\n\s*\n/)[0] ?? "";
  const sentences = firstParagraph
    .replace(/\s+/g, " ")
    .trim()
    .match(/[^.!?]+[.!?]+/g) ?? [firstParagraph.replace(/\s+/g, " ").trim()];
  const kept = sentences
    .map((sentence) => sentence.trim())
    .filter(
      (sentence) =>
        sentence.length > 0 &&
        !/cash on delivery|\bCOD\b|visit our showroom|available in sizes|please choose|order online|available from/i.test(
          sentence,
        ),
    );
  let excerpt = (kept.length > 0 ? kept : sentences).join(" ");
  excerpt = excerpt
    .replace(/\bAARAJ\s+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  excerpt = excerpt.replace(
    new RegExp(`^${escapedName}\\s+(?:is|are)\\s+(?:a|an|the)\\s+`, "i"),
    "",
  );
  return excerpt
    ? excerpt[0]!.toLocaleUpperCase("en-US") + excerpt.slice(1)
    : "";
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
  // businessAddress is the single address source. When it ends with
  // "<locality> <4-digit postcode>" (optionally followed by the country
  // name), split those verified parts out for addressLocality/postalCode;
  // otherwise emit the address verbatim rather than guessing parts.
  const addressMatch = settings.businessAddress?.match(
    /^(.*),\s*([A-Za-z][A-Za-z .'-]*?)\s+(\d{4})(?:,\s*Bangladesh)?$/,
  );
  const address = settings.businessAddress
    ? {
        "@type": "PostalAddress",
        streetAddress: addressMatch
          ? addressMatch[1]
          : settings.businessAddress,
        ...(addressMatch
          ? {
              addressLocality: addressMatch[2],
              postalCode: addressMatch[3],
            }
          : {}),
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
        hasMerchantReturnPolicy: merchantReturnPolicyJsonLd(origin),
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
  const sizes = summary?.sizes.length
    ? sortSizes(summary.sizes).join(", ")
    : null;
  const names = summary?.productNames.length
    ? summary.productNames.slice(0, 6).join(", ")
    : null;
  const namesLabel =
    summary && summary.productNames.length > 6
      ? "Featured now"
      : "Available now";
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
      answer: `${sizes ? `Sizes: ${sizes}. ` : ""}${names ? `${namesLabel}: ${names}. ` : ""}Open a product above to check its photos, colours and price.`,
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
      answer: `Contact us within ${RETURN_REQUEST_WINDOW_DAYS} days of receiving your parcel to request a return or exchange. Items must be unused and unwashed, with their original tags and packaging. You can choose a refund or an exchange, subject to the size, colour or item you want being in stock.`,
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
 * Return policy from the published Refund Policy (/refund-policy,
 * updated 20 Dec 2026): contact within 3 days, unused/unwashed with
 * tags, refund or exchange; the customer pays return/exchange delivery
 * except for a defective item, where we cover it; the original delivery
 * charge is not refunded.
 */
export function merchantReturnPolicyJsonLd(origin: string) {
  const refundPolicyUrl = new URL("/refund-policy", origin).toString();
  return {
    "@type": "MerchantReturnPolicy",
    applicableCountry: "BD",
    returnPolicyCountry: "BD",
    returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
    merchantReturnDays: RETURN_REQUEST_WINDOW_DAYS,
    itemCondition: "https://schema.org/NewCondition",
    returnMethod: "https://schema.org/ReturnByMail",
    returnFees: "https://schema.org/ReturnFeesCustomerResponsibility",
    customerRemorseReturnFees:
      "https://schema.org/ReturnFeesCustomerResponsibility",
    itemDefectReturnFees: "https://schema.org/FreeReturn",
    refundType: [
      "https://schema.org/FullRefund",
      "https://schema.org/ExchangeRefund",
    ],
    merchantReturnLink: refundPolicyUrl,
    url: refundPolicyUrl,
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

export const DELIVERY_ZONE_LABELS: Record<string, string> = {
  inside_dhaka: "Inside Dhaka",
  suburban: "Suburban",
  outside_dhaka: "Outside Dhaka",
};

export function deliveryEstimateLabel(estimate: {
  minDays: number;
  maxDays: number;
}): string {
  return estimate.minDays === estimate.maxDays
    ? `${estimate.minDays} day${estimate.minDays === 1 ? "" : "s"}`
    : `${estimate.minDays}–${estimate.maxDays} days`;
}

/**
 * Offer shippingDetails from the active admin tariff (same source as
 * checkout, /delivery and the Google feed). Google does not support
 * addressRegion for Bangladesh, so multiple zone rates would all target
 * BD ambiguously and could surface the lowest fee countrywide. Emit one
 * conservative countrywide entry instead: highest zone fee, widest
 * confirmed transit window. Visible PDP/delivery copy still shows the
 * exact per-zone tariff; Merchant countrywide settings align with this.
 */
export function shippingDetailsJsonLd(tariff: PublicDeliveryTariff) {
  if (tariff.zones.length === 0) return undefined;
  // Conservative countrywide entry: the highest-fee zone, with that same
  // zone's transit estimate, so fee and window always describe one real
  // tariff row instead of a pairing no zone offers.
  const zone = tariff.zones.reduce((highest, entry) =>
    entry.feeBdt > highest.feeBdt ? entry : highest,
  );
  return [
    {
      "@type": "OfferShippingDetails",
      shippingRate: {
        "@type": "MonetaryAmount",
        value: zone.feeBdt,
        currency: "BDT",
      },
      shippingDestination: {
        "@type": "DefinedRegion",
        addressCountry: "BD",
      },
      ...(zone.estimate
        ? {
            deliveryTime: {
              "@type": "ShippingDeliveryTime",
              transitTime: {
                "@type": "QuantitativeValue",
                minValue: zone.estimate.minDays,
                maxValue: zone.estimate.maxDays,
                unitCode: "DAY",
              },
            },
          }
        : {}),
    },
  ];
}
