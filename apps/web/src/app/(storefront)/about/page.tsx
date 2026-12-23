import type { Metadata } from "next";
import Link from "next/link";
import {
  addressLines,
  openingHoursLines,
  phoneDisplay,
} from "@/features/storefront/brand-info";
import { InfoPage, InfoSection } from "@/features/storefront/info-page";
import { getStorefrontMetadataDefaults } from "@/features/storefront/storefront-metadata";
import { getPublicStorefrontSettings } from "@/features/storefront/storefront-settings";

// Trust page: every brand fact below is read from storefront settings.
export async function generateMetadata(): Promise<Metadata> {
  const { settings, image } = await getStorefrontMetadataDefaults();
  const title = `About ${settings.siteName} | Clothing Store in Bangladesh`;
  const description = `${settings.siteName}${settings.brandTagline ? ` (${settings.brandTagline})` : ""} sells everyday clothing and seasonal essentials online in Bangladesh with cash on delivery${settings.businessAddress ? `, and from our showroom at ${settings.businessAddress}` : ""}.`;

  return {
    title: { absolute: title },
    description,
    keywords: [
      `about ${settings.siteName}`,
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

export default async function AboutPage() {
  const settings = await getPublicStorefrontSettings();
  const phone = phoneDisplay(settings.supportPhone);
  const address = addressLines(settings.businessAddress);
  const hours = openingHoursLines(settings.openingHours);

  return (
    <InfoPage
      intro={
        <p>
          {settings.brandTagline ? `${settings.brandTagline}. ` : ""}
          {settings.siteName} sells everyday fashion and seasonal essentials
          online across Bangladesh
          {address.length > 0 ? " and from our showroom" : ""}.
        </p>
      }
      path="/about"
      title="About Us"
    >
      <InfoSection title="What we sell">
        <p>
          Browse the current range, sizes, colours and prices in the{" "}
          <Link href="/shop">shop</Link>, and see the latest pieces under{" "}
          <Link href="/shop/new">new arrivals</Link>.
        </p>
      </InfoSection>

      <InfoSection title="How to order">
        <p>
          Order on this website and pay cash on delivery.
          {settings.supportPhone && phone ? (
            <>
              {" "}
              If you need help choosing a size or placing an order, call us on{" "}
              <a href={`tel:${settings.supportPhone}`}>{phone}</a>
              {hours.length > 0 ? " during showroom hours" : ""}, or message us
              through the social links in the footer.
            </>
          ) : null}{" "}
          After ordering, you can follow your parcel on the{" "}
          <Link href="/track-order">track my order</Link> page.
        </p>
      </InfoSection>

      {address.length > 0 && (
        <InfoSection title="Visit the showroom">
          <address className="grid gap-1 not-italic">
            <span className="font-medium">{settings.siteName}</span>
            {address.map((line) => (
              <span key={line}>{line}</span>
            ))}
          </address>
          {hours.length > 0 && (
            <ul>
              {hours.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
          <p>
            For directions or any question before you visit, see our{" "}
            <Link href="/contact">contact page</Link>.
          </p>
        </InfoSection>
      )}
    </InfoPage>
  );
}
