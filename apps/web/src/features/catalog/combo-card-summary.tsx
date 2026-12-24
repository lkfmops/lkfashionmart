import type { CatalogComboSummary } from "@lkfashionmart/contracts";
import { Badge } from "@/components/ui/badge";

/**
 * The badge on a combo card. The product title already names the set, so no
 * variant detail line is repeated under the badge.
 */
export function ComboCardSummary({
  summary,
}: {
  summary: CatalogComboSummary | null;
}) {
  return (
    <Badge className="mt-2" variant="outline">
      {summary ? `Combo of ${summary.itemCount}` : "Combo"}
    </Badge>
  );
}
