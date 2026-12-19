import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { CatalogMediaDerivativesSchema } from "@lkfashionmart/contracts";
import { asc, eq } from "drizzle-orm";
import { loadLocalEnvironment } from "../../platform/config/local-environment.js";
import { DatabaseModule } from "../../platform/database/database.module.js";
import { DatabaseService } from "../../platform/database/database.service.js";
import { StorageModule } from "../../platform/storage/storage.module.js";
import { R2Storage } from "../../platform/storage/r2-storage.js";
import { catalogProduct, catalogProductMedia } from "../catalog-schema.js";
import {
  classifyDerivative,
  type DerivativeIntegrity,
} from "./catalog-media-integrity.js";
import { derivativeObjectKey } from "./catalog-media.service.js";

/**
 * Read-only check that every ready catalog image's derivatives exist in
 * object storage with the size and content-sha256 metadata the API requires.
 * Prints one tab-separated line per problem and a summary; changes nothing.
 *
 * Usage: node dist/catalog/media/catalog-media-verify.js [--all]
 *   --all  also list derivatives that are ok
 */
@Module({ imports: [DatabaseModule, StorageModule] })
class CatalogMediaVerifyModule {}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const showAll = args[0] === "--all";
  if (args.length > (showAll ? 1 : 0)) {
    throw new Error("Usage: catalog-media-verify [--all]");
  }
  loadLocalEnvironment();
  const app = await NestFactory.createApplicationContext(
    CatalogMediaVerifyModule,
    { logger: ["error"] },
  );
  const counts = new Map<DerivativeIntegrity | "invalid_manifest", number>();
  const count = (status: DerivativeIntegrity | "invalid_manifest") =>
    counts.set(status, (counts.get(status) ?? 0) + 1);
  try {
    const database = app.get(DatabaseService);
    const storage = app.get(R2Storage);
    const rows = await database.db
      .select({
        mediaId: catalogProductMedia.id,
        derivatives: catalogProductMedia.derivatives,
        slug: catalogProduct.slug,
        isPublished: catalogProduct.isPublished,
      })
      .from(catalogProductMedia)
      .innerJoin(
        catalogProduct,
        eq(catalogProduct.id, catalogProductMedia.productId),
      )
      .where(eq(catalogProductMedia.status, "ready"))
      .orderBy(asc(catalogProduct.slug), asc(catalogProductMedia.sortOrder));

    console.log("status\tproduct\tpublished\tmedia_id\trendition\tobject_key");
    for (const row of rows) {
      const parsed = CatalogMediaDerivativesSchema.safeParse(row.derivatives);
      if (!parsed.success) {
        count("invalid_manifest");
        console.log(
          `invalid_manifest\t${row.slug}\t${row.isPublished}\t${row.mediaId}\t-\t-`,
        );
        continue;
      }
      for (const derivative of parsed.data) {
        const key = derivativeObjectKey(row.mediaId, derivative.sha256);
        const status = classifyDerivative(
          derivative,
          await storage.inspectObject(key),
        );
        count(status);
        if (showAll || status !== "ok") {
          console.log(
            `${status}\t${row.slug}\t${row.isPublished}\t${row.mediaId}\t${derivative.rendition}\t${key}`,
          );
        }
      }
    }
  } finally {
    await app.close();
  }

  console.log(
    `\nSummary: ${[...counts].map(([status, n]) => `${status}=${n}`).join(" ") || "no ready media"}`,
  );
  const problems = [...counts].some(([status]) => status !== "ok");
  if (problems) process.exitCode = 2;
}

try {
  await main();
} catch (error) {
  console.error(
    error instanceof Error ? error.message : "Media verification failed.",
  );
  process.exitCode = 1;
}
