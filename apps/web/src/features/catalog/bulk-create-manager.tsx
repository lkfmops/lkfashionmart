"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  BULK_CREATE_COLOURS,
  BULK_CREATE_DEFAULT_SIZES,
  CatalogBulkCreateCommitResultSchema,
  CatalogBulkCreatePreviewSchema,
  BULK_CREATE_MAX_IMAGE_BYTES,
  CatalogBulkPublishResultSchema,
  bulkImageFileKey,
  matchBulkCreateImageFiles,
  mergeBulkCreateImageSelection,
  removeBulkCreateImageSelection,
  runBulkImageUploads,
  type CatalogBulkCreateCommitResult,
  type CatalogBulkCreateInput,
  type CatalogBulkCreatePreview,
  type CatalogCategoryOption,
} from "@lkfashionmart/contracts";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  commitBulkCreate,
  previewBulkCreate,
  publishBulkBatch,
  undoBulkBatch,
  uploadCatalogProductMedia,
} from "@/features/catalog/catalog-client";
import { revalidateCatalogCache } from "@/features/catalog/admin/catalog-cache-actions";

const STORAGE_KEY = "lkfm-bulk-create-defaults";

interface Defaults {
  categoryId: string;
  audience: CatalogBulkCreateInput["audience"];
  priceBdt: number;
  stockPerVariant: number;
  sizes: string;
  titleTemplate: string;
  descriptionTemplate: string;
  altTemplate: string;
  designs: string;
  colours: string[];
}

const initialDefaults: Defaults = {
  categoryId: "",
  audience: "kids",
  priceBdt: 250,
  stockPerVariant: 100,
  sizes: BULK_CREATE_DEFAULT_SIZES.join(", "),
  titleTemplate: "{design} Baby Boys Set - {colour}",
  descriptionTemplate:
    "Boys t-shirt and short pant set with {design} print in {colour}. Sizes 3-12 years. Cash on delivery across Bangladesh.",
  altTemplate: "LKFM {design} baby boys set {colour} Bangladesh",
  designs: "BEEP, Beep Beep Car",
  colours: BULK_CREATE_COLOURS.slice(0, 8).map((colour) => colour.code),
};

function parseDesigns(text: string) {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [code, ...rest] = line.split(",");
      return {
        code: (code ?? "").trim().toUpperCase(),
        name: rest.join(",").trim(),
      };
    })
    .filter((design) => design.code && design.name);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function errorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { message?: string | string[] };
    if (Array.isArray(body.message)) return body.message.join(" ");
    if (body.message) return body.message;
  } catch {
    // fall through
  }
  return `Request failed (${response.status}).`;
}

