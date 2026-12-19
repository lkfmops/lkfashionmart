/**
 * Read-only consistency report for Order references. It compares each yearly
 * counter with the references actually issued and with the merchant order ids
 * held by Pathao bookings. Gaps are reported but are not problems: a raised
 * counter (a reserved range) or an unused number never causes a collision.
 * A counter below an issued number, a duplicate, an unrecognised format or a
 * booking whose merchant id differs from its Order's reference is a problem.
 */
export interface OrderReferenceAuditInput {
  counters: readonly { year: number; lastNumber: number }[];
  references: readonly string[];
  pathaoBookings: readonly { merchantOrderId: string; reference: string }[];
}

export interface OrderReferenceYearReport {
  prefix: string;
  counterYear: number | null;
  counter: number | null;
  issued: number;
  highestIssued: number;
  nextReference: string | null;
  /** Inclusive ranges of numbers below the counter that no Order holds. */
  unusedRanges: { from: number; to: number }[];
  /** Issued numbers the counter has not reached: the next Orders would collide. */
  aboveCounter: number[];
}

export interface OrderReferenceAuditReport {
  years: OrderReferenceYearReport[];
  legacyReferences: number;
  invalidReferences: string[];
  duplicateReferences: string[];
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
    return {
      prefix,
      counterYear: counterRow?.year ?? null,
      counter,
      issued: numbers.length,
      highestIssued,
      nextReference:
        counterRow && counterRow.lastNumber < 99_999
          ? formatOrderReference(counterRow.year, counterRow.lastNumber + 1)
          : null,
      unusedRanges: unusedRanges(numbers, counter ?? highestIssued),
      aboveCounter: numbers.filter((number) => number > (counter ?? 0)),
    };
  });

  const pathaoMismatches = input.pathaoBookings.filter(
    ({ merchantOrderId, reference }) => merchantOrderId !== reference,
  );
  const duplicateReferences = [...duplicates].sort();
  return {
    years,
    legacyReferences,
    invalidReferences,
    duplicateReferences,
    pathaoMismatches,
    ok:
      invalidReferences.length === 0 &&
      duplicateReferences.length === 0 &&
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
