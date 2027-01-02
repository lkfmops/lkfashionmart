import { z } from "zod";
import {
  MAX_CATALOG_MEDIA_UPLOAD_BYTES,
  MAX_CATALOG_MEDIA_UPLOAD_CONCURRENCY,
} from "./media.js";
import { CatalogAudienceSchema } from "./products.js";

/**
 * Bulk create: one manifest expands a designs x colours matrix into
 * colour-wise separate products. Identity is deterministic (slug + SKU);
 * a collision is Skip/Conflict, never an auto-suffixed duplicate.
 */

export const BULK_CREATE_COLOURS = [
  { code: "white", name: "White", skuCode: "WHT" },
  { code: "sky-blue", name: "Sky Blue", skuCode: "SKY" },
  { code: "navy-blue", name: "Navy Blue", skuCode: "NVY" },
  { code: "red", name: "Red", skuCode: "RED" },
  { code: "sunshine-yellow", name: "Sunshine Yellow", skuCode: "YEL" },
  { code: "mint-sage-green", name: "Mint Sage Green", skuCode: "MNT" },
  { code: "black", name: "Black", skuCode: "BLK" },
  { code: "grey-melange", name: "Grey Melange", skuCode: "GRY" },
  { code: "baby-pink", name: "Baby Pink", skuCode: "PNK" },
  { code: "lavender", name: "Lavender", skuCode: "LAV" },
  { code: "peach", name: "Peach", skuCode: "PCH" },
] as const;

export type BulkCreateColour = (typeof BULK_CREATE_COLOURS)[number];

export const BULK_CREATE_DEFAULT_SIZES = [
  "3-4 Years",
  "4-5 Years",
  "5-6 Years",
  "6-7 Years",
  "7-8 Years",
  "8-10 Years",
  "10-12 Years",
] as const;

export const BulkCreateDesignSchema = z.strictObject({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9][A-Z0-9-]{0,31}$/, "Use letters, digits and hyphens."),
  name: z.string().trim().min(1).max(100),
});
export type BulkCreateDesign = z.infer<typeof BulkCreateDesignSchema>;

export const BulkCreateCellSchema = z.strictObject({
  designCode: BulkCreateDesignSchema.shape.code,
  colourCode: z.string().trim().min(1).max(40),
  imageFilename: z.string().trim().min(1).max(300),
});
export type BulkCreateCell = z.infer<typeof BulkCreateCellSchema>;

export const CatalogBulkCreateInputSchema = z.strictObject({
  categoryId: z.uuid(),
  audience: CatalogAudienceSchema,
  priceBdt: z.number().int().positive().max(2_147_483_647),
  stockPerVariant: z.number().int().min(0).max(1_000_000),
  sizes: z.array(z.string().trim().min(1).max(40)).min(1).max(20),
  titleTemplate: z.string().trim().min(1).max(160),
  descriptionTemplate: z.string().trim().min(1).max(5000),
  altTemplate: z.string().trim().min(1).max(500),
  designs: z.array(BulkCreateDesignSchema).min(1).max(100),
  cells: z.array(BulkCreateCellSchema).min(1).max(500),
});
export type CatalogBulkCreateInput = z.infer<
  typeof CatalogBulkCreateInputSchema
>;

export const CatalogBulkCreateCommitInputSchema =
  CatalogBulkCreateInputSchema.extend({
    inputHash: z.string().regex(/^[0-9a-f]{64}$/),
  });
export type CatalogBulkCreateCommitInput = z.infer<
  typeof CatalogBulkCreateCommitInputSchema
>;

export const BulkCreateItemStatusSchema = z.enum([
  "create",
  "skip",
  "conflict",
  "error",
]);
export type BulkCreateItemStatus = z.infer<typeof BulkCreateItemStatusSchema>;

export const BulkCreatePreviewItemSchema = z.strictObject({
  designCode: z.string(),
  colourCode: z.string(),
  colourName: z.string(),
  title: z.string(),
  slug: z.string(),
  skus: z.array(z.string()),
  imageFilename: z.string(),
  altText: z.string(),
  status: BulkCreateItemStatusSchema,
  reason: z.string().nullable(),
  existingProductId: z.uuid().nullable(),
});
export type BulkCreatePreviewItem = z.infer<typeof BulkCreatePreviewItemSchema>;

