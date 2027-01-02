import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { runtimeTableGrants } from "./grant-runtime-privileges.js";

/**
 * Regression guard for the production deploy failure where a new table
 * (catalog.bulk_batch) was missing from the runtime grant policy and
 * migrations aborted. The policy must list exactly the relations in the
 * latest Drizzle snapshot: every new table needs a grant entry, and stale
 * entries for dropped tables must be removed.
 */
describe("runtime table grant policy", () => {
  it("matches every relation in the latest Drizzle snapshot", () => {
    const drizzleDir = join(
      dirname(fileURLToPath(import.meta.url)),
      "../../../drizzle",
    );
    const journal = JSON.parse(
      readFileSync(join(drizzleDir, "meta/_journal.json"), "utf8"),
    ) as { entries: Array<{ idx: number; tag: string }> };
    const latest = [...journal.entries].sort((a, b) => b.idx - a.idx)[0];
    if (!latest) throw new Error("Drizzle journal has no entries.");
    const snapshotName = `${String(latest.idx).padStart(4, "0")}_snapshot.json`;
    const snapshot = JSON.parse(
      readFileSync(join(drizzleDir, "meta", snapshotName), "utf8"),
    ) as {
      tables: Record<string, unknown>;
      sequences?: Record<string, unknown>;
      views?: Record<string, unknown>;
    };

    const relations = new Set([
      ...Object.keys(snapshot.tables),
      ...Object.keys(snapshot.sequences ?? {}),
      ...Object.keys(snapshot.views ?? {}),
    ]);
    const granted = new Set(
      runtimeTableGrants.map(([schema, table]) => `${schema}.${table}`),
    );

    const unlisted = [...relations].filter(
      (relation) => !granted.has(relation),
    );
    const missing = [...granted].filter((relation) => !relations.has(relation));
    expect(
      unlisted,
      `Add these relations to runtimeTableGrants: ${unlisted.join(", ")}`,
    ).toEqual([]);
    expect(
      missing,
      `Remove stale runtimeTableGrants entries: ${missing.join(", ")}`,
    ).toEqual([]);
  });

  it("grants bulk_batch select/insert/update and never delete", () => {
    const entry = runtimeTableGrants.find(
      ([schema, table]) => schema === "catalog" && table === "bulk_batch",
    );
    expect(entry?.[2]).toEqual(["SELECT", "INSERT", "UPDATE"]);
  });
});
