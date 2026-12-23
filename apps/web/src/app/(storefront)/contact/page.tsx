import type { Metadata } from "next";
import Link from "next/link";
import {
  addressLines,
  openingHoursLines,
  phoneDisplay,
  socialLinkEntries,
  whatsappUrl,
} from "@/features/storefront/brand-info";
import { InfoPage, InfoSection } from "@/features/storefront/info-page";
import { getStorefrontMetadataDefaults } from "@/features/storefront/storefront-metadata";
import { getPublicStorefrontSettings } from "@/features/storefront/storefront-settings";

// Trust page: phone, WhatsApp, email, address, hours and social links are
// all read from storefront settings; unset facts are simply not shown.
export async function generateMetadata(): Promise<Metadata> {
  const { settings, image } = await getStorefrontMetadataDefaults();
  const phone = phoneDisplay(settings.supportPhone);
  const title = `Contact ${settings.siteName} | Clothing Store in Bangladesh`;
  const description = `Contact ${settings.siteName}${phone ? `: call ${phone}, message us on WhatsApp` : ""}${settings.businessAddress ? `, or visit our showroom at ${settings.businessAddress}` : ""}. Cash on delivery across Bangladesh.`;

  return {
    title: { absolute: title },
    description,
    keywords: [
      `contact ${settings.siteName}`,
      `${settings.siteName} phone number`,
      "clothing store Bangladesh",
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

export default async function ContactPage() {
  const settings = await getPublicStorefrontSettings();
  const phone = phoneDisplay(settings.supportPhone);
  const whatsapp = whatsappUrl(settings.supportPhone);
  const address = addressLines(settings.businessAddress);
  const hours = openingHoursLines(settings.openingHours);
  const socials = socialLinkEntries(settings.socialLinks);

  return (
    <InfoPage
      intro={
        <p>
          Questions about a product, your order, or visiting the showroom? Reach{" "}
          {settings.siteName} through any of the channels below.
        </p>
      }
      path="/contact"
      title="Contact Us"
    >
      {(settings.supportPhone || settings.supportEmail) && (
        <InfoSection title="Phone and WhatsApp">
          <ul>
            {settings.supportPhone && phone && (
              <li>
                Call: <a href={`tel:${settings.supportPhone}`}>{phone}</a>
              </li>
            )}
            {whatsapp && phone && (
              <li>
                WhatsApp: <a href={whatsapp}>{phone}</a>
              </li>
            )}
            {settings.supportEmail && (
              <li>
                Email:{" "}
                <a href={`mailto:${settings.supportEmail}`}>
                  {settings.supportEmail}
                </a>
              </li>
            )}
          </ul>
          {hours.length > 0 && (
            <p>We answer during showroom hours: {hours.join("; ")}.</p>
          )}
        </InfoSection>
      )}

      {address.length > 0 && (
        <InfoSection title="Showroom">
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
        </InfoSection>
      )}

      <InfoSection title="Orders">
        <p>
          You can order clothing online anywhere in Bangladesh and pay cash on
          delivery. The delivery charge depends on your area and is shown at
          checkout before you place your order. To follow an order you have
          already placed, use the{" "}
          <Link href="/track-order">track my order</Link> page.
        </p>
      </InfoSection>

      {socials.length > 0 && (
        <InfoSection title="Follow us">
          <ul>
            {socials.map(({ label, href }) => (
              <li key={href}>
                <a href={href} rel="noreferrer" target="_blank">
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </InfoSection>
      )}
    </InfoPage>
  );
}
