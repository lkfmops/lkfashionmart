import { z } from "zod";
import { CatalogProductFilterOptionsSchema } from "@lkfashionmart/contracts";
import { getRedisClient } from "../platform/redis/redis-client.js";

const FILTER_OPTIONS_TTL_SECONDS = 15;
const CategoryFilterOptionsSchema = CatalogProductFilterOptionsSchema.pick({
  colors: true,
  sizes: true,
  colorFacets: true,
  sizeFacets: true,
  availability: true,
  priceRange: true,
  audiences: true,
  productTypes: true,
});
const PublishedFilterOptionsCacheSchema = z.strictObject({
  options: CatalogProductFilterOptionsSchema,
  categories: z.record(z.string(), CategoryFilterOptionsSchema),
});
export type PublishedFilterOptionsCache = z.infer<
  typeof PublishedFilterOptionsCacheSchema
>;

function cacheKey(): string {
  const prefix =
    process.env.CATALOG_CACHE_KEY_PREFIX ?? "lkfashionmart:catalog:";
  return `${prefix}published-product-filters:v6`;
}

export async function readPublishedFilterOptionsCache(): Promise<
  PublishedFilterOptionsCache | undefined
> {
  try {
    const cached = await getRedisClient().get(cacheKey());
    if (!cached) return undefined;
    const parsed = PublishedFilterOptionsCacheSchema.safeParse(
      JSON.parse(cached),
    );
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

export async function writePublishedFilterOptionsCache(
  options: PublishedFilterOptionsCache,
): Promise<void> {
  try {
    await getRedisClient().set(
      cacheKey(),
      JSON.stringify(options),
      "EX",
      FILTER_OPTIONS_TTL_SECONDS,
    );
  } catch {
    // Public browsing should keep working when this optional cache is down.
  }
}

export async function invalidatePublishedFilterOptionsCache(): Promise<void> {
  try {
    await getRedisClient().del(cacheKey());
  } catch {
    // The short TTL bounds staleness if Redis is temporarily unavailable.
  }
}

export function getPublishedFilterOptionsCacheKey(): string {
  return cacheKey();
}
