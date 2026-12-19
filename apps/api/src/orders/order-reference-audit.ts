/**
 * Read-only consistency report for Order references. It compares each yearly
 * counter with the references actually issued and with the merchant order ids
 * held by Pathao bookings. Gaps are reported but are not problems: a raised
 * counter (a reserved range) or an unused number never causes a collision.
 * Earlier references kept for renumbered Orders (aliases) are never issued
 * again, so they count as taken. A counter below an issued number, a
 * duplicate, an unrecognised format, an alias equal to a current reference,
 * or a booking whose merchant id is neither its Order's reference nor one of
 * its earlier references is a problem.
 */
export interface OrderReferenceAuditInput {
  counters: readonly { year: number; lastNumber: number }[];
  references: readonly string[];
  /** Earlier references kept for renumbered Orders. */
  keptReferences?: readonly string[];
  pathaoBookings: readonly {
    merchantOrderId: string;
    reference: string;
    previousReferences?: readonly string[];
  }[];
}

export interface OrderReferenceYearReport {
  prefix: string;
  counterYear: number | null;
  counter: number | null;
  issued: number;
  /** Earlier references of renumbered Orders, reserved for them. */
  kept: number;
  highestIssued: number;
  nextReference: string | null;
  /** Inclusive ranges of numbers below the counter that no Order holds or keeps. */
  unusedRanges: { from: number; to: number }[];
  /** Issued numbers the counter has not reached: the next Orders would collide. */
  aboveCounter: number[];
}

export interface OrderReferenceAuditReport {
  years: OrderReferenceYearReport[];
  legacyReferences: number;
  invalidReferences: string[];
  duplicateReferences: string[];
  /** Earlier references that are also some Order's current reference. */
  keptCollisions: string[];
  pathaoMismatches: { merchantOrderId: string; reference: string }[];
  ok: boolean;
}

const YEARLY_REFERENCE = /^ORD-(\d{3})-(\d{5})$/;
const LEGACY_REFERENCE = /^AA-[0-9A-F]{12}$/;

export function formatOrderReference(year: number, number: number): string {
  return `ORD-${String(year % 1000).padStart(3, "0")}-${String(number).padStart(5, "0")}`;
}

export function auditOrderReferences(
  input: OrderReferenceAuditInput,
): OrderReferenceAuditReport {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  const invalidReferences: string[] = [];
  const numbersByPrefix = new Map<string, number[]>();
  let legacyReferences = 0;

  for (const reference of input.references) {
    if (seen.has(reference)) duplicates.add(reference);
    seen.add(reference);
    const match = YEARLY_REFERENCE.exec(reference);
    if (match) {
      const numbers = numbersByPrefix.get(match[1]!) ?? [];
      numbers.push(Number(match[2]));
      numbersByPrefix.set(match[1]!, numbers);
    } else if (LEGACY_REFERENCE.test(reference)) {
      legacyReferences += 1;
    } else {
      invalidReferences.push(reference);
    }
  }

  const keptByPrefix = new Map<string, number[]>();
  for (const reference of input.keptReferences ?? []) {
    const match = YEARLY_REFERENCE.exec(reference);
    if (!match) continue;
    const numbers = keptByPrefix.get(match[1]!) ?? [];
    numbers.push(Number(match[2]));
    keptByPrefix.set(match[1]!, numbers);
  }
  const keptCollisions = (input.keptReferences ?? [])
    .filter((reference) => seen.has(reference))
    .sort();

  const prefixes = new Set([
    ...numbersByPrefix.keys(),
    ...input.counters.map(({ year }) => String(year % 1000).padStart(3, "0")),
  ]);
  const years = [...prefixes].sort().map((prefix): OrderReferenceYearReport => {
    const counterRow = input.counters.find(
      ({ year }) => String(year % 1000).padStart(3, "0") === prefix,
    );
    const numbers = [...new Set(numbersByPrefix.get(prefix) ?? [])].sort(
      (left, right) => left - right,
    );
    const counter = counterRow?.lastNumber ?? null;
    const highestIssued = numbers.at(-1) ?? 0;
    const kept = keptByPrefix.get(prefix) ?? [];
    const taken = [...new Set([...numbers, ...kept])].sort(
      (left, right) => left - right,
    );
    return {
      prefix,
      counterYear: counterRow?.year ?? null,
      counter,
      issued: numbers.length,
      kept: kept.length,
      highestIssued,
      nextReference:
        counterRow && counterRow.lastNumber < 99_999
          ? formatOrderReference(counterRow.year, counterRow.lastNumber + 1)
          : null,
      unusedRanges: unusedRanges(taken, counter ?? highestIssued),
      aboveCounter: numbers.filter((number) => number > (counter ?? 0)),
    };
  });

  const pathaoMismatches = input.pathaoBookings
    .filter(
      ({ merchantOrderId, reference, previousReferences = [] }) =>
        merchantOrderId !== reference &&
        !previousReferences.includes(merchantOrderId),
    )
    .map(({ merchantOrderId, reference }) => ({ merchantOrderId, reference }));
  const duplicateReferences = [...duplicates].sort();
  return {
    years,
    legacyReferences,
    invalidReferences,
    duplicateReferences,
    keptCollisions,
    pathaoMismatches,
    ok:
      invalidReferences.length === 0 &&
      duplicateReferences.length === 0 &&
      keptCollisions.length === 0 &&
      pathaoMismatches.length === 0 &&
      years.every(({ aboveCounter }) => aboveCounter.length === 0),
  };
}

function unusedRanges(sortedNumbers: readonly number[], upTo: number) {
  const ranges: { from: number; to: number }[] = [];
  let expected = 1;
  for (const number of [
    ...sortedNumbers.filter((issued) => issued <= upTo),
    upTo + 1,
  ]) {
    if (number > expected) ranges.push({ from: expected, to: number - 1 });
    expected = number + 1;
  }
  return ranges;
}
