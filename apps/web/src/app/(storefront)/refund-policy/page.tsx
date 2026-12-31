import type { Metadata } from "next";
import Link from "next/link";
import {
  LegalContact,
  LegalPage,
  LegalSection,
} from "@/features/legal/legal-page";
import { RETURN_REQUEST_WINDOW_DAYS } from "@/features/legal/store-policy";
import { getPublicStorefrontSettings } from "@/features/storefront/storefront-settings";
import { getStorefrontMetadataDefaults } from "@/features/storefront/storefront-metadata";

export async function generateMetadata(): Promise<Metadata> {
  const { settings, image } = await getStorefrontMetadataDefaults();
  const description =
    "How returns, exchanges, refunds and cancellations work at {store}.".replace(
      "{store}",
      settings.siteName,
    );
  return {
    title: "Refund Policy",
    description,
    alternates: { canonical: "/refund-policy" },
    openGraph: {
      type: "website",
      siteName: settings.siteName,
      title: "Refund Policy",
      description,
      url: "/refund-policy",
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title: "Refund Policy",
      description,
      images: [image],
    },
  };
}

export default async function RefundPolicyPage() {
  const settings = await getPublicStorefrontSettings();
  const store = settings.siteName;

  return (
    <LegalPage
      intro={
        <p>
          This policy explains how to return or exchange an item you bought from{" "}
          {store}, and how refunds work. Orders are paid by cash on delivery,
          less any advance you have already paid us.
        </p>
      }
      lastUpdated="20 December 2026"
      title="Refund Policy"
    >
      <LegalSection title="Returns and exchanges">
        <ul>
          <li>
            Contact us within <strong>{RETURN_REQUEST_WINDOW_DAYS} days</strong>{" "}
            of receiving your parcel to request a return or exchange.
          </li>
          <li>
            Items must be unused and unwashed, with their original tags and
            packaging.
          </li>
          <li>
            You can choose a refund or an exchange. Exchanges depend on the
            size, colour or item you want being in stock.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="Delivery charges">
        <p>
          You pay the delivery charge for sending a return and for delivering an
          exchanged item. For a defective item, we cover the return delivery
          charge and, if you exchange it, the replacement delivery charge. The
          original delivery charge isn&apos;t refunded.
        </p>
      </LegalSection>

      <LegalSection title="Refunds">
        <ul>
          <li>
            Refunds cover the price you paid for the returned items, and are
            issued within 3 business days after we receive and check them.
          </li>
          <li>
            We pay refunds by bKash, Nagad or bank transfer, whichever you
            prefer.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="Cancelling an order">
        <p>
          To cancel an order, contact us before it is handed to the courier.
          Nothing is charged for a cancelled order, so any advance you paid is
          returned. We may also cancel an order, for example if an item is
          unavailable or we can&apos;t confirm the order with you. You can check
          the status of an order on our{" "}
          <Link href="/track-order">Track My Order</Link> page.
        </p>
      </LegalSection>

      <LegalSection title="How to request a return, exchange or refund">
        <p>
          Contact us with your order ID and the items concerned. We&apos;ll tell
          you how to send the items back.
        </p>
        <LegalContact settings={settings} />
      </LegalSection>

      <LegalSection title="Your legal rights">
        <p>
          This policy doesn&apos;t affect your rights under the laws of
          Bangladesh.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
