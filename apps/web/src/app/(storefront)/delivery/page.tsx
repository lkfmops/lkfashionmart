import type { Metadata } from "next";
import Link from "next/link";
import { getPublicDeliveryTariff } from "@/features/delivery/public-delivery";
import {
  DELIVERY_ZONE_LABELS,
  deliveryEstimateLabel,
  formatBdt,
  phoneDisplay,
} from "@/features/storefront/brand-info";
import { InfoPage, InfoSection } from "@/features/storefront/info-page";
import { getStorefrontMetadataDefaults } from "@/features/storefront/storefront-metadata";
import { getPublicStorefrontSettings } from "@/features/storefront/storefront-settings";

// Delivery page: rates/estimates are read live from the admin tariff —
// the same source checkout quotes, product schema and feeds use.
export async function generateMetadata(): Promise<Metadata> {
  const [{ settings, image }, tariff] = await Promise.all([
    getStorefrontMetadataDefaults(),
    getPublicDeliveryTariff(),
  ]);
  const rates = tariff.zones
    .filter((zone) => zone.estimate !== null)
    .map(
      (zone) =>
        `${DELIVERY_ZONE_LABELS[zone.zone] ?? zone.zone} ${formatBdt(zone.feeBdt)} (${deliveryEstimateLabel(zone.estimate!)})`,
    )
    .join(", ");
  const title = `Delivery Charges & Time in Bangladesh | ${settings.siteName}`;
  const description = `Cash on delivery across Bangladesh at ${settings.siteName}.${rates ? ` Delivery: ${rates}.` : ""} We confirm every order by phone before courier dispatch.`;

  return {
    title: { absolute: title },
    description,
    keywords: [
      "delivery charge Bangladesh",
      "cash on delivery Bangladesh",
      `delivery ${settings.siteName}`,
    ],
    alternates: { canonical: "/delivery" },
    openGraph: {
      type: "website",
      siteName: settings.siteName,
      title,
      description,
      url: "/delivery",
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

export default async function DeliveryPage() {
  const [settings, tariff] = await Promise.all([
    getPublicStorefrontSettings(),
    getPublicDeliveryTariff(),
  ]);
  const phone = phoneDisplay(settings.supportPhone);

  return (
    <InfoPage
      intro={
        <p>
          {settings.siteName} delivers across Bangladesh with cash on delivery —
          pay the courier when your parcel arrives. We contact you by phone to
          confirm your order before handing it to the courier.
        </p>
      }
      path="/delivery"
      title="Delivery"
    >
      <InfoSection title="Delivery charges and time">
        {tariff.zones.length > 0 ? (
          <ul>
            {tariff.zones.map((zone) => (
              <li key={zone.zone}>
                {DELIVERY_ZONE_LABELS[zone.zone] ?? zone.zone}:{" "}
                {formatBdt(zone.feeBdt)}
                {zone.estimate
                  ? ` — estimated ${deliveryEstimateLabel(zone.estimate)}`
                  : ""}
              </li>
            ))}
          </ul>
        ) : (
          <p>
            The delivery charge for your area is shown at checkout before you
            place your order.
          </p>
        )}
        <p>
          Delivery times are estimates from order confirmation. The exact charge
          for your address is always shown at checkout before you confirm the
          order.
        </p>
      </InfoSection>

      <InfoSection title="Cash on delivery">
        <p>
          No advance payment is needed for cash-on-delivery orders: the product
          price plus the delivery charge is due when the parcel is delivered.
          {settings.supportPhone && phone ? (
            <>
              {" "}
              Questions about your delivery? Call{" "}
              <a href={`tel:${settings.supportPhone}`}>{phone}</a>.
            </>
          ) : null}
        </p>
        <p>
          Need to return or exchange an item? See our{" "}
          <Link href="/refund-policy">refund policy</Link>, or{" "}
          <Link href="/track-order">track your order</Link>.
        </p>
      </InfoSection>
    </InfoPage>
  );
}
