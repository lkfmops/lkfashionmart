import { headers } from "next/headers";
import { SiteHeader } from "@/app/_components/site-header";
import { StoreFooter } from "@/app/_components/store-footer";
import { WhatsAppFloat } from "./_components/whatsapp-float";
import { SmoothScroll } from "./_components/smooth-scroll";
import { CartProvider } from "@/features/cart/cart-provider";
import { StorefrontPageViews } from "@/features/analytics/storefront-page-views";
import { CONSENT_BOOTSTRAP_SCRIPT } from "@/features/analytics/consent";
import { ConsentManager } from "@/features/analytics/consent-manager";
import { storefrontJsonLd } from "@/features/storefront/brand-info";
import { getPublicStorefrontSettings } from "@/features/storefront/storefront-settings";
import { AnnouncementBar } from "@/features/storefront/announcement-bar";
import { isAnnouncementVisible } from "@/features/storefront/announcement-visibility";
import { JsonLd } from "@/features/storefront/structured-data";
import { getStorefrontOrigin } from "@/lib/storefront-origin";
import { getGtmIdForRequestHost } from "@/lib/gtm-config";

export default async function StorefrontLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [settings, requestHeaders] = await Promise.all([
    getPublicStorefrontSettings(),
    headers(),
  ]);
  const nonce = requestHeaders.get("x-nonce") ?? undefined;
  const gtmId = getGtmIdForRequestHost(requestHeaders.get("host"));
  const origin = getStorefrontOrigin();
  const announcementVisible = isAnnouncementVisible(settings);
  const organizationJsonLd = storefrontJsonLd({
    origin,
    settings,
    // Organization logo must be the true logo, never the share/social image.
    logoUrl: new URL(
      settings.logo?.src ?? "/lkfashionmart-logo.svg",
      origin,
    ).toString(),
  });

  return (
    <>
      <JsonLd data={organizationJsonLd} />
      {/* Consent Mode defaults (denied unless stored grant) must be in
          the dataLayer before GTM can load; ConsentManager loads GTM
          only after a grant. */}
      <script
        nonce={nonce}
        dangerouslySetInnerHTML={{ __html: CONSENT_BOOTSTRAP_SCRIPT }}
      />
      <ConsentManager gtmId={gtmId} nonce={nonce} />
      <style nonce={nonce}>
        {`.storefront-theme{--background:${settings.backgroundColor};--brand:${settings.brandColor};--brand-strong:color-mix(in srgb,${settings.brandColor} 90%,#000000);--primary:var(--brand-strong);--sidebar-primary:var(--brand-strong)}`}
      </style>
      <CartProvider>
        <SmoothScroll>
          <div className="storefront-theme flex min-h-screen flex-col bg-background text-foreground">
            <StorefrontPageViews />
            {announcementVisible && settings.announcementText ? (
              <AnnouncementBar
                text={settings.announcementText}
                ctaLabel={settings.announcementCtaLabel}
                ctaUrl={settings.announcementCtaUrl}
                theme={settings.announcementTheme}
                mode={settings.announcementMode}
              />
            ) : null}
            <SiteHeader />
            {children}
            <StoreFooter />
            <WhatsAppFloat
              siteName={settings.siteName}
              supportPhone={settings.supportPhone}
            />
          </div>
        </SmoothScroll>
      </CartProvider>
    </>
  );
}
