import "server-only";

import { cache } from "react";

import {
  DEFAULT_STOREFRONT_BACKGROUND_COLOR,
  DEFAULT_STOREFRONT_BRAND_COLOR,
  DEFAULT_PUBLIC_STOREFRONT_HEADER_LINKS,
  PublicStorefrontSettingsSchema,
  type PublicStorefrontSettings,
} from "@lkfashionmart/contracts";
import { getApiInternalUrl } from "@/lib/api-internal-url.mjs";
import {
  PUBLIC_DATA_REVALIDATE_SECONDS,
  STOREFRONT_SETTINGS_CACHE_TAG,
} from "@/lib/public-data-cache";

const fallbackSettings: PublicStorefrontSettings = {
  siteName: "LK Fashion Mart",
  brandShortName: null,
  brandTagline: null,
  openingHours: [],
  brandColor: DEFAULT_STOREFRONT_BRAND_COLOR,
  backgroundColor: DEFAULT_STOREFRONT_BACKGROUND_COLOR,
  seoTitle: null,
  seoDescription: null,
  announcementEnabled: false,
  announcementText: null,
  announcementCtaLabel: null,
  announcementCtaUrl: null,
  announcementTheme: "black",
  announcementMode: "static",
  announcementStartsAt: null,
  announcementEndsAt: null,
  supportPhone: null,
  supportEmail: null,
  businessAddress: null,
  logo: null,
  brandIcon: null,
  favicon: null,
  socialImage: null,
  socialImageAlt: null,
  socialLinks: {
    instagram: null,
    facebook: null,
    tiktok: null,
    youtube: null,
    x: null,
    linkedin: null,
  },
  headerNavigation: [...DEFAULT_PUBLIC_STOREFRONT_HEADER_LINKS],
  footerDescription: null,
  footerLinks: [],
  footerLinkGroups: { about: [], policies: [] },
  footerCategoryIds: [],
  homepageCategoriesEnabled: false,
  homepageCategoryIds: [],
};

export const getPublicStorefrontSettings = cache(
  async (): Promise<PublicStorefrontSettings> => {
    try {
      const response = await fetch(
        `${getApiInternalUrl()}/api/v1/storefront/settings`,
        {
          next: {
            revalidate: PUBLIC_DATA_REVALIDATE_SECONDS,
            tags: [STOREFRONT_SETTINGS_CACHE_TAG],
          },
        },
      );
      if (!response.ok) {
        console.error("Public storefront settings could not be loaded.");
        return fallbackSettings;
      }

      const result = PublicStorefrontSettingsSchema.safeParse(
        await response.json(),
      );
      if (!result.success) {
        console.error("Public storefront settings failed contract validation.");
        return fallbackSettings;
      }
      return result.data;
    } catch {
      console.error("Public storefront settings could not be loaded.");
      return fallbackSettings;
    }
  },
);
