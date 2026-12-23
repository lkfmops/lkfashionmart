import "server-only";

import {
  STOREFRONT_BANNER_PLACEMENT_HOME_HERO,
  type PublicStorefrontBanner,
  type PublicStorefrontSettings,
} from "@lkfashionmart/contracts";
import { defaultSeo } from "./brand-info";
import { getPublicStorefrontBanners } from "./storefront-banners";
import { getPublicStorefrontSettings } from "./storefront-settings";

/**
 * The admin share image wins; otherwise the homepage banner, so shared links
 * show the collection rather than the logo.
 */
export function getStorefrontShareImage(
  settings: PublicStorefrontSettings,
  banner?: PublicStorefrontBanner,
) {
  if (!settings.socialImage && banner) {
    return {
      url: banner.desktop.src,
      width: banner.desktop.width,
      height: banner.desktop.height,
      type: "image/webp",
      alt: banner.altText || `${settings.siteName} storefront`,
    };
  }

  if (settings.socialImage) {
    const shareImage = settings.socialImage;
    return {
      url: shareImage.src,
      width: shareImage.width,
      height: shareImage.height,
      type: shareImage.contentType,
      alt: settings.socialImageAlt ?? `${settings.siteName} storefront`,
    };
  }

  if (settings.logo) {
    return {
      url: settings.logo.src,
      width: settings.logo.width,
      height: settings.logo.height,
      type: settings.logo.contentType,
      alt: `${settings.siteName} logo`,
    };
  }

  return {
    url: "/lkfashionmart-social.png",
    width: 1200,
    height: 630,
    type: "image/png",
    alt: `${settings.siteName} logo`,
  };
}

export async function getStorefrontMetadataDefaults() {
  const [settings, heroBanners] = await Promise.all([
    getPublicStorefrontSettings(),
    getPublicStorefrontBanners(STOREFRONT_BANNER_PLACEMENT_HOME_HERO),
  ]);
  // Admin SEO fields win when set; otherwise defaults are generated from
  // the settings site name (Bangladesh + cash-on-delivery positioning),
  // never from hardcoded brand copy.
  const { title, description, keywords } = defaultSeo(settings);
  const image = getStorefrontShareImage(settings, heroBanners?.banners[0]);

  return { settings, title, description, keywords, image };
}
