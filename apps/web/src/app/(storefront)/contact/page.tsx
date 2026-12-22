import type { Metadata } from "next";
import Link from "next/link";
import {
  BRAND_NAME,
  BRAND_SOCIAL_LINKS,
  PUBLIC_EMAIL,
  PUBLIC_PHONE_DISPLAY,
  PUBLIC_PHONE_E164,
  PUBLIC_WHATSAPP_URL,
  SHOWROOM_ADDRESS_LINES,
  SHOWROOM_HOURS_LINES,
} from "@/features/storefront/brand-info";
import { InfoPage, InfoSection } from "@/features/storefront/info-page";
import { getStorefrontMetadataDefaults } from "@/features/storefront/storefront-metadata";

const socialLabels = ["Facebook", "Instagram", "TikTok", "YouTube"] as const;

export async function generateMetadata(): Promise<Metadata> {
  const { settings, image } = await getStorefrontMetadataDefaults();
  const title = `Contact ${BRAND_NAME} | Bhuighar, Narayanganj Showroom`;
  const description = `Contact ${BRAND_NAME}: call ${PUBLIC_PHONE_DISPLAY}, message us on WhatsApp, or visit our showroom at Zamzam Tower, Rupayan Town 2nd Gate, Bhuighar, Narayanganj. Open Saturday to Thursday, 10 AM to 9 PM.`;

  return {
    title: { absolute: title },
    description,
    keywords: [
      `contact ${BRAND_NAME}`,
      "clothing store Bhuighar Narayanganj",
      "LK Fashion Mart phone number",
    ],
    alternates: { canonical: "/contact" },
    openGraph: {
      type: "website",
      siteName: settings.siteName,
      title,
      description,
      url: "/contact",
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

export default function ContactPage() {
  return (
    <InfoPage
      intro={
        <p>
          Questions about a product, your order, or visiting the showroom? Reach{" "}
          {BRAND_NAME} through any of the channels below.
        </p>
      }
      path="/contact"
      title="Contact Us"
    >
      <InfoSection title="Phone and WhatsApp">
        <ul>
          <li>
            Call:{" "}
            <a href={`tel:${PUBLIC_PHONE_E164}`}>{PUBLIC_PHONE_DISPLAY}</a>
          </li>
          <li>
            WhatsApp: <a href={PUBLIC_WHATSAPP_URL}>{PUBLIC_PHONE_DISPLAY}</a>
          </li>
          <li>
            Email: <a href={`mailto:${PUBLIC_EMAIL}`}>{PUBLIC_EMAIL}</a>
          </li>
        </ul>
        <p>
          We answer during showroom hours: Saturday to Thursday, 10:00 AM to
          9:00 PM. The showroom is closed on Friday.
        </p>
      </InfoSection>

      <InfoSection title="Showroom">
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
      </InfoSection>

      <InfoSection title="Orders">
        <p>
          You can order clothing online anywhere in Bangladesh and pay cash on
          delivery. For the delivery charge for your area, ask us on the phone
          or WhatsApp number above before ordering. To follow an order you have
          already placed, use the{" "}
          <Link href="/track-order">track my order</Link> page.
        </p>
      </InfoSection>

      <InfoSection title="Follow us">
        <ul>
          {BRAND_SOCIAL_LINKS.map((href, index) => (
            <li key={href}>
              <a href={href} rel="noreferrer" target="_blank">
                {socialLabels[index]}
              </a>
            </li>
          ))}
        </ul>
      </InfoSection>
    </InfoPage>
  );
}
