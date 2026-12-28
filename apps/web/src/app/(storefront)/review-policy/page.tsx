import type { Metadata } from "next";
import Link from "next/link";
import {
  LegalContact,
  LegalPage,
  LegalSection,
} from "@/features/legal/legal-page";
import { getPublicStorefrontSettings } from "@/features/storefront/storefront-settings";

export const metadata: Metadata = {
  title: "Review Policy",
  description:
    "How verified-purchase product reviews work at LK Fashion Mart: who can review, moderation, and removal requests.",
  alternates: { canonical: "/review-policy" },
  openGraph: {
    type: "website",
    title: "Review Policy",
    description:
      "How verified-purchase product reviews work at LK Fashion Mart.",
    url: "/review-policy",
  },
  twitter: {
    card: "summary",
    title: "Review Policy",
    description:
      "How verified-purchase product reviews work at LK Fashion Mart.",
  },
};

export default async function ReviewPolicyPage() {
  const settings = await getPublicStorefrontSettings();
  const store = settings.siteName;

  return (
    <LegalPage
      intro={
        <p>
          Product reviews on {store} come only from customers whose order was
          delivered. This page explains who can review, how moderation works,
          and how to ask for a review to be corrected or removed.
        </p>
      }
      title="Review Policy"
    >
      <LegalSection title="Who can review">
        <ul>
          <li>
            Only a customer whose order was delivered can review the product
            they bought, using the secure review link for that order.
          </li>
          <li>One review per purchased item or combo.</li>
          <li>
            We never pay for reviews, offer discounts for reviews, or ask only
            happy customers to review. Every delivered customer is asked the
            same neutral way.
          </li>
          <li>
            Reviews from other websites or social media are never copied into
            product ratings.
          </li>
        </ul>
        <p lang="bn">
          শুধুমাত্র ডেলিভারি পাওয়া ক্রেতারাই রিভিউ দিতে পারেন। রিভিউয়ের জন্য
          কোনো ছাড় বা সুবিধা দেওয়া হয় না।
        </p>
      </LegalSection>

      <LegalSection title="What is published">
        <p>
          An approved review shows the star rating, comment, display name,
          purchased colour and size, and the publication date. Optional fit and
          child-age answers may also be shown to help other customers choose a
          size. Your phone number, address and order details are never
          published. Please do not include a phone number or other personal
          information in your comment or display name.
        </p>
      </LegalSection>

      <LegalSection title="Moderation">
        <p>
          Reviews are checked before publication, normally within 48 hours. We
          publish genuine positive and negative reviews. A review may be
          rejected only for spam, abuse, personal information, or content that
          is not about the purchased product — never because the opinion is
          negative. We may reply publicly to a review.
        </p>
      </LegalSection>

      <LegalSection title="Correction or removal">
        <p>
          To correct or remove your review, contact us with your order reference
          using the details below. See also our{" "}
          <Link href="/privacy-policy">Privacy Policy</Link>.
        </p>
        <LegalContact settings={settings} />
      </LegalSection>
    </LegalPage>
  );
}
