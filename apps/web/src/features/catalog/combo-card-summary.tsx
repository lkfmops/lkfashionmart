import type { CatalogComboSummary } from "@lkfashionmart/contracts";
import { Badge } from "@/components/ui/badge";

/**
 * Floating badge on a combo card image. The product title already names the
 * set, so no variant detail line is repeated in the card body.
 */
export function ComboCardSummary({
  summary,
}: {
  summary: CatalogComboSummary | null;
}) {
  return (
    <Badge
      className="absolute left-2 top-2 bg-background/90 shadow-sm backdrop-blur-sm sm:left-3 sm:top-3"
      data-combo-badge
      variant="outline"
    >
      {summary ? `Combo of ${summary.itemCount}` : "Combo"}
    </Badge>
  );
}
