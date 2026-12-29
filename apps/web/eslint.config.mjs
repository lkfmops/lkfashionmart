import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Next's metadata renderer throws on unsupported OpenGraph types
      // (for example "product"); casting a literal past its type check
      // once broke every product page. Use a supported type value
      // directly instead of asserting one.
      "no-restricted-syntax": [
        "error",
        {
          selector:
            'Property[key.name="type"] > TSAsExpression[typeAnnotation.type="TSLiteralType"]',
          message:
            "Do not cast a literal `type` value; use a value the framework type allows (unsupported OpenGraph types throw at render).",
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    ".next-e2e/**",
    ".next-e2e-integration/**",
    // Other local build directories (see .gitignore: apps/web/.next-*/).
    ".next-*/**",
    "test-results/**",
    "playwright-report/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
