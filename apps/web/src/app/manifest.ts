import type { MetadataRoute } from "next";
import { getPublicStorefrontSettings } from "@/features/storefront/storefront-settings";

export const dynamic = "force-dynamic";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const settings = await getPublicStorefrontSettings();
  const characters = Array.from(settings.siteName);
  const truncated = characters.slice(0, 12).join("");
  // Prefer ending on a whole word when the name has to be cut.
  const shortName = (
    characters.length > 12 && characters[12] !== " "
      ? truncated.replace(/\s+\S*$/, "")
      : truncated
  ).trimEnd();

  return {
    id: "/",
    name: settings.siteName,
    short_name: shortName || settings.siteName,
    description:
      settings.seoDescription ?? `Browse products from ${settings.siteName}.`,
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: settings.backgroundColor,
    theme_color: settings.brandColor,
    prefer_related_applications: false,
    icons: [192, 512].map((dimension) => ({
      src: `/icon/${dimension}`,
      sizes: `${dimension}x${dimension}`,
      type: "image/png",
      purpose: "any",
    })),
  };
}
