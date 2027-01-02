import { ContactLink } from "@/features/analytics/contact-link";
import { CookieSettingsButton } from "@/features/analytics/consent-manager";
import { getPublishedProductFilterOptions } from "@/features/catalog/catalog-queries";
import { StorefrontBrandLogo } from "@/features/storefront/storefront-brand-logo";
import { StorefrontLink } from "@/features/storefront/storefront-link";
import { getPublicStorefrontSettings } from "@/features/storefront/storefront-settings";

const socialNames = {
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  youtube: "YouTube",
  x: "X",
  linkedin: "LinkedIn",
} as const;

type FooterLink = { href: string; label: string };

export async function StoreFooter() {
  const [settings, productFilters] = await Promise.all([
    getPublicStorefrontSettings(),
    getPublishedProductFilterOptions(),
  ]);
  const socialLinks = Object.entries(settings.socialLinks)
    .flatMap(([platform, href]) =>
      href
        ? [
            {
              href,
              label: socialNames[platform as keyof typeof socialNames],
            },
          ]
        : [],
    )
    .sort(compareLabels);
  // Until About links are configured in admin, point the footer at the
  // built-in trust pages so customers and crawlers can always reach them.
  const aboutLinks = (
    settings.footerLinkGroups.about.length > 0
      ? [...settings.footerLinkGroups.about]
      : [
          { href: "/about", label: "About Us" },
          { href: "/contact", label: "Contact Us" },
          { href: "/delivery", label: "Delivery" },
        ]
  ).sort(compareLabels);
  const policyLinks = [
    ...settings.footerLinkGroups.policies,
    // Built-in policies must stay reachable even when admin footer links
    // were configured before a policy page existed.
    ...[
      { href: "/privacy-policy", label: "Privacy Policy" },
      { href: "/refund-policy", label: "Refund Policy" },
      { href: "/review-policy", label: "Review Policy" },
      { href: "/terms-and-conditions", label: "Terms & Conditions" },
    ].filter(
      (link) =>
        !settings.footerLinkGroups.policies.some(
          (configured) => configured.href === link.href,
        ),
    ),
  ].sort(compareLabels);
  const selectedCategoryIds = new Set(settings.footerCategoryIds);
  const categories = (productFilters?.categories ?? [])
    .filter(({ id }) => selectedCategoryIds.has(id))
    .map(({ name, publishedProductCount, slug }) => ({
      href: `/shop/categories/${slug}`,
      label: `${name} (${publishedProductCount})`,
    }));
  const contactDetails = Boolean(
    settings.footerDescription ||
    settings.supportEmail ||
    settings.supportPhone ||
    settings.businessAddress,
  );

  return (
    // The 20px gutter sits outside the container (as on the page content), so
    // the footer no longer touches the screen edges at exactly 1024/1280px.
    <footer className="dark mt-auto border-t border-border bg-background px-5 text-foreground">
      <div className="container mx-auto grid w-full gap-x-8 gap-y-10 py-10 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <section
          aria-label={`${settings.siteName} footer brand and social links`}
          className="grid content-start gap-6"
        >
          <StorefrontBrandLogo
            imageClassName="h-10 max-w-48"
            inverseFallback
            loading="lazy"
            logo={settings.logo}
            siteName={settings.siteName}
          />
          <FooterNavigation label="Social Media" links={socialLinks} />
        </section>
        <FooterNavigation label="Categories" links={categories} />
        <FooterNavigation label="About Us" links={aboutLinks} />
        <FooterNavigation label="Policies" links={policyLinks} />

        {contactDetails && (
          <section aria-labelledby="store-footer-contacts-heading">
            <h2
              className="text-sm font-semibold"
              id="store-footer-contacts-heading"
            >
              Contacts
            </h2>
            {settings.footerDescription && (
              <p className="mt-4 whitespace-pre-line text-sm leading-6 text-muted-foreground">
                {settings.footerDescription}
              </p>
            )}
            <address className="mt-4 grid gap-3 text-sm not-italic text-muted-foreground">
              {settings.supportEmail && (
                <a
                  className="w-fit hover:text-foreground"
                  href={`mailto:${settings.supportEmail}`}
                >
                  {settings.supportEmail}
                </a>
              )}
              {settings.supportPhone && (
                <ContactLink
                  channel="phone"
                  className="w-fit hover:text-foreground"
                  href={`tel:${settings.supportPhone}`}
                  location="footer"
                >
                  {settings.supportPhone}
                </ContactLink>
              )}
              {settings.businessAddress && (
                <p className="whitespace-pre-line">
                  {settings.businessAddress}
                </p>
              )}
            </address>
          </section>
        )}
      </div>
      <div className="-mx-5 border-t border-border px-5">
        <div className="container mx-auto flex w-full flex-col gap-3 py-6 text-xs leading-5 text-muted-foreground lg:flex-row lg:items-center lg:justify-between lg:gap-12">
          <p className="shrink-0">
            {`© ${new Date().getFullYear()} ${settings.siteName}. All rights reserved.`}
          </p>
          {/* Site disclosure recommended by Microsoft:
              https://learn.microsoft.com/en-us/clarity/setup-and-installation/privacy-disclosure */}
          <p className="lg:text-right">
            Analytics and advertising cookies stay off until you allow them in{" "}
            <CookieSettingsButton />. See our{" "}
            <StorefrontLink
              className="text-foreground underline underline-offset-4"
              href="/privacy-policy"
            >
              Privacy Policy
            </StorefrontLink>
            .
          </p>
        </div>
      </div>
    </footer>
  );
}

function FooterNavigation({
  label,
  links,
}: {
  label: string;
  links: FooterLink[];
}) {
  if (links.length === 0) return null;

  return (
    <nav aria-label={label}>
      <h2 className="text-sm font-semibold">{label}</h2>
      <ul className="mt-4 grid gap-3 text-sm text-muted-foreground">
        {links.map(({ href, label: linkLabel }) => (
          <li key={`${linkLabel}:${href}`}>
            <StorefrontLink className="hover:text-foreground" href={href}>
              {linkLabel}
            </StorefrontLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function compareLabels(left: FooterLink, right: FooterLink) {
  const leftLabel = left.label.toLowerCase();
  const rightLabel = right.label.toLowerCase();
  if (leftLabel < rightLabel) return -1;
  if (leftLabel > rightLabel) return 1;
  return left.href < right.href ? -1 : left.href > right.href ? 1 : 0;
}
