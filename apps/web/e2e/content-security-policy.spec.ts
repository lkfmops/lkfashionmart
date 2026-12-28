import { expect, test } from "@playwright/test";

import {
  buildContentSecurityPolicy,
  parseExtraSources,
} from "../src/lib/content-security-policy";

function directives(policy: string) {
  return new Map(
    policy.split("; ").map((directive) => {
      const [name, ...sources] = directive.split(" ");
      return [name, sources] as const;
    }),
  );
}

const production = {
  nonce: "test-nonce",
  isDevelopment: false,
  allowInlineStyleAttributes: false,
};

test("extra CSP sources accept exact https origins only", () => {
  expect(
    parseExtraSources(
      " https://Events.Example.com, https://gw.example.net:8443  https://events.example.com ",
    ),
  ).toEqual(["https://events.example.com", "https://gw.example.net:8443"]);
  expect(
    parseExtraSources(
      [
        "https://*.example.com",
        "*",
        "https:",
        "http://example.com",
        "https://example.com/path",
        "https://example.com/",
        "'unsafe-eval'",
        "'unsafe-inline'",
        "data:",
        "https://user@example.com",
        "https://localhost",
      ].join(" "),
    ),
  ).toEqual([]);
  expect(parseExtraSources(undefined)).toEqual([]);
});

test("production storefront policy keeps scripts nonce-gated without eval", () => {
  const policy = directives(
    buildContentSecurityPolicy({ ...production, hasStorefrontGtm: true }),
  );
  const scripts = policy.get("script-src") ?? [];
  expect(scripts).toEqual(["'self'", "'nonce-test-nonce'", "'strict-dynamic'"]);
  const scriptElements = policy.get("script-src-elem") ?? [];
  expect(scriptElements).toContain("https://*.googletagmanager.com");
  expect(scriptElements).toContain("https://*.clarity.ms");
  for (const source of [...scripts, ...scriptElements]) {
    expect(source).not.toMatch(/unsafe-(eval|inline)|jsdelivr|unpkg/);
  }
  expect(policy.get("style-src")).not.toContain("'unsafe-inline'");
  expect(policy.has("style-src-attr")).toBe(false);
  expect(policy.get("object-src")).toEqual(["'none'"]);
  expect(policy.get("frame-ancestors")).toEqual(["'none'"]);
  expect(policy.has("upgrade-insecure-requests")).toBe(true);
});

test("tracking hosts and extra origins apply only with the store's GTM", () => {
  const extras = {
    extraConnectSources: ["https://events.example.com"],
    extraScriptSources: ["https://tags.example.com"],
  };
  const withGtm = directives(
    buildContentSecurityPolicy({
      ...production,
      hasStorefrontGtm: true,
      ...extras,
    }),
  );
  expect(withGtm.get("connect-src")).toContain("https://events.example.com");
  expect(withGtm.get("script-src-elem")).toContain("https://tags.example.com");
  expect(withGtm.get("img-src")).not.toContain("https://events.example.com");

  const withoutGtm = directives(
    buildContentSecurityPolicy({
      ...production,
      hasStorefrontGtm: false,
      ...extras,
    }),
  );
  expect(withoutGtm.get("script-src-elem")).toEqual([
    "'self'",
    "'nonce-test-nonce'",
  ]);
  expect(withoutGtm.get("connect-src")).toEqual(["'self'"]);
  expect(withoutGtm.get("img-src")).toEqual(["'self'", "blob:", "data:"]);
});

test("only catalog pages relax style attributes, and development allows eval", () => {
  const catalog = directives(
    buildContentSecurityPolicy({
      ...production,
      hasStorefrontGtm: true,
      allowInlineStyleAttributes: true,
    }),
  );
  expect(catalog.get("style-src-attr")).toEqual(["'unsafe-inline'"]);
  expect(catalog.get("style-src")).not.toContain("'unsafe-inline'");

  const development = directives(
    buildContentSecurityPolicy({
      ...production,
      isDevelopment: true,
      hasStorefrontGtm: false,
    }),
  );
  expect(development.get("script-src")).toContain("'unsafe-eval'");
  expect(development.has("upgrade-insecure-requests")).toBe(false);
});

test("no production variant allows unsafe-eval, whatever the page flags", () => {
  // GTM custom JavaScript variables need eval; the storefront CSP must
  // never grant it in production, so event fields are sent precomputed.
  for (const hasStorefrontGtm of [true, false]) {
    for (const allowInlineStyleAttributes of [true, false]) {
      const policy = buildContentSecurityPolicy({
        ...production,
        hasStorefrontGtm,
        allowInlineStyleAttributes,
        extraConnectSources: parseExtraSources("'unsafe-eval'"),
        extraScriptSources: parseExtraSources("'unsafe-eval'"),
      });
      expect(policy).not.toContain("'unsafe-eval'");
      const scripts = directives(policy).get("script-src") ?? [];
      expect(scripts).not.toContain("'unsafe-eval'");
      expect(scripts).not.toContain("'unsafe-inline'");
    }
  }
});
