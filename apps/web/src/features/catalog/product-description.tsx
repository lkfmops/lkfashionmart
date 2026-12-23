import {
  productDescriptionExtensions,
  type ProductDescriptionDocument,
} from "@lkfashionmart/contracts/product-description";
import { renderToReactElement } from "@tiptap/static-renderer/pm/react";

/**
 * Renders a saved description with Tiptap's static renderer
 * (https://tiptap.dev/docs/editor/api/utilities/static-renderer): React
 * elements built from the description schema, with no editor and no HTML
 * string.
 */
export function ProductDescription({
  document,
}: {
  document: ProductDescriptionDocument;
}) {
  return (
    <div className="mt-3 space-y-3 leading-7 text-secondary-foreground [&_h3]:pt-2 [&_h3]:text-base [&_h3]:font-semibold [&_h3]:text-foreground [&_li]:my-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_strong]:font-semibold [&_strong]:text-foreground [&_ul]:list-disc [&_ul]:pl-5">
      {renderToReactElement({
        extensions: productDescriptionExtensions,
        content: document,
      })}
    </div>
  );
}
