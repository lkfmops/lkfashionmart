import { BANGLADESH_LOCATION_SEARCH_NAMES } from "./location-search-names.js";

/** Romanized names for a location id; empty when none are known. */
export function getLocationSearchNames(id: string): readonly string[] {
  return BANGLADESH_LOCATION_SEARCH_NAMES[id] ?? [];
}

/** The romanized name shown beside a location's Bangla name, if known. */
export function getLocationEnglishName(id: string): string | undefined {
  return BANGLADESH_LOCATION_SEARCH_NAMES[id]?.[0];
}

/**
 * Lower-cases and removes everything except letters, digits and combining
 * marks (Bangla vowel signs are marks), so "Cox's Bazar", "coxs bazar" and
 * "COXSBAZAR" compare equal.
 */
export function normalizeLocationSearch(text: string): string {
  return text
    .normalize("NFKC")
    .toLocaleLowerCase("en-US")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, "");
}

/**
 * A rough consonant skeleton of a romanized name for tolerant matching of
 * common spelling variants: vowels, h, w and y are dropped, f/ph match p,
 * v matches b, z matches j and doubled letters collapse. "Jessore" and
 * "Jashore", "Comilla" and "Cumilla", "Kishorganj" and "Kishoreganj" match.
 */
function romanSkeleton(normalized: string): string {
  return normalized
    .replace(/[^a-z]/g, "")
    .replace(/[aeiouhwy]/g, "")
    .replace(/f/g, "p")
    .replace(/v/g, "b")
    .replace(/z/g, "j")
    .replace(/q/g, "k")
    .replace(/(.)\1+/g, "$1");
}

const MIN_SKELETON_QUERY_LENGTH = 3;

/**
 * Whether a typed query matches a location, given its Bangla name and
 * romanized names. An empty query matches everything.
 */
export function locationMatchesSearch(
  query: string,
  terms: readonly string[],
): boolean {
  const normalizedQuery = normalizeLocationSearch(query);
  if (!normalizedQuery) return true;
  const normalizedTerms = terms.map(normalizeLocationSearch);
  if (normalizedTerms.some((term) => term.includes(normalizedQuery))) {
    return true;
  }
  const querySkeleton = romanSkeleton(normalizedQuery);
  if (
    querySkeleton.length < MIN_SKELETON_QUERY_LENGTH ||
    // Only romanized queries use the skeleton.
    /[^a-z0-9]/.test(normalizedQuery)
  ) {
    return false;
  }
  return normalizedTerms.some((term) =>
    romanSkeleton(term).includes(querySkeleton),
  );
}
