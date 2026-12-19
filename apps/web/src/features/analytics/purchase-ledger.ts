/**
 * Remembers which orders this browser has already reported as a purchase, so
 * returning to checkout, reloading, pressing Back or recovering the same order
 * again does not push a second `purchase` event.
 *
 * Records are kept in localStorage (shared by this site's tabs and kept across
 * visits) and sessionStorage, and in memory for the current page. This is a
 * best-effort browser guard, not exactly-once delivery: with storage blocked
 * a reload can report the order again, and two tabs finishing the same order
 * at the same instant can both report it. Every `purchase` carries the order
 * id as `event_id` and the order reference as `transaction_id`, so Meta and
 * GA4 can deduplicate what still gets through.
 */
const STORAGE_KEY = "lkfashionmart.analytics.purchases";
const MAX_RECORDS = 50;
const MAX_AGE_MS = 90 * 24 * 60 * 60 * 1000;

type PurchaseRecords = Record<string, number>;

const reportedThisPage = new Set<string>();

function storages(): Storage[] {
  const available: Storage[] = [];
  for (const name of ["localStorage", "sessionStorage"] as const) {
    try {
      const storage = window[name];
      if (storage) available.push(storage);
    } catch {
      // Access can throw when storage is blocked.
    }
  }
  return available;
}

function readRecords(storage: Storage): PurchaseRecords {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(STORAGE_KEY) ?? "{}");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    return Object.fromEntries(
      Object.entries(parsed).filter(
        (entry): entry is [string, number] =>
          typeof entry[1] === "number" && Number.isFinite(entry[1]),
      ),
    );
  } catch {
    return {};
  }
}

function writeRecord(storage: Storage, orderId: string, now: number): void {
  try {
    const records = readRecords(storage);
    records[orderId] = now;
    const kept = Object.entries(records)
      .filter(([, reportedAt]) => now - reportedAt < MAX_AGE_MS)
      .sort(([, left], [, right]) => right - left)
      .slice(0, MAX_RECORDS);
    storage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(kept)));
  } catch {
    // A full or blocked store only weakens the guard.
  }
}

/**
 * Returns true exactly when this browser has not reported the order yet, and
 * records it as reported. Call immediately before pushing `purchase`.
 */
export function claimPurchaseReport(orderId: string): boolean {
  if (typeof window === "undefined") return false;
  if (reportedThisPage.has(orderId)) return false;
  reportedThisPage.add(orderId);
  const available = storages();
  if (available.some((storage) => orderId in readRecords(storage))) {
    return false;
  }
  const now = Date.now();
  for (const storage of available) writeRecord(storage, orderId, now);
  return true;
}
