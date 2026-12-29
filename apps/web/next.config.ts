import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";
import {
  API_V1_BASE_PATH,
  MAX_CATALOG_MEDIA_DERIVATIVE_BYTES,
} from "@lkfashionmart/contracts";
import { getApiInternalUrl } from "./src/lib/api-internal-url.mjs";

const appDirectory = path.dirname(fileURLToPath(import.meta.url));
const monorepoRoot = path.resolve(appDirectory, "../..");

function getReleaseBuildId(): string {
  const configured =
    process.env.RELEASE_COMMIT_SHA?.trim() || process.env.GITHUB_SHA?.trim();
  const commit =
    configured ||
    execFileSync("git", ["-C", monorepoRoot, "rev-parse", "HEAD"], {
      encoding: "utf8",
    }).trim();
  if (!/^[0-9a-f]{40}$/i.test(commit)) {
    throw new Error("RELEASE_COMMIT_SHA must be a full Git commit SHA.");
  }
  return commit.toLowerCase();
}

const apiUrl = getApiInternalUrl();
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
  // Streamed pages must not be buffered by a reverse proxy such as Nginx.
  { key: "X-Accel-Buffering", value: "no" },
  ...(process.env.NODE_ENV === "production"
    ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }]
    : []),
];

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  output: "standalone",
  outputFileTracingRoot: monorepoRoot,
  generateBuildId: async () => getReleaseBuildId(),
  transpilePackages: ["@lkfashionmart/contracts"],
  images: {
    localPatterns: [
      {
        pathname: `${API_V1_BASE_PATH}/catalog/media/*/*/*.webp`,
        search: "",
      },
      {
        pathname: `${API_V1_BASE_PATH}/storefront/banner-assets/*/*.webp`,
        search: "",
      },
    ],
    maximumResponseBody: MAX_CATALOG_MEDIA_DERIVATIVE_BYTES,
    // Optimised sources are content-addressed (the SHA-256 is in the
    // URL), so a resized variant can never go stale for its URL.
    minimumCacheTTL: 31536000,
  },
  async headers() {
    // Private/transactional routes: header-level noindex as a second
    // line of defence beside page metadata. /orders stays crawlable
    // (not in robots.txt) so indexed order URLs can be recrawled and
    // dropped; the others are also disallowed in robots.txt.
    const noindex = [{ key: "X-Robots-Tag", value: "noindex, nofollow" }];
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/admin/:path*", headers: noindex },
      { source: "/account/:path*", headers: noindex },
      { source: "/cart", headers: noindex },
      { source: "/checkout/:path*", headers: noindex },
      { source: "/orders/:path*", headers: noindex },
      { source: "/track-order", headers: noindex },
      { source: "/reviews/:path*", headers: noindex },
      // Machine feeds/health are for Merchant/Meta/monitoring fetchers,
      // not search results. Media under /api stays indexable for Images.
      { source: "/api/v1/storefront/feeds/:path*", headers: noindex },
    ];
  },
  async redirects() {
    return [
      {
        source: "/kids",
        destination: "/shop/categories/kids",
        permanent: true,
      },
      // Duplicate-category cleanup (migration 0100): "Pants" was a synonym
      // layer above Trousers and is deactivated; keep its old URL working.
      {
        source: "/shop/categories/pants",
        destination: "/shop/categories/trousers",
        permanent: true,
      },
      // The subcategory is named "Full-Zip Jacket" after its products;
      // accept the matching slug spelling as an alias of the canonical one.
      {
        source: "/shop/categories/full-zip-jacket",
        destination: "/shop/categories/full-zipper-jacket",
        permanent: true,
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${apiUrl}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
