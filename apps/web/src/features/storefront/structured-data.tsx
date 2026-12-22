/**
 * Renders a JSON-LD data block. The `<` escape matches the product page so
 * catalog or settings text can never break out of the script element.
 */
export function JsonLd({ data }: Readonly<{ data: unknown }>) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(data).replace(/</g, "\\u003c"),
      }}
    />
  );
}
