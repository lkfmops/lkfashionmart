import { generateText, getSchema, type JSONContent } from "@tiptap/core";
import { MarkdownManager } from "@tiptap/markdown";
import { Node } from "@tiptap/pm/model";
import { StarterKit } from "@tiptap/starter-kit";
import { z } from "zod";

/**
 * Product descriptions are edited with Tiptap and stored as its JSON, as
 * Tiptap recommends (https://tiptap.dev/docs/editor/core-concepts/persistence).
 * The editor, the API's validation and the storefront's static renderer all
 * use these extensions, so they agree on what a description may contain:
 * paragraphs, line breaks, level-3 headings, bullet and numbered lists, bold
 * and italic. Links, code, quotes and other nodes are not part of the schema.
 */
export const productDescriptionExtensions = [
  StarterKit.configure({
    heading: { levels: [3] },
    blockquote: false,
    code: false,
    codeBlock: false,
    horizontalRule: false,
    link: false,
    strike: false,
    underline: false,
    // Its empty last paragraph would be saved with every description.
    trailingNode: false,
  }),
];

/** Characters of text, matching the earlier plain-text limit. */
export const PRODUCT_DESCRIPTION_MAX_LENGTH = 5000;
/** Bounds the stored JSON, whose markup can outweigh the text. */
const PRODUCT_DESCRIPTION_MAX_JSON_BYTES = 100_000;

export type ProductDescriptionDocument = JSONContent & { type: "doc" };

const schema = getSchema(productDescriptionExtensions);

/** Plain text of a description, for search, feeds and page metadata. */
export function productDescriptionText(
  document: ProductDescriptionDocument,
): string {
  return generateText(document, productDescriptionExtensions, {
    blockSeparator: "\n",
  })
    .replace(/\n{2,}/g, "\n")
    .trim();
}

/**
 * A Tiptap document accepted only when it fits the description schema. The
 * output is ProseMirror's normalized JSON, so unknown attributes are dropped.
 */
export const ProductDescriptionDocumentSchema = z
  .looseObject({
    type: z.literal("doc"),
    content: z.array(z.unknown()).max(500).optional(),
  })
  .transform((value, context): ProductDescriptionDocument => {
    if (JSON.stringify(value).length > PRODUCT_DESCRIPTION_MAX_JSON_BYTES) {
      context.addIssue({
        code: "custom",
        message: "The description is too large.",
      });
      return z.NEVER;
    }
    let node: Node;
    try {
      node = Node.fromJSON(schema, value);
      node.check();
      // The schema accepts any heading level; the editor only offers level 3.
      node.descendants((child) => {
        if (child.type.name === "heading" && child.attrs.level !== 3) {
          throw new Error("Unsupported heading level.");
        }
      });
    } catch {
      context.addIssue({
        code: "custom",
        message: "The description contains unsupported formatting.",
      });
      return z.NEVER;
    }
    // Plain JSON: ProseMirror builds attrs objects without a prototype.
    const document = JSON.parse(
      JSON.stringify(node.toJSON()),
    ) as ProductDescriptionDocument;
    if (
      productDescriptionText(document).length > PRODUCT_DESCRIPTION_MAX_LENGTH
    ) {
      context.addIssue({
        code: "custom",
        message: `Keep the description under ${PRODUCT_DESCRIPTION_MAX_LENGTH} characters.`,
      });
      return z.NEVER;
    }
    return document;
  });

const markdown = new MarkdownManager({
  extensions: productDescriptionExtensions,
  // Single line breaks in older descriptions are kept as line breaks.
  markedOptions: { gfm: true, breaks: true },
});

/**
 * Converts a description saved as text before the editor existed, which may
 * use Markdown lists and bold, with Tiptap's Markdown parser. Embedded HTML
 * stays literal text on the server. Text the schema cannot hold falls back to
 * one paragraph per line.
 */
export function productDescriptionFromText(
  text: string,
): ProductDescriptionDocument | null {
  if (!text.trim()) return null;
  const parsed = ProductDescriptionDocumentSchema.safeParse(
    markdown.parse(text),
  );
  if (parsed.success) return parsed.data;
  return {
    type: "doc",
    content: text
      .split(/\r?\n/)
      .map((line) =>
        line.trim()
          ? { type: "paragraph", content: [{ type: "text", text: line }] }
          : { type: "paragraph" },
      ),
  };
}
