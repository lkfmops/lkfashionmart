import { and, eq } from "drizzle-orm";
import type { AuditTransaction } from "../platform/audit/audit.types.js";
import { catalogSlugRedirect } from "./catalog-schema.js";

/**
 * Record a slug rename so the old URL 308-redirects to the current one.
 * Renaming back to a previous slug removes its redirect row (it is the
 * live slug again). A redirect owned by another product/category is
 * left untouched: the live slug wins and the stale row is inert.
 */
export async function recordSlugRedirect(
  transaction: AuditTransaction,
  kind: "product" | "category",
  targetId: string,
  oldSlug: string,
  newSlug: string,
): Promise<void> {
  if (oldSlug === newSlug) return;
  await transaction
    .delete(catalogSlugRedirect)
    .where(
      and(
        eq(catalogSlugRedirect.kind, kind),
        eq(catalogSlugRedirect.oldSlug, newSlug),
      ),
    );
  await transaction
    .insert(catalogSlugRedirect)
    .values({
      kind,
      oldSlug,
      productId: kind === "product" ? targetId : null,
      categoryId: kind === "category" ? targetId : null,
    })
    .onConflictDoNothing({
      target: [catalogSlugRedirect.kind, catalogSlugRedirect.oldSlug],
    });
}
