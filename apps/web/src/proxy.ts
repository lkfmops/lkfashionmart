import { NextResponse, type NextRequest } from "next/server";
import {
  buildContentSecurityPolicy,
  parseExtraSources,
} from "@/lib/content-security-policy";
import { getGtmIdForRequestHost } from "@/lib/gtm-config";

export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const isDevelopment = process.env.NODE_ENV === "development";
  const isAdmin = request.nextUrl.pathname.startsWith("/admin");
  const usesCatalogPriceSlider =
    request.nextUrl.pathname === "/shop" ||
    request.nextUrl.pathname === "/shop/new" ||
    request.nextUrl.pathname.startsWith("/shop/categories/");
  const hasStorefrontGtm =
    !isAdmin && Boolean(getGtmIdForRequestHost(request.headers.get("host")));
  const csp = buildContentSecurityPolicy({
    nonce,
    isDevelopment,
    hasStorefrontGtm,
    allowInlineStyleAttributes: usesCatalogPriceSlider,
    extraConnectSources: parseExtraSources(
      process.env.CSP_EXTRA_CONNECT_SOURCES,
    ),
    extraScriptSources: parseExtraSources(process.env.CSP_EXTRA_SCRIPT_SOURCES),
  });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [
    {
      source: "/((?!api|_next/static|_next/image).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
