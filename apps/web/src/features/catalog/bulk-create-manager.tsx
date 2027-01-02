"use client";

import { useEffect, useMemo, useState } from "react";
import {
  BULK_CREATE_COLOURS,
  BULK_CREATE_DEFAULT_SIZES,
  CatalogBulkCreateCommitResultSchema,
  CatalogBulkCreatePreviewSchema,
  CatalogBulkPublishResultSchema,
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
    "Boys oversized t-shirt and short pant set with {design} print in {colour}. Sizes 3-12 years. Cash on delivery across Bangladesh.",
  altTemplate: "LKFM {design} baby boys set {colour} Bangladesh",
  designs: "BEEP, Beep Beep Car",
  colours: BULK_CREATE_COLOURS.slice(0, 8).map((colour) => colour.code),
};

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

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
  const [preview, setPreview] = useState<CatalogBulkCreatePreview | null>(null);
  const [commit, setCommit] = useState<CatalogBulkCreateCommitResult | null>(
    null,
  );
  const [status, setStatus] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [uploaded, setUploaded] = useState(0);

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

  const matchedFile = (
    designCode: string,
    designName: string,
    colourCode: string,
  ) => {
    const designSlug = slugify(designName);
    return files.find((file) => {
      const name = file.name.toLowerCase();
      return (
        name.includes(colourCode) &&
        (name.includes(designCode.toLowerCase()) || name.includes(designSlug))
      );
    });
  };

  const selectedCells = designs.flatMap((design) =>
    defaults.colours
      .filter(
        (colourCode) => !disabledCells.has(cellKey(design.code, colourCode)),
      )
      .map((colourCode) => ({ design, colourCode })),
  );
  const missingImages = selectedCells.filter(
    ({ design, colourCode }) =>
      !matchedFile(design.code, design.name, colourCode),
  );
  const totalUnits =
    selectedCells.length * sizes.length * defaults.stockPerVariant;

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
        imageFilename: matchedFile(design.code, design.name, colourCode)!.name,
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

      const failures: string[] = [];
      let done = 0;
      const queue = [...parsed.data.created];
      async function worker() {
        for (;;) {
          const entry = queue.shift();
          if (!entry) return;
          const file = files.find((f) => f.name === entry.imageFilename);
          if (!file) {
            failures.push(`${entry.slug}: image file missing`);
            continue;
          }
          const upload = await uploadCatalogProductMedia(
            entry.productId,
            {
              commandId: crypto.randomUUID(),
              altText: entry.altText,
              reason: "Bulk create product image",
            },
            file,
          );
          if (!upload.ok) {
            failures.push(`${entry.slug}: ${await errorMessage(upload)}`);
          }
          done += 1;
          setUploaded(done);
        }
      }
      await Promise.all([worker(), worker(), worker(), worker()]);
      await revalidateCatalogCache(
        parsed.data.created.map((entry) => entry.slug),
      );
      setStatus(
        failures.length
          ? `Created ${parsed.data.created.length} drafts; image failures: ${failures.join("; ")}`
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
                    const file = matchedFile(
                      design.code,
                      design.name,
                      colourCode,
                    );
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
          Drop all product images at once. Files match a cell when the filename
          contains the colour code and the design name/code, e.g.
          lkfm-kids-white-…-beep-beep-car-….png
        </p>
        <Input
          className="mt-3"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          onChange={(event) => setFiles(Array.from(event.target.files ?? []))}
        />
        <p className="mt-2 text-sm text-muted-foreground">
          {files.length} file(s) selected
        </p>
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
        <Button disabled={busy || !commit} onClick={runPublish}>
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
