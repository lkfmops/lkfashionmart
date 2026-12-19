import type { CatalogComboSummary } from "@lkfashionmart/contracts";
import { Badge } from "@/components/ui/badge";

/** Colors named on a card before the rest are counted. */
const NAMED_COLORS = 3;

/**
 * The line under a combo card's badge. Every part comes from the combo's own
 * configuration, so similar sets differ by their real item count, colors and
 * the way shoppers choose items.
 */
export function comboCardDetail(summary: CatalogComboSummary): string {
  const { colors, selectionMode } = summary;
  if (selectionMode === "fixed_combo") {
    if (colors.length === 0) return "One size for the set";
    const named = colors.slice(0, NAMED_COLORS).join(", ");
    const more = colors.length - NAMED_COLORS;
    return more > 0 ? `${named} +${more} more` : named;
  }
  const colorCount = `${colors.length} ${colors.length === 1 ? "color" : "colors"}`;
  if (selectionMode === "mix_colors_one_size") {
    return colors.length > 0
      ? `${colorCount}, one size for all`
      : "Choose colors, one size for all";
  }
  return colors.length > 0
    ? `${colorCount}, mix sizes`
    : "Mix sizes and colors";
}

export function ComboCardSummary({
  summary,
}: {
  summary: CatalogComboSummary | null;
}) {
  if (!summary) {
    return (
      <Badge className="mt-2" variant="outline">
        Combo
      </Badge>
    );
  }
  return (
    <span className="mt-2 flex flex-col items-start gap-1">
      <Badge variant="outline">Combo of {summary.itemCount}</Badge>
      <span
        className="line-clamp-1 text-xs text-muted-foreground"
        data-combo-detail=""
      >
        {comboCardDetail(summary)}
      </span>
    </span>
  );
}
