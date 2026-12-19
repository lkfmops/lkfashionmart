/**
 * The storefront and admin Content Security Policy.
 *
 * Third-party hosts are allowed only on storefront pages that load the store's
 * own GTM container. Each group is limited to what the approved tag set
 * (GTM, GA4, Meta Pixel, Stape server container, Microsoft Clarity) needs.
 * Anything else must be an exact, verified https origin passed through
 * CSP_EXTRA_CONNECT_SOURCES or CSP_EXTRA_SCRIPT_SOURCES; wildcards are refused.
 */
const trackingHosts = {
  googleTag: "https://googletagmanager.com https://*.googletagmanager.com",
  google: "https://google.com https://*.google.com",
  analytics: "https://google-analytics.com https://*.google-analytics.com",
  googleStatic: "https://gstatic.com https://*.gstatic.com",
  meta: "https://facebook.com https://*.facebook.com https://facebook.net https://*.facebook.net https://fbcdn.net https://*.fbcdn.net",
  stape: "https://in.stape.io https://*.in.stape.io",
  // https://learn.microsoft.com/en-us/clarity/setup-and-installation/clarity-csp
  clarity: "https://*.clarity.ms https://c.bing.com",
};

const exactHttpsOrigin =
  /^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}(?::\d{1,5})?$/;

/**
 * Parses a space- or comma-separated list of exact https origins. Entries
 * with wildcards, paths, other schemes or keywords are dropped.
 */
export function parseExtraSources(value: string | undefined): string[] {
  if (!value) return [];
  return [
    ...new Set(
      value
        .split(/[\s,]+/)
        .map((entry) => entry.trim().toLowerCase())
        .filter((entry) => exactHttpsOrigin.test(entry)),
    ),
  ];
}

export type ContentSecurityPolicyOptions = {
  nonce: string;
  isDevelopment: boolean;
  /** Storefront page served with the store's GTM container. */
  hasStorefrontGtm: boolean;
  /** Catalog pages whose Base UI price slider positions itself inline. */
  allowInlineStyleAttributes: boolean;
  extraConnectSources?: readonly string[];
  extraScriptSources?: readonly string[];
};

export function buildContentSecurityPolicy({
  nonce,
  isDevelopment,
  hasStorefrontGtm,
  allowInlineStyleAttributes,
  extraConnectSources = [],
  extraScriptSources = [],
}: ContentSecurityPolicyOptions): string {
  const storefrontOnly = (...groups: string[]) => {
    const sources = groups.filter(Boolean).join(" ");
    return hasStorefrontGtm && sources ? ` ${sources}` : "";
  };
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${
      isDevelopment ? " 'unsafe-eval'" : ""
    }`,
    `script-src-elem 'self' 'nonce-${nonce}'${storefrontOnly(
      trackingHosts.googleTag,
      trackingHosts.google,
      trackingHosts.analytics,
      trackingHosts.googleStatic,
      trackingHosts.meta,
      trackingHosts.stape,
      trackingHosts.clarity,
      ...extraScriptSources,
    )}`,
    `style-src 'self' ${
      isDevelopment ? "'unsafe-inline'" : `'nonce-${nonce}'`
    }${storefrontOnly(
      trackingHosts.googleTag,
      trackingHosts.google,
      "https://fonts.googleapis.com",
    )}`,
    // Base UI sliders position their thumbs and track with style attributes.
    // Keep inline style elements nonce-gated through style-src above.
    ...(allowInlineStyleAttributes ? ["style-src-attr 'unsafe-inline'"] : []),
    `img-src 'self' blob: data:${storefrontOnly(
      trackingHosts.googleTag,
      trackingHosts.analytics,
      trackingHosts.google,
      trackingHosts.googleStatic,
      trackingHosts.stape,
      trackingHosts.meta,
      trackingHosts.clarity,
    )}`,
    `connect-src 'self'${storefrontOnly(
      trackingHosts.googleTag,
      trackingHosts.analytics,
      trackingHosts.google,
      trackingHosts.stape,
      trackingHosts.meta,
      trackingHosts.clarity,
      ...extraConnectSources,
    )}`,
    `font-src 'self'${storefrontOnly(trackingHosts.googleStatic, "data:")}`,
    `frame-src 'self'${storefrontOnly(
      trackingHosts.googleTag,
      trackingHosts.google,
      trackingHosts.stape,
    )}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isDevelopment ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}
