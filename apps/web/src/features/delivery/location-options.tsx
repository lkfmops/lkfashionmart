import {
  getLocationEnglishName,
  getLocationSearchNames,
  locationMatchesSearch,
  type BangladeshGeographyLocation,
} from "@lkfashionmart/contracts";
import type { SearchableSelectOption } from "@/components/searchable-select";

/**
 * Options for a district or upazila select. The Bangla name stays the label
 * (and what orders store); the official romanized name is searchable, and is
 * shown beside district names so English-reading shoppers can confirm.
 */
export function locationSelectOptions(
  locations: readonly Pick<
    BangladeshGeographyLocation,
    "id" | "level" | "name"
  >[],
): SearchableSelectOption[] {
  return locations.map((location) => {
    const englishName =
      location.level === "district"
        ? getLocationEnglishName(location.id)
        : undefined;
    return {
      value: location.id,
      label: location.name,
      keywords: getLocationSearchNames(location.id),
      ...(englishName
        ? {
            content: (
              <span className="flex min-w-0 items-baseline gap-2">
                <span lang="bn">{location.name}</span>
                <span className="text-muted-foreground" lang="en">
                  {englishName}
                </span>
              </span>
            ),
          }
        : {}),
    };
  });
}

/** Matches Bangla names, official English names and common spellings. */
export function filterLocationOption(
  option: SearchableSelectOption,
  query: string,
): boolean {
  return locationMatchesSearch(query, [
    option.label,
    ...(option.keywords ?? []),
  ]);
}