export function BulkCreateManager({
  categoryOptions,
}: {
  categoryOptions: CatalogCategoryOption[];
}) {
  const leafCategories = useMemo(
    () =>
      categoryOptions.filter(
        (category) =>
          category.isLeaf && (category.membershipRule ?? "manual") === "manual",
      ),
    [categoryOptions],
  );
  const [defaults, setDefaults] = useState<Defaults>(() => {
    if (typeof window === "undefined") return initialDefaults;
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      return saved
        ? { ...initialDefaults, ...JSON.parse(saved) }
        : initialDefaults;
    } catch {
      return initialDefaults;
    }
  });
  const [disabledCells, setDisabledCells] = useState<Set<string>>(new Set());
  const [files, setFiles] = useState<File[]>([]);
  const [selectionNote, setSelectionNote] = useState<string>("");
  const [dragging, setDragging] = useState(false);
  const [preview, setPreview] = useState<CatalogBulkCreatePreview | null>(null);
  const [commit, setCommit] = useState<CatalogBulkCreateCommitResult | null>(
    null,
  );
  const [status, setStatus] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [uploaded, setUploaded] = useState(0);
  const [imageStatus, setImageStatus] = useState<Record<string, string>>({});
  const commandIds = useRef(new Map<string, string>());

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(defaults));
    } catch {
      // ignore storage failures
    }
  }, [defaults]);

  const designs = useMemo(
    () => parseDesigns(defaults.designs),
    [defaults.designs],
  );
  const sizes = useMemo(
    () =>
      defaults.sizes
        .split(",")
        .map((size) => size.trim())
        .filter(Boolean),
    [defaults.sizes],
  );

  const cellKey = (designCode: string, colourCode: string) =>
    `${designCode}/${colourCode}`;

  // Exact garment-colour segment matching: a colour word inside the design
  // name ("black cat") never steals another colour's cell.
  const imageMatch = useMemo(
    () =>
      matchBulkCreateImageFiles(
        files.map((file) => file.name),
        designs,
      ),
    [files, designs],
  );
  const matchedFile = (designCode: string, colourCode: string) => {
    const filename = imageMatch.matched.get(`${designCode}/${colourCode}`);
    return filename ? files.find((file) => file.name === filename) : undefined;
  };

  const selectedCells = designs.flatMap((design) =>
    defaults.colours
      .filter(
        (colourCode) => !disabledCells.has(cellKey(design.code, colourCode)),
      )
      .map((colourCode) => ({ design, colourCode })),
  );
  const missingImages = selectedCells.filter(
    ({ design, colourCode }) => !matchedFile(design.code, colourCode),
  );
  const totalUnits =
    selectedCells.length * sizes.length * defaults.stockPerVariant;
  const totalFileBytes = files.reduce((sum, file) => sum + file.size, 0);
  const oversizedFiles = files.filter(
    (file) => file.size > BULK_CREATE_MAX_IMAGE_BYTES,
  );

  // Selections accumulate: picking 8 + 8 + 8 (or one large round) adds to
  // the list instead of replacing it. Duplicate picks are ignored and
  // counted; the selection survives preview errors.
  function addFiles(incoming: File[]) {
    if (incoming.length === 0) return;
    setFiles((current) => {
      const merged = mergeBulkCreateImageSelection(current, incoming);
      setSelectionNote(
        merged.duplicates.length > 0
          ? `Added ${merged.added.length} file(s); ${merged.duplicates.length} duplicate(s) ignored. ${merged.files.length} selected in total.`
          : `Added ${merged.added.length} file(s). ${merged.files.length} selected in total.`,
      );
      return merged.files;
    });
    // A changed selection invalidates any earlier preview.
    setPreview(null);
  }

  function removeFile(file: File) {
    setFiles((current) => removeBulkCreateImageSelection(current, file));
    setPreview(null);
  }

  function clearFiles() {
    setFiles([]);
    setSelectionNote("");
    setPreview(null);
  }

  function buildInput(): CatalogBulkCreateInput | null {
    if (!defaults.categoryId) {
      setStatus("Choose a leaf category first.");
      return null;
    }
    if (missingImages.length > 0) {
      setStatus(
        `${missingImages.length} selected cell(s) have no matched image. Drop images named with the design and colour, e.g. lkfm-kids-white-...-beep-beep-car-....png`,
      );
      return null;
    }
    return {
      categoryId: defaults.categoryId,
      audience: defaults.audience,
      priceBdt: defaults.priceBdt,
      stockPerVariant: defaults.stockPerVariant,
      sizes,
      titleTemplate: defaults.titleTemplate,
      descriptionTemplate: defaults.descriptionTemplate,
      altTemplate: defaults.altTemplate,
      designs,
      cells: selectedCells.map(({ design, colourCode }) => ({
        designCode: design.code,
        colourCode,
        imageFilename: matchedFile(design.code, colourCode)!.name,
      })),
    };
  }

  async function runPreview() {
    const input = buildInput();
    if (!input) return;
    setBusy(true);
    setStatus("Validating preview…");
    try {
      const response = await previewBulkCreate(input);
      if (!response.ok) throw new Error(await errorMessage(response));
      const parsed = CatalogBulkCreatePreviewSchema.safeParse(
        await response.json(),
      );
      if (!parsed.success) throw new Error("Preview response was invalid.");
      setPreview(parsed.data);
      setCommit(null);
      setStatus(
        `Preview: ${parsed.data.counts.create} create, ${parsed.data.counts.skip} skip, ${parsed.data.counts.conflict} conflict, ${parsed.data.counts.error} error.`,
      );
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Preview failed.");
    } finally {
      setBusy(false);
    }
  }

  type CreatedEntry = CatalogBulkCreateCommitResult["created"][number];

  // Bounded to the media pipeline limit with retry/backoff on capacity
  // errors. A stable commandId per product makes retries idempotent.
  async function uploadEntries(entries: CreatedEntry[]): Promise<string[]> {
    setImageStatus((current) => ({
      ...current,
      ...Object.fromEntries(entries.map((entry) => [entry.slug, "uploading"])),
    }));
    const results = await runBulkImageUploads(entries, async (entry) => {
      const file = files.find((f) => f.name === entry.imageFilename);
      if (!file) return { ok: false, status: 400, error: "image file missing" };
      let commandId = commandIds.current.get(entry.productId);
      if (!commandId) {
        commandId = crypto.randomUUID();
        commandIds.current.set(entry.productId, commandId);
      }
      const upload = await uploadCatalogProductMedia(
        entry.productId,
        {
          commandId,
          altText: entry.altText,
          reason: "Bulk create product image",
        },
        file,
      );
      return upload.ok
        ? { ok: true }
        : {
            ok: false,
            status: upload.status,
            error: await errorMessage(upload),
          };
    });
    setImageStatus((current) => ({
      ...current,
      ...Object.fromEntries(
        results.map((result) => [
          result.item.slug,
          result.ok ? "done" : `failed: ${result.error ?? "upload failed"}`,
        ]),
      ),
    }));
    setUploaded(
      (current) => current + results.filter((result) => result.ok).length,
    );
    return results
      .filter((result) => !result.ok)
      .map((result) => `${result.item.slug}: ${result.error ?? "failed"}`);
  }

  const failedEntries = commit
    ? commit.created.filter((entry) =>
        (imageStatus[entry.slug] ?? "").startsWith("failed"),
      )
    : [];

  async function runRetryMissing() {
    if (!commit || failedEntries.length === 0) return;
    setBusy(true);
    try {
      setStatus(`Retrying ${failedEntries.length} missing image(s)…`);
      const failures = await uploadEntries(failedEntries);
      await revalidateCatalogCache(commit.created.map((entry) => entry.slug));
      setStatus(
        failures.length
          ? `Image failures remain: ${failures.join("; ")}. Fix and retry missing images before publishing.`
          : "All images uploaded. Spot-check, then Publish all.",
      );
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Retry failed.");
    } finally {
      setBusy(false);
    }
  }

  async function runCommit() {
    const input = buildInput();
    if (!input || !preview) return;
    setBusy(true);
    setUploaded(0);
    try {
      setStatus("Creating draft products…");
      const response = await commitBulkCreate({
        ...input,
        inputHash: preview.inputHash,
      });
      if (!response.ok) throw new Error(await errorMessage(response));
      const parsed = CatalogBulkCreateCommitResultSchema.safeParse(
        await response.json(),
      );
      if (!parsed.success) throw new Error("Commit response was invalid.");
      setCommit(parsed.data);

      setStatus(
        `Created ${parsed.data.created.length} drafts; uploading images…`,
      );
      const failures = await uploadEntries(parsed.data.created);
      await revalidateCatalogCache(
        parsed.data.created.map((entry) => entry.slug),
      );
      setStatus(
        failures.length
          ? `Created ${parsed.data.created.length} drafts; image failures: ${failures.join("; ")}. Use Retry missing images before publishing.`
          : `Created ${parsed.data.created.length} draft products with images. Spot-check, then Publish all.`,
      );
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Commit failed.");
    } finally {
      setBusy(false);
    }
  }

  async function runPublish() {
    if (!commit) return;
    setBusy(true);
    try {
      const response = await publishBulkBatch(commit.batchId);
      if (!response.ok) throw new Error(await errorMessage(response));
      const parsed = CatalogBulkPublishResultSchema.safeParse(
        await response.json(),
      );
      if (!parsed.success) throw new Error("Publish response was invalid.");
      await revalidateCatalogCache(commit.created.map((entry) => entry.slug));
      setStatus(
        parsed.data.failures.length
          ? `Published ${parsed.data.published}; blocked: ${parsed.data.failures
              .map((failure) => `${failure.slug} (${failure.reason})`)
              .join("; ")}`
          : `Published ${parsed.data.published} products.`,
      );
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Publish failed.");
    } finally {
      setBusy(false);
    }
  }

  async function runUndo() {
    if (!commit) return;
    setBusy(true);
    try {
      const response = await undoBulkBatch(commit.batchId);
      if (!response.ok) throw new Error(await errorMessage(response));
      await revalidateCatalogCache(commit.created.map((entry) => entry.slug));
      setStatus(
        "Batch undone: created products drafted and variants deactivated.",
      );
      setCommit(null);
      setPreview(null);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Undo failed.");
    } finally {
      setBusy(false);
    }
  }

  const set = <K extends keyof Defaults>(key: K, value: Defaults[K]) =>
    setDefaults((current) => ({ ...current, [key]: value }));

  return (
    <div>
      <AdminPageHeader
        title="Bulk create"
        description="Designs × colours matrix into colour-wise products. Preview first, commit as Draft, publish after spot-check. Re-running never duplicates and never resets stock."
      />

      <section className="mt-6 grid gap-4 rounded-2xl border border-border bg-card/70 p-5 md:grid-cols-3">
        <label className="grid gap-1 text-sm font-medium">
          Category (leaf)
          <select
            className="min-h-10 rounded-md border border-input bg-background px-3"
            value={defaults.categoryId}
            onChange={(event) => set("categoryId", event.target.value)}
          >
            <option value="">Choose category…</option>
            {leafCategories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.path}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-sm font-medium">
          Audience
          <select
            className="min-h-10 rounded-md border border-input bg-background px-3"
            value={defaults.audience}
            onChange={(event) =>
              set("audience", event.target.value as Defaults["audience"])
            }
          >
            <option value="kids">Kids</option>
            <option value="women">Women</option>
            <option value="men">Men</option>
            <option value="unisex">Unisex</option>
          </select>
        </label>
        <label className="grid gap-1 text-sm font-medium">
          Price (BDT)
          <Input
            type="number"
            min={1}
            value={defaults.priceBdt}
            onChange={(event) => set("priceBdt", Number(event.target.value))}
          />
        </label>
        <label className="grid gap-1 text-sm font-medium">
          Stock per variant
          <Input
            type="number"
            min={0}
            value={defaults.stockPerVariant}
            onChange={(event) =>
              set("stockPerVariant", Number(event.target.value))
            }
          />
        </label>
        <label className="grid gap-1 text-sm font-medium md:col-span-2">
          Sizes (comma separated)
          <Input
            value={defaults.sizes}
            onChange={(event) => set("sizes", event.target.value)}
          />
        </label>
        <label className="grid gap-1 text-sm font-medium md:col-span-3">
          Title template — use {"{design}"} and {"{colour}"}
          <Input
            value={defaults.titleTemplate}
            onChange={(event) => set("titleTemplate", event.target.value)}
          />
        </label>
        <label className="grid gap-1 text-sm font-medium md:col-span-3">
          Description template
          <Textarea
            value={defaults.descriptionTemplate}
            onChange={(event) => set("descriptionTemplate", event.target.value)}
          />
        </label>
        <label className="grid gap-1 text-sm font-medium md:col-span-3">
          Image alt template
          <Input
            value={defaults.altTemplate}
            onChange={(event) => set("altTemplate", event.target.value)}
          />
        </label>
      </section>

      <section className="mt-6 rounded-2xl border border-border bg-card/70 p-5">
        <h2 className="text-lg font-semibold">Designs × colours</h2>
        <label className="mt-3 grid gap-1 text-sm font-medium">
          Designs, one per line as CODE, Name
          <Textarea
            rows={5}
            value={defaults.designs}
            onChange={(event) => set("designs", event.target.value)}
          />
        </label>
        <div className="mt-4 flex flex-wrap gap-3">
          {BULK_CREATE_COLOURS.map((colour) => (
            <label
              key={colour.code}
              className="flex items-center gap-2 text-sm"
            >
              <Checkbox
                checked={defaults.colours.includes(colour.code)}
                onCheckedChange={(checked) =>
                  set(
                    "colours",
                    checked
                      ? [...defaults.colours, colour.code]
                      : defaults.colours.filter((code) => code !== colour.code),
                  )
                }
              />
              {colour.name}
            </label>
          ))}
        </div>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr>
                <th className="p-2 text-left">Design</th>
                {defaults.colours.map((colourCode) => (
                  <th key={colourCode} className="p-2 text-left">
                    {
                      BULK_CREATE_COLOURS.find(
                        (colour) => colour.code === colourCode,
                      )?.name
                    }
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {designs.map((design) => (
                <tr key={design.code} className="border-t border-border">
                  <td className="p-2 font-medium">
                    {design.code} — {design.name}
                  </td>
                  {defaults.colours.map((colourCode) => {
                    const key = cellKey(design.code, colourCode);
                    const enabled = !disabledCells.has(key);
                    const file = matchedFile(design.code, colourCode);
                    return (
                      <td key={colourCode} className="p-2">
                        <label className="flex items-center gap-2">
                          <Checkbox
                            checked={enabled}
                            onCheckedChange={(checked) =>
                              setDisabledCells((current) => {
                                const next = new Set(current);
                                if (checked) next.delete(key);
                                else next.add(key);
                                return next;
                              })
                            }
                          />
                          <span
                            className={
                              enabled && !file
                                ? "text-destructive"
                                : "text-muted-foreground"
                            }
                          >
                            {file ? "image ✓" : "no image"}
                          </span>
                        </label>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-sm text-muted-foreground">
          {selectedCells.length} products ·{" "}
          {selectedCells.length * sizes.length} variants ·{" "}
          {totalUnits.toLocaleString("en-US")} initial units
          {missingImages.length > 0
            ? ` · ${missingImages.length} missing image(s)`
            : ""}
        </p>
      </section>

      <section className="mt-6 rounded-2xl border border-border bg-card/70 p-5">
        <h2 className="text-lg font-semibold">Images</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Select or drop product images in one large round or several smaller
          rounds — selections accumulate, they never replace earlier picks, and
          duplicate picks are ignored. The garment colour is read from the
          colour segment of the filename, e.g.
          lkfm-kids-white-…-black-cat-stretching-….png — a colour word inside
          the design name never steals another cell. Ambiguous files stay
          unmatched below instead of being guessed.
        </p>
        <div
          className={
            dragging
              ? "mt-3 rounded-xl border-2 border-dashed border-primary bg-primary/5 p-4"
              : "mt-3 rounded-xl border-2 border-dashed border-border p-4"
          }
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            addFiles(Array.from(event.dataTransfer.files));
          }}
        >
          <p className="text-sm text-muted-foreground">
            Drag &amp; drop images here, or pick files:
          </p>
          <Input
            className="mt-2 cursor-pointer"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            onChange={(event) => {
              addFiles(Array.from(event.target.files ?? []));
              // Reset so picking the same files again still fires onChange
              // (duplicates are then counted, not silently swallowed).
              event.target.value = "";
            }}
          />
        </div>
        <p className="mt-2 text-sm text-muted-foreground" role="status">
          {files.length} file(s) selected · {formatBytes(totalFileBytes)} total
          · {imageMatch.matched.size} matched
          {imageMatch.unmatched.length > 0
            ? ` · ${imageMatch.unmatched.length} unmatched`
            : ""}
          {missingImages.length > 0
            ? ` · ${missingImages.length} cell(s) missing an image`
            : ""}
        </p>
        {selectionNote ? (
          <p className="mt-1 text-sm text-muted-foreground">{selectionNote}</p>
        ) : null}
        {oversizedFiles.length > 0 ? (
          <p className="mt-2 text-sm text-destructive">
            {oversizedFiles.length} file(s) exceed the{" "}
            {formatBytes(BULK_CREATE_MAX_IMAGE_BYTES)} per-image upload limit
            and will fail on upload:{" "}
            {oversizedFiles.map((file) => file.name).join(", ")}
          </p>
        ) : null}
        {files.length > 0 ? (
          <>
            <ul className="mt-3 grid max-h-64 gap-1 overflow-y-auto text-sm">
              {files.map((file) => (
                <li
                  key={bulkImageFileKey(file)}
                  className="flex items-center justify-between gap-3"
                >
                  <span className="min-w-0 truncate">
                    {file.name}{" "}
                    <span className="text-muted-foreground">
                      ({formatBytes(file.size)})
                    </span>
                    {file.size > BULK_CREATE_MAX_IMAGE_BYTES ? (
                      <span className="text-destructive"> too large</span>
                    ) : null}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="cursor-pointer"
                    aria-label={`Remove ${file.name}`}
                    onClick={() => removeFile(file)}
                  >
                    Remove
                  </Button>
                </li>
              ))}
            </ul>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-3 cursor-pointer"
              onClick={clearFiles}
            >
              Clear all {files.length} file(s)
            </Button>
          </>
        ) : null}
        {imageMatch.unmatched.length > 0 ? (
          <ul className="mt-2 list-disc pl-5 text-sm text-destructive">
            {imageMatch.unmatched.map((filename) => (
              <li key={filename}>Unmatched: {filename}</li>
            ))}
          </ul>
        ) : null}
        {commit && Object.keys(imageStatus).length > 0 ? (
          <ul className="mt-3 grid gap-1 text-sm">
            {commit.created.map((entry) => (
              <li key={entry.slug}>
                {entry.slug}: {imageStatus[entry.slug] ?? "pending"}
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <div className="mt-6 flex flex-wrap gap-3">
        <Button disabled={busy} onClick={runPreview}>
          Preview
        </Button>
        <Button
          disabled={
            busy ||
            !preview ||
            preview.counts.error > 0 ||
            preview.counts.conflict > 0 ||
            preview.counts.create === 0
          }
          onClick={runCommit}
        >
          Commit as Draft
        </Button>
        <Button
          disabled={busy || !commit || failedEntries.length === 0}
          onClick={runRetryMissing}
        >
          Retry missing images
          {failedEntries.length > 0 ? ` (${failedEntries.length})` : ""}
        </Button>
        <Button
          disabled={busy || !commit || failedEntries.length > 0}
          onClick={runPublish}
        >
          Publish all
        </Button>
        <Button
          disabled={busy || !commit}
          variant="destructive"
          onClick={runUndo}
        >
          Undo batch
        </Button>
      </div>
      {status ? (
        <p
          className="mt-4 rounded-xl border border-border bg-card/70 p-4 text-sm"
          role="status"
        >
          {status}
          {commit && uploaded > 0
            ? ` Images uploaded: ${uploaded}/${commit.created.length}.`
            : ""}
        </p>
      ) : null}

      {preview ? (
        <section className="mt-6 overflow-x-auto rounded-2xl border border-border bg-card/70 p-5">
          <h2 className="text-lg font-semibold">Preview</h2>
          {preview.errors.map((error) => (
            <p key={error} className="mt-2 text-sm text-destructive">
              {error}
            </p>
          ))}
          {preview.warnings.map((warning) => (
            <p key={warning} className="mt-2 text-sm text-warning">
              {warning}
            </p>
          ))}
          <table className="mt-3 w-full text-sm">
            <thead>
              <tr>
                <th className="p-2 text-left">Status</th>
                <th className="p-2 text-left">Product</th>
                <th className="p-2 text-left">Slug</th>
                <th className="p-2 text-left">Image</th>
                <th className="p-2 text-left">Reason</th>
              </tr>
            </thead>
            <tbody>
              {preview.items.map((item) => (
                <tr
                  key={`${item.designCode}/${item.colourCode}`}
                  className="border-t border-border"
                >
                  <td className="p-2 font-medium capitalize">{item.status}</td>
                  <td className="p-2">{item.title}</td>
                  <td className="p-2">{item.slug}</td>
                  <td className="p-2">{item.imageFilename}</td>
                  <td className="p-2">{item.reason ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}
    </div>
  );
}
