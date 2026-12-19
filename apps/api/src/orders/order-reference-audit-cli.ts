import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { asc, eq } from "drizzle-orm";
import { pathaoBooking } from "../delivery/pathao/pathao-schema.js";
import { loadLocalEnvironment } from "../platform/config/local-environment.js";
import { DatabaseModule } from "../platform/database/database.module.js";
import { DatabaseService } from "../platform/database/database.service.js";
import { auditOrderReferences } from "./order-reference-audit.js";
import { customerOrder, orderReferenceCounter } from "./orders-schema.js";

/**
 * Read-only Order reference check: counters against issued references,
 * duplicates, unused ranges, and Pathao merchant ids. Prints references and
 * counts only, never customer details, inside a READ ONLY transaction.
 *
 * Usage: node dist/orders/order-reference-audit-cli.js
 * Exit code 0: consistent; 2: a problem that could cause a collision.
 */
@Module({ imports: [DatabaseModule] })
class OrderReferenceAuditModule {}

async function main(): Promise<void> {
  if (process.argv.length > 2) {
    throw new Error("Usage: order-reference-audit-cli (no arguments)");
  }
  loadLocalEnvironment();
  const app = await NestFactory.createApplicationContext(
    OrderReferenceAuditModule,
    { logger: ["error"] },
  );
  try {
    const database = app.get(DatabaseService);
    const input = await database.db.transaction(
      async (transaction) => ({
        counters: await transaction
          .select()
          .from(orderReferenceCounter)
          .orderBy(asc(orderReferenceCounter.year)),
        references: (
          await transaction
            .select({ reference: customerOrder.reference })
            .from(customerOrder)
        ).map(({ reference }) => reference),
        pathaoBookings: await transaction
          .select({
            merchantOrderId: pathaoBooking.merchantOrderId,
            reference: customerOrder.reference,
          })
          .from(pathaoBooking)
          .innerJoin(
            customerOrder,
            eq(customerOrder.id, pathaoBooking.orderId),
          ),
      }),
      { accessMode: "read only" },
    );
    const report = auditOrderReferences(input);

    console.log(
      "prefix\tcounter_year\tcounter\tissued\thighest\tnext\tunused_ranges",
    );
    for (const year of report.years) {
      console.log(
        [
          `ORD-${year.prefix}`,
          year.counterYear ?? "-",
          year.counter ?? "-",
          year.issued,
          year.highestIssued,
          year.nextReference ?? "-",
          year.unusedRanges.map(({ from, to }) => `${from}-${to}`).join(",") ||
            "-",
        ].join("\t"),
      );
      if (year.aboveCounter.length > 0) {
        console.log(
          `  above counter (would collide): ${year.aboveCounter.join(",")}`,
        );
      }
    }
    console.log(`\nLegacy AA- references: ${report.legacyReferences}`);
    console.log(`Pathao bookings checked: ${input.pathaoBookings.length}`);
    for (const reference of report.duplicateReferences) {
      console.log(`duplicate\t${reference}`);
    }
    for (const reference of report.invalidReferences) {
      console.log(`invalid_format\t${reference}`);
    }
    for (const { merchantOrderId, reference } of report.pathaoMismatches) {
      console.log(`pathao_mismatch\t${merchantOrderId}\t${reference}`);
    }
    console.log(
      report.ok ? "\nResult: consistent" : "\nResult: PROBLEMS FOUND",
    );
    if (!report.ok) process.exitCode = 2;
  } finally {
    await app.close();
  }
}

try {
  await main();
} catch (error) {
  console.error(
    error instanceof Error ? error.message : "Order reference audit failed.",
  );
  process.exitCode = 1;
}