export const BulkCreateCountsSchema = z.strictObject({
  create: z.number().int().min(0),
  skip: z.number().int().min(0),
  conflict: z.number().int().min(0),
  error: z.number().int().min(0),
  products: z.number().int().min(0),
  variants: z.number().int().min(0),
  totalUnits: z.number().int().min(0),
});
export type BulkCreateCounts = z.infer<typeof BulkCreateCountsSchema>;

export const CatalogBulkCreatePreviewSchema = z.strictObject({
  inputHash: z.string(),
  counts: BulkCreateCountsSchema,
  warnings: z.array(z.string()),
  errors: z.array(z.string()),
  items: z.array(BulkCreatePreviewItemSchema),
});
export type CatalogBulkCreatePreview = z.infer<
  typeof CatalogBulkCreatePreviewSchema
>;

export const BulkCreateCreatedProductSchema = z.strictObject({
  productId: z.uuid(),
  slug: z.string(),
  title: z.string(),
  designCode: z.string(),
  colourCode: z.string(),
  imageFilename: z.string(),
  altText: z.string(),
});
export type BulkCreateCreatedProduct = z.infer<
  typeof BulkCreateCreatedProductSchema
>;

export const CatalogBulkCreateCommitResultSchema = z.strictObject({
  batchId: z.uuid(),
  replayed: z.boolean(),
  counts: BulkCreateCountsSchema,
  created: z.array(BulkCreateCreatedProductSchema),
  skipped: z.array(BulkCreatePreviewItemSchema),
});
export type CatalogBulkCreateCommitResult = z.infer<
  typeof CatalogBulkCreateCommitResultSchema
>;

export const CatalogBulkBatchActionInputSchema = z.strictObject({
  batchId: z.uuid(),
});
export type CatalogBulkBatchActionInput = z.infer<
  typeof CatalogBulkBatchActionInputSchema
>;

export const CatalogBulkPublishResultSchema = z.strictObject({
  batchId: z.uuid(),
  published: z.number().int().min(0),
  failures: z.array(
    z.strictObject({
      productId: z.uuid(),
      slug: z.string(),
      reason: z.string(),
    }),
  ),
});
export type CatalogBulkPublishResult = z.infer<
  typeof CatalogBulkPublishResultSchema
>;

export const CatalogBulkUndoResultSchema = z.strictObject({
  batchId: z.uuid(),
  undone: z.number().int().min(0),
});
export type CatalogBulkUndoResult = z.infer<typeof CatalogBulkUndoResultSchema>;

/**
 * Image selection accumulation. Picking files in several rounds (8 + 8 + 8)
 * or one large round must accumulate into one list, never silently replace
 * the previous selection. Duplicates are the same file picked again:
 * identical name + size + lastModified. Two different files that merely
 * share a name are kept; filename matching reports them unmatched rather
 * than guessing.
 */
export interface BulkImageFileIdentity {
  name: string;
  size: number;
  lastModified: number;
}

export interface BulkImageSelectionMerge<T> {
  files: T[];
  added: T[];
  duplicates: T[];
}

export function bulkImageFileKey(file: BulkImageFileIdentity): string {
  return `${file.name}\u0000${file.size}\u0000${file.lastModified}`;
}

export function mergeBulkCreateImageSelection<T extends BulkImageFileIdentity>(
  existing: readonly T[],
  incoming: readonly T[],
): BulkImageSelectionMerge<T> {
  const seen = new Set(existing.map(bulkImageFileKey));
  const added: T[] = [];
  const duplicates: T[] = [];
  for (const file of incoming) {
    const key = bulkImageFileKey(file);
    if (seen.has(key)) {
      duplicates.push(file);
    } else {
      seen.add(key);
      added.push(file);
    }
  }
  return { files: [...existing, ...added], added, duplicates };
}

export function removeBulkCreateImageSelection<T extends BulkImageFileIdentity>(
  existing: readonly T[],
  remove: BulkImageFileIdentity,
): T[] {
  const key = bulkImageFileKey(remove);
  return existing.filter((file) => bulkImageFileKey(file) !== key);
}

/** Per-file upload limit, re-exported so the UI warns before upload. */
export const BULK_CREATE_MAX_IMAGE_BYTES = MAX_CATALOG_MEDIA_UPLOAD_BYTES;

