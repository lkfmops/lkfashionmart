import type { Metadata } from "next";
import Link from "next/link";
import {
  BRAND_NAME,
  BRAND_TAGLINE,
  PUBLIC_PHONE_DISPLAY,
  PUBLIC_PHONE_E164,
  SHOWROOM_ADDRESS_LINES,
  SHOWROOM_HOURS_LINES,
} from "@/features/storefront/brand-info";
import { InfoPage, InfoSection } from "@/features/storefront/info-page";
import { getStorefrontMetadataDefaults } from "@/features/storefront/storefront-metadata";

export async function generateMetadata(): Promise<Metadata> {
  const { settings, image } = await getStorefrontMetadataDefaults();
  const title = `About ${BRAND_NAME} | Clothing Store in Narayanganj, Bangladesh`;
  const description = `${BRAND_NAME} (${BRAND_TAGLINE}) sells everyday clothing and seasonal essentials online in Bangladesh with cash on delivery, and from our showroom in Bhuighar, Narayanganj.`;

  return {
    title: { absolute: title },
    description,
    keywords: [
      `about ${BRAND_NAME}`,
      "clothing store Narayanganj",
      "clothing online Bangladesh",
      "cash on delivery",
    ],
    alternates: { canonical: "/about" },
    openGraph: {
      type: "website",
      siteName: settings.siteName,
      title,
      description,
      url: "/about",
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image],
    },
  };
}

export default function AboutPage() {
  return (
    <InfoPage
      intro={
        <p>
          {BRAND_TAGLINE}. {BRAND_NAME} is a clothing store in Bhuighar,
          Narayanganj, selling everyday fashion and seasonal essentials online
          across Bangladesh and from our showroom.
        </p>
      }
      path="/about"
      title="About Us"
    >
      <InfoSection title="What we sell">
        <p>
          Our catalogue covers jackets, sweatshirts, T-shirts, trousers, combo
          offers and kids sets. You can browse the current range, sizes, colours
          and prices in the <Link href="/shop">shop</Link>, and see the latest
          pieces under <Link href="/shop/new">new arrivals</Link>.
        </p>
      </InfoSection>

      <InfoSection title="How to order">
        <p>
          Order on this website and pay cash on delivery. If you need help
          choosing a size or placing an order, call us on{" "}
          <a href={`tel:${PUBLIC_PHONE_E164}`}>{PUBLIC_PHONE_DISPLAY}</a> during
          showroom hours, or message us through the social links in the footer.
          After ordering, you can follow your parcel on the{" "}
          <Link href="/track-order">track my order</Link> page.
        </p>
      </InfoSection>

      <InfoSection title="Visit the showroom">
        <address className="grid gap-1 not-italic">
          <span className="font-medium">{BRAND_NAME}</span>
          {SHOWROOM_ADDRESS_LINES.map((line) => (
            <span key={line}>{line}</span>
          ))}
        </address>
        <ul>
          {SHOWROOM_HOURS_LINES.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <p>
          For directions or any question before you visit, see our{" "}
          <Link href="/contact">contact page</Link>.
        </p>
      </InfoSection>
    </InfoPage>
  );
}
