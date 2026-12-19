import { describe, expect, it } from "vitest";
import {
  PRODUCT_DESCRIPTION_MAX_LENGTH,
  ProductDescriptionDocumentSchema,
  productDescriptionFromText,
  productDescriptionText,
} from "./product-description.js";

const paragraph = (text: string) => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});

describe("product description documents", () => {
  it("accepts the supported formatting and normalizes the JSON", () => {
    const parsed = ProductDescriptionDocumentSchema.parse({
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 3, extra: "dropped" },
          content: [{ type: "text", text: "Details" }],
        },
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [
                {
                  type: "paragraph",
                  content: [
                    { type: "text", text: "Fabric: " },
                    { type: "text", text: "Cotton", marks: [{ type: "bold" }] },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });
    expect(JSON.stringify(parsed)).not.toContain("dropped");
    // Plain objects, so React can pass the document to client components.
    expect(Object.getPrototypeOf(parsed.content?.[0]?.attrs)).toBe(
      Object.prototype,
    );
    expect(productDescriptionText(parsed)).toBe("Details\nFabric: Cotton");
  });

  it.each([
    [
      "links",
      {
        type: "text",
        text: "x",
        marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }],
      },
    ],
    [
      "unknown nodes",
      { type: "image", attrs: { src: "https://example.com/x.png" } },
    ],
  ])("rejects %s", (_name, inline) => {
    expect(
      ProductDescriptionDocumentSchema.safeParse({
        type: "doc",
        content: [{ type: "paragraph", content: [inline] }],
      }).success,
    ).toBe(false);
  });

  it("rejects headings other than level 3, other roots and long text", () => {
    expect(
      ProductDescriptionDocumentSchema.safeParse({
        type: "doc",
        content: [
          {
            type: "heading",
            attrs: { level: 1 },
            content: [{ type: "text", text: "Big" }],
          },
        ],
      }).success,
    ).toBe(false);
    expect(
      ProductDescriptionDocumentSchema.safeParse(paragraph("x")).success,
    ).toBe(false);
    expect(
      ProductDescriptionDocumentSchema.safeParse({
        type: "doc",
        content: [paragraph("a".repeat(PRODUCT_DESCRIPTION_MAX_LENGTH + 1))],
      }).success,
    ).toBe(false);
  });

  it("converts descriptions saved as text with Tiptap's Markdown parser", () => {
    const document = productDescriptionFromText(
      "A three-piece combo.\nSecond line.\n\n**Product Details**\n- Fabric: **Cotton**\n- Sizes: M, L\n\n<b>literal</b>",
    );
    expect(document?.content?.map((node) => node.type)).toEqual([
      "paragraph",
      "paragraph",
      "bulletList",
      "paragraph",
    ]);
    expect(document?.content?.[0]?.content?.[1]).toEqual({ type: "hardBreak" });
    expect(productDescriptionText(document!)).toBe(
      "A three-piece combo.\nSecond line.\nProduct Details\nFabric: Cotton\nSizes: M, L\n<b>literal</b>",
    );
    expect(productDescriptionFromText("  \n ")).toBeNull();
  });
});