/**
 * Image filename matching. A design name may itself contain a colour word
 * ("black cat", "red cherry", "white dot"), so a colour only counts as the
 * garment colour when it sits in the garment-colour segment of the filename:
 * immediately after a "kids" token (lkfm-kids-<colour>-...-<design>-...),
 * at the start of the filename, or directly beside the design name/code.
 * Any other colour word belongs to the design name and must never steal a
 * cell. Ambiguous or duplicate files are reported unmatched, never guessed.
 */
export interface BulkImageMatchDesign {
  code: string;
  name: string;
}

export interface BulkImageMatchResult {
  /** `${designCode}/${colourCode}` -> filename */
  matched: Map<string, string>;
  unmatched: string[];
}

function filenameTokens(filename: string): string[] {
  return filename
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/i, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

function tokenMatches(filenameToken: string, designToken: string): boolean {
  if (filenameToken === designToken) return true;
  // Design "Black Cat Stretch" vs filename "black-cat-stretching-...".
  return (
    designToken.length >= 4 &&
    filenameToken.startsWith(designToken) &&
    ["ing", "ed", "es", "s"].includes(filenameToken.slice(designToken.length))
  );
}

function tokenSequence(tokens: string[], sequence: string[]): number[] {
  const starts: number[] = [];
  if (sequence.length === 0) return starts;
  for (let i = 0; i + sequence.length <= tokens.length; i += 1) {
    if (
      sequence.every((token, offset) =>
        tokenMatches(tokens[i + offset] ?? "", token),
      )
    ) {
      starts.push(i);
    }
  }
  return starts;
}

/** Longest colour code whose tokens start exactly at `start`, if any. */
function colourAt(tokens: string[], start: number): string | null {
  const byLength = [...BULK_CREATE_COLOURS].sort(
    (a, b) => b.code.split("-").length - a.code.split("-").length,
  );
  for (const colour of byLength) {
    const parts = colour.code.split("-");
    if (parts.every((part, offset) => tokens[start + offset] === part)) {
      return colour.code;
    }
  }
  return null;
}

function garmentColour(
  tokens: string[],
  designSpans: Array<{ start: number; end: number }>,
): string | null {
  const overlapsDesign = (start: number, colour: string) =>
    designSpans.some(
      (span) =>
        start < span.end && start + colour.split("-").length > span.start,
    );
  // 1. lkfm-kids-<colour>-... segment.
  for (let i = 0; i < tokens.length; i += 1) {
    if (tokens[i] === "kids") {
      const colour = colourAt(tokens, i + 1);
      if (colour && !overlapsDesign(i + 1, colour)) return colour;
    }
  }
  // 2. Filename starts with the garment colour, e.g. white-black-cat.png.
  //    A leading colour that is part of the design name does not count.
  const leading = colourAt(tokens, 0);
  if (leading && !overlapsDesign(0, leading)) return leading;
  // 3. Colour directly beside the design name/code, e.g.
  //    black-cat-stretch-white.png or BCAT-white.png.
  const beside = new Set<string>();
  for (const span of designSpans) {
    const after = colourAt(tokens, span.end);
    if (after) beside.add(after);
    for (const colour of BULK_CREATE_COLOURS) {
      const parts = colour.code.split("-");
      const start = span.start - parts.length;
      if (start >= 0 && colourAt(tokens, start) === colour.code) {
        beside.add(colour.code);
      }
    }
  }
  if (beside.size === 1) return [...beside][0] ?? null;
  if (beside.size > 1) return null;
  // 4. Exactly one colour occurrence outside the design name.
  const outside = new Set<string>();
  for (let i = 0; i < tokens.length; i += 1) {
    if (designSpans.some((span) => i >= span.start && i < span.end)) {
      continue;
    }
    const colour = colourAt(tokens, i);
    if (colour) outside.add(colour);
  }
  return outside.size === 1 ? ([...outside][0] ?? null) : null;
}

export function matchBulkCreateImageFiles(
  filenames: string[],
  designs: BulkImageMatchDesign[],
): BulkImageMatchResult {
  const matched = new Map<string, string>();
  const unmatched: string[] = [];
  const duplicates = new Set<string>();

  for (const filename of filenames) {
    const tokens = filenameTokens(filename);
    // Longest design name/code match wins; a tie between designs is
    // ambiguous and stays unmatched.
    let best: {
      design: BulkImageMatchDesign;
      spans: Array<{ start: number; end: number }>;
      length: number;
    } | null = null;
    let tied = false;
    for (const design of designs) {
      const spans: Array<{ start: number; end: number }> = [];
      let length = 0;
      for (const sequence of [
        filenameTokens(design.name),
        filenameTokens(design.code),
      ]) {
        for (const start of tokenSequence(tokens, sequence)) {
          spans.push({ start, end: start + sequence.length });
          length = Math.max(length, sequence.length);
        }
      }
      if (spans.length === 0) continue;
      if (!best || length > best.length) {
        best = { design, spans, length };
        tied = false;
      } else if (length === best.length && design.code !== best.design.code) {
        tied = true;
      }
    }
    const colour = best && !tied ? garmentColour(tokens, best.spans) : null;
    if (!best || tied || !colour) {
      unmatched.push(filename);
      continue;
    }
    const key = `${best.design.code}/${colour}`;
    if (matched.has(key)) {
      // Two files claim one cell: neither is silently preferred.
      duplicates.add(key);
      unmatched.push(filename);
      continue;
    }
    matched.set(key, filename);
  }
  for (const key of duplicates) {
    const filename = matched.get(key);
    if (filename) unmatched.push(filename);
    matched.delete(key);
  }
  return { matched, unmatched };
}

/**
 * Alt text hygiene: dimensions ("4000x4000") and file extensions are
 * filename junk, never descriptive alt text.
 */
export function cleanBulkAltText(text: string): string {
  return text
    .replace(/\b\d{2,5}\s*[x×]\s*\d{2,5}\b/gi, " ")
    .replace(/\.(?:jpe?g|png|webp|gif|avif)\b/gi, " ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

export interface BulkUploadOutcome {
  ok: boolean;
  status?: number;
  error?: string;
}

export interface BulkUploadResult<T> {
  item: T;
  ok: boolean;
  attempts: number;
  error?: string;
}

export interface BulkUploadOptions<T> {
  concurrency?: number;
  maxAttempts?: number;
  baseDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  onResult?: (result: BulkUploadResult<T>) => void;
}

/**
 * Bounded-concurrency uploads with retry/backoff. Concurrency defaults to
 * the media pipeline's own limit: exceeding it only earns 429 capacity
 * rejections. Capacity (429), server (5xx) and network failures retry;
 * other failures are final. Callers must reuse a stable idempotency key
 * per item across attempts so a retry cannot duplicate media.
 */
export async function runBulkImageUploads<T>(
  items: T[],
  upload: (item: T) => Promise<BulkUploadOutcome>,
  options: BulkUploadOptions<T> = {},
): Promise<Array<BulkUploadResult<T>>> {
  const concurrency = Math.max(
    1,
    Math.min(
      options.concurrency ?? MAX_CATALOG_MEDIA_UPLOAD_CONCURRENCY,
      MAX_CATALOG_MEDIA_UPLOAD_CONCURRENCY,
    ),
  );
  const maxAttempts = Math.max(1, options.maxAttempts ?? 4);
  const baseDelayMs = options.baseDelayMs ?? 1_000;
  const sleep =
    options.sleep ??
    ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const random = options.random ?? Math.random;
  const results: Array<BulkUploadResult<T>> = Array.from({
    length: items.length,
  });
  let next = 0;

  async function worker(): Promise<void> {
    for (;;) {
      const index = next;
      next += 1;
      const item = items[index];
      if (item === undefined) return;
      let attempts = 0;
      let outcome: BulkUploadOutcome = { ok: false, error: "Not attempted." };
      while (attempts < maxAttempts) {
        attempts += 1;
        try {
          outcome = await upload(item);
        } catch (error) {
          outcome = {
            ok: false,
            error: error instanceof Error ? error.message : "Upload failed.",
          };
        }
        if (outcome.ok) break;
        const retryable =
          outcome.status === undefined ||
          outcome.status === 429 ||
          outcome.status >= 500;
        if (!retryable || attempts >= maxAttempts) break;
        const backoff = baseDelayMs * 2 ** (attempts - 1);
        await sleep(backoff + Math.floor(random() * baseDelayMs));
      }
      const result: BulkUploadResult<T> = {
        item,
        ok: outcome.ok,
        attempts,
        ...(outcome.ok ? {} : { error: outcome.error ?? "Upload failed." }),
      };
      results[index] = result;
      options.onResult?.(result);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, () => worker()),
  );
  return results;
}
