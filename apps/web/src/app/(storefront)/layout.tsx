import { headers } from "next/headers";
import { GoogleTagManager } from "@next/third-parties/google";
import { SiteHeader } from "@/app/_components/site-header";
import { StoreFooter } from "@/app/_components/store-footer";
import { WhatsAppFloat } from "./_components/whatsapp-float";
import { CartProvider } from "@/features/cart/cart-provider";
import { StorefrontPageViews } from "@/features/analytics/storefront-page-views";
import { storefrontJsonLd } from "@/features/storefront/brand-info";
import { getStorefrontShareImage } from "@/features/storefront/storefront-metadata";
import { getPublicStorefrontSettings } from "@/features/storefront/storefront-settings";
import { AnnouncementBar } from "@/features/storefront/announcement-bar";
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
  const now = Date.now();
  const announcementVisible =
    settings.announcementEnabled &&
    settings.announcementText &&
    (!settings.announcementStartsAt ||
      Date.parse(settings.announcementStartsAt) <= now) &&
    (!settings.announcementEndsAt ||
      Date.parse(settings.announcementEndsAt) > now);
  const organizationJsonLd = storefrontJsonLd({
    origin,
    settings,
    logoUrl: new URL(getStorefrontShareImage(settings).url, origin).toString(),
  });

  return (
    <>
      <JsonLd data={organizationJsonLd} />
      {gtmId ? <GoogleTagManager gtmId={gtmId} nonce={nonce} /> : null}
      <style nonce={nonce}>
        {`.storefront-theme{--background:${settings.backgroundColor};--brand:${settings.brandColor}}`}
      </style>
      <CartProvider>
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
      </CartProvider>
    </>
  );
}
