import "server-only";

import type { PublicStorefrontSettings } from "@lkfashionmart/contracts";
import {
  DEFAULT_SEO_DESCRIPTION,
  DEFAULT_SEO_KEYWORDS,
  DEFAULT_SEO_TITLE,
} from "./brand-info";
import { getPublicStorefrontSettings } from "./storefront-settings";

export function getStorefrontShareImage(settings: PublicStorefrontSettings) {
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
  const settings = await getPublicStorefrontSettings();
  // Admin SEO fields win when set; otherwise the keyword defaults carry
  // the Bangladesh clothing + cash-on-delivery positioning instead of a
  // generic "Products" title.
  const title = settings.seoTitle ?? DEFAULT_SEO_TITLE;
  const description = settings.seoDescription ?? DEFAULT_SEO_DESCRIPTION;
  const keywords = DEFAULT_SEO_KEYWORDS;
  const image = getStorefrontShareImage(settings);

  return { settings, title, description, keywords, image };
}
