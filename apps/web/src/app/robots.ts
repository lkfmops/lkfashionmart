import type { MetadataRoute } from "next";
import { getStorefrontOrigin } from "@/lib/storefront-origin";

export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        // Exact transactional routes (no trailing slash: "/checkout/"
        // would not match "/checkout"). /orders/ is deliberately NOT
        // disallowed: an indexed order URL can only drop out once a
        // crawler can fetch it and see its noindex meta/X-Robots-Tag.
        disallow: ["/admin", "/account", "/cart", "/checkout"],
      },
    ],
    sitemap: new URL("/sitemap.xml", getStorefrontOrigin()).toString(),
  };
}
