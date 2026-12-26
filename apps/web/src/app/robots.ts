import type { MetadataRoute } from "next";
import { getStorefrontOrigin } from "@/lib/storefront-origin";

export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        // Transactional/private routes carry no search value; page-level
        // noindex stays as the second line of defence.
        disallow: [
          "/admin/",
          "/account/",
          "/cart",
          "/checkout/",
          "/customer/",
          "/orders/",
          "/reviews/",
        ],
      },
    ],
    sitemap: new URL("/sitemap.xml", getStorefrontOrigin()).toString(),
  };
}
