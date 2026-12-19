import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { sql } from "drizzle-orm";
import { DashboardService } from "../src/dashboard/dashboard.service.js";
import { auditEvent } from "../src/platform/audit/audit-schema.js";
import { DatabaseService } from "../src/platform/database/database.service.js";

describe("dashboard financial integrity", () => {
  it("runs the documented aggregate preflight queries in a read-only transaction", async () => {
    const database = new DatabaseService();
    const document = await readFile(
      new URL(
        "../../../docs/architecture/dashboard-integrity-audit.md",
        import.meta.url,
      ),
      "utf8",
    );
    const queries = [
      ...document.matchAll(/```sql\r?\n([\s\S]*?)\r?\n```/g),
    ].map((match) => match[1]!);
    expect(queries).toHaveLength(5);
    await database.db.transaction(async (transaction) => {
      await transaction.execute(sql`SET TRANSACTION READ ONLY`);
      for (const query of queries) {
        const result = await transaction.execute(sql.raw(query));
        expect(result.rows).toHaveLength(1);
      }
    });
  });

  it("uses Bangladesh calendar boundaries for each reporting range", async () => {
    const database = new DatabaseService();
    const dashboard = new DashboardService(database);
    const midnight = sql`(now() AT TIME ZONE 'Asia/Dhaka')::date::timestamp AT TIME ZONE 'Asia/Dhaka'`;
    const event = (occurredAt: typeof midnight, amount: number) => ({
      actorType: "service" as const,
      eventType: "commerce.cod_collection_reconciled",
      subjectType: "order",
      subjectId: randomUUID(),
      occurredAt,
      metadata: {
        collectedAmountBdt: amount,
        previousCollectedAmountBdt: null,
      },
    });
    await database.db
      .insert(auditEvent)
      .values([
        event(sql`${midnight} - interval '6 days'`, 5),
        event(sql`${midnight} - interval '6 days 1 microsecond'`, 7),
        event(sql`${midnight} - interval '29 days'`, 11),
        event(sql`${midnight} - interval '29 days 1 microsecond'`, 13),
        event(sql`${midnight} - interval '89 days'`, 17),
        event(sql`${midnight} - interval '89 days 1 microsecond'`, 19),
        event(sql`${midnight} + interval '1 day'`, 23),
      ]);

    const sevenDays = await dashboard.getOverview("7d");
    const thirtyDays = await dashboard.getOverview("30d");
    const ninetyDays = await dashboard.getOverview("90d");
    expect(sevenDays.summary.codReconciledBdt).toBe(5);
    expect(thirtyDays.summary.codReconciledBdt).toBe(23);
    expect(ninetyDays.summary.codReconciledBdt).toBe(53);
    expect(sevenDays.daily[0]?.codReconciledBdt).toBe(5);
    expect(sevenDays.daily).toHaveLength(7);
    expect(thirtyDays.daily).toHaveLength(30);
    expect(ninetyDays.daily).toHaveLength(90);
  });

  it("includes COD corrections and refuses to silently ignore malformed reconciliation records", async () => {
    const database = new DatabaseService();
    const dashboard = new DashboardService(database);
    const orderId = randomUUID();
    const before = await dashboard.getOverview("7d");

    await database.db.insert(auditEvent).values([
      {
        actorType: "service",
        eventType: "commerce.cod_collection_reconciled",
        subjectType: "order",
        subjectId: orderId,
        metadata: { collectedAmountBdt: 250, previousCollectedAmountBdt: null },
      },
      {
        actorType: "service",
        eventType: "commerce.cod_collection_reconciled",
        subjectType: "order",
        subjectId: orderId,
        metadata: { collectedAmountBdt: 100, previousCollectedAmountBdt: 250 },
      },
    ]);

    const corrected = await dashboard.getOverview("7d");
    expect(corrected.summary.codReconciledBdt).toBe(
      before.summary.codReconciledBdt + 100,
    );
    expect(corrected.summary.reconciliationChanges).toBe(
      before.summary.reconciliationChanges + 2,
    );

    await database.db.insert(auditEvent).values({
      actorType: "service",
      eventType: "commerce.cod_collection_reconciled",
      subjectType: "order",
      subjectId: orderId,
      occurredAt: sql`clock_timestamp() - interval '10 days'`,
      metadata: { collectedAmountBdt: 90 },
    });
    await expect(dashboard.getOverview("7d")).resolves.toBeDefined();
    await expect(dashboard.getOverview("30d")).rejects.toMatchObject({
      status: 503,
    });

    await database.db.insert(auditEvent).values({
      actorType: "service",
      eventType: "commerce.cod_collection_reconciled",
      subjectType: "order",
      subjectId: orderId,
      metadata: {
        collectedAmountBdt: "invalid",
        previousCollectedAmountBdt: 100,
      },
    });

    await expect(dashboard.getOverview("7d")).rejects.toMatchObject({
      status: 503,
    });
  });
});
