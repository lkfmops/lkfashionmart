"use client";

import { useCallback, useId, useMemo, useState } from "react";
import {
  CatalogBulkActionCommitResultSchema,
  CatalogBulkActionPreviewSchema,
  CatalogBulkActionUndoResultSchema,
  MAX_BULK_ACTION_PRODUCTS,
  type BulkActionItemStatus,
  type CatalogBulkActionCommitResult,
  type CatalogBulkActionInput,
  type CatalogBulkActionKind,
  type CatalogBulkActionPreview,
  type CatalogBulkActionUndoResult,
  type CatalogCategoryOption,
} from "@lkfashionmart/contracts";
import { LoaderCircle, Undo2, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  commitBulkAction,
  previewBulkAction,
  undoBulkAction,
} from "@/features/catalog/catalog-client";
import { revalidateCatalogCache } from "@/features/catalog/admin/catalog-cache-actions";

const MAX_RENDERED_ROWS = 50;

const ACTION_OPTIONS: { value: CatalogBulkActionKind; label: string }[] = [
  { value: "publish", label: "Publish" },
  { value: "unpublish", label: "Unpublish" },
  { value: "price", label: "Set price" },
  { value: "stock", label: "Adjust stock" },
  { value: "category", label: "Move category" },
];

const ACTION_LABELS: Record<CatalogBulkActionKind, string> = {
  publish: "Publish",
  unpublish: "Unpublish",
  price: "Set price",
  stock: "Adjust stock",
  category: "Move category",
};

const STATUS_RANK: Record<BulkActionItemStatus, number> = {
  blocked: 0,
  ready: 1,
  already: 2,
};

type CompareAtMode = "keep" | "clear" | "set";
type StockMode = "set" | "delta";
type ApplyMode = "ready-only" | "all-or-nothing";
type BusyState = "preview" | "commit" | "undo" | null;

type BulkActionsBarProps = {
  selectedIds: readonly string[];
  categoryOptions: CatalogCategoryOption[];
  onClearSelection: () => void;
  onRefresh: () => void;
};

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

function parseInteger(value: string): number | null {
  const trimmed = value.trim();
  if (!/^-?\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

function StatusBadge({ status }: { status: BulkActionItemStatus }) {
  if (status === "ready") {
    return (
      <Badge
        className="border-success/30 bg-success/10 text-success"
        variant="outline"
      >
        Ready
      </Badge>
    );
  }
  if (status === "blocked") {
    return <Badge variant="destructive">Blocked</Badge>;
  }
  return <Badge variant="secondary">Already</Badge>;
}

export function BulkActionsBar({
  selectedIds,
  categoryOptions,
  onClearSelection,
  onRefresh,
}: BulkActionsBarProps) {
  const uid = useId();
  const [action, setAction] = useState<CatalogBulkActionKind>("publish");
  const [priceBdt, setPriceBdt] = useState("");
  const [compareAtMode, setCompareAtMode] = useState<CompareAtMode>("keep");
  const [compareAtPriceBdt, setCompareAtPriceBdt] = useState("");
  const [stockMode, setStockMode] = useState<StockMode>("set");
  const [stockQuantity, setStockQuantity] = useState("");
  const [stockReason, setStockReason] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [clearSizeGuide, setClearSizeGuide] = useState(false);
  const [applyMode, setApplyMode] = useState<ApplyMode>("ready-only");

  // A preview is only valid for the exact selection it was built from;
  // deriving validity from the selection key invalidates it automatically
  // whenever the selection changes, with no effect needed.
  const [previewState, setPreviewState] = useState<{
    data: CatalogBulkActionPreview;
    input: CatalogBulkActionInput;
    idempotencyKey: string;
    selectionKey: string;
  } | null>(null);
  const [result, setResult] = useState<CatalogBulkActionCommitResult | null>(
    null,
  );
  const [resultSlugs, setResultSlugs] = useState<string[]>([]);
  const [undoResult, setUndoResult] =
    useState<CatalogBulkActionUndoResult | null>(null);
  const [busy, setBusy] = useState<BusyState>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");

  const leafCategories = useMemo(
    () =>
      categoryOptions.filter(
        (category) =>
          category.isLeaf &&
          (category.membershipRule ?? "manual") === "manual",
      ),
    [categoryOptions],
  );

  const invalidatePreview = useCallback(() => {
    setPreviewState(null);
  }, []);

  const selectionKey = useMemo(
    () => [...selectedIds].sort().join(","),
    [selectedIds],
  );
  const activePreview =
    previewState && previewState.selectionKey === selectionKey
      ? previewState
      : null;
  const preview = activePreview?.data ?? null;
  const previewInput = activePreview?.input ?? null;
  const idempotencyKey = activePreview?.idempotencyKey ?? null;

  const isBusy = busy !== null;
  const selectedCount = selectedIds.length;

  function changeAction(next: CatalogBulkActionKind) {
    setAction(next);
    invalidatePreview();
    setError(null);
  }

  function buildInput(): CatalogBulkActionInput | null {
    const productIds = [...selectedIds];
    if (productIds.length === 0) {
      setError("Select at least one product first.");
      return null;
    }
    if (productIds.length > MAX_BULK_ACTION_PRODUCTS) {
      setError(
        `Bulk actions are limited to ${MAX_BULK_ACTION_PRODUCTS} products; ${productIds.length} are selected.`,
      );
      return null;
    }

    switch (action) {
      case "publish":
        return { action: "publish", productIds };
      case "unpublish":
        return { action: "unpublish", productIds };
      case "price": {
        const price = parseInteger(priceBdt);
        if (price === null || price < 0) {
          setError("Enter a whole-number price of 0 or more (BDT).");
          return null;
        }
        if (compareAtMode === "set") {
          const compareAt = parseInteger(compareAtPriceBdt);
          if (compareAt === null || compareAt < 1) {
            setError(
              "Enter a whole-number compare-at price of 1 or more (BDT), or choose Keep/Clear.",
            );
            return null;
          }
          return {
            action,
            productIds,
            priceBdt: price,
            compareAt: { mode: "set", compareAtPriceBdt: compareAt },
          };
        }
        return {
          action,
          productIds,
          priceBdt: price,
          compareAt:
            compareAtMode === "keep" ? { mode: "keep" } : { mode: "clear" },
        };
      }
      case "stock": {
        const quantity = parseInteger(stockQuantity);
        if (quantity === null) {
          setError("Enter a whole-number stock quantity.");
          return null;
        }
        if (stockMode === "set" && quantity < 0) {
          setError("Stock to set cannot be negative.");
          return null;
        }
        if (stockMode === "delta" && quantity === 0) {
          setError(
            "Stock change cannot be 0; use a positive or negative amount.",
          );
          return null;
        }
        const reason = stockReason.trim();
        if (reason.length < 3) {
          setError("Give a stock reason of at least 3 characters.");
          return null;
        }
        return { action, productIds, mode: stockMode, quantity, reason };
      }
      case "category": {
        if (!categoryId) {
          setError("Choose the destination category.");
          return null;
        }
        return {
          action,
          productIds,
          categoryId,
          clearSizeGuideIfMismatch: clearSizeGuide,
        };
      }
    }
  }

  async function runPreview() {
    const input = buildInput();
    if (!input) return;
    setBusy("preview");
    setError(null);
    try {
      const response = await previewBulkAction(input);
      if (!response.ok) throw new Error(await errorMessage(response));
      const parsed = CatalogBulkActionPreviewSchema.safeParse(
        await response.json(),
      );
      if (!parsed.success) throw new Error("Preview response was invalid.");
      setPreviewState({
        data: parsed.data,
        input,
        // One key per preview: a commit retry of this preview reuses it, so
        // a repeated submit can never apply twice (stock deltas especially).
        idempotencyKey: crypto.randomUUID(),
        selectionKey,
      });
      setResult(null);
      setUndoResult(null);
      setResultSlugs([]);
      const { ready, blocked, already, total } = parsed.data.counts;
      setStatus(
        `Preview ready: ${ready} ready, ${blocked} blocked, ${already} already in state, ${total} total.`,
      );
    } catch (caught) {
      invalidatePreview();
      setError(caught instanceof Error ? caught.message : "Preview failed.");
    } finally {
      setBusy(null);
    }
  }

  async function runCommit() {
    if (!preview || !previewInput || !idempotencyKey) return;
    setBusy("commit");
    setError(null);
    try {
      const response = await commitBulkAction({
        input: previewInput,
        previewHash: preview.previewHash,
        idempotencyKey,
        applyMode,
      });
      if (!response.ok) throw new Error(await errorMessage(response));
      const parsed = CatalogBulkActionCommitResultSchema.safeParse(
        await response.json(),
      );
      if (!parsed.success) throw new Error("Commit response was invalid.");
      setResult(parsed.data);
      setResultSlugs(preview.items.map((item) => item.slug));
      setUndoResult(null);
      invalidatePreview();
      setStatus(
        `Applied ${parsed.data.applied}, blocked ${parsed.data.blocked}, already in state ${parsed.data.already}.`,
      );
      onClearSelection();
      onRefresh();
      try {
        await revalidateCatalogCache(preview.items.map((item) => item.slug));
      } catch {
        // The commit already succeeded; a cache refresh failure must not
        // report the batch as failed. The list refresh above still ran.
      }
    } catch (caught) {
      // Preview and idempotency key stay intact so retrying is safe.
      setError(caught instanceof Error ? caught.message : "Commit failed.");
    } finally {
      setBusy(null);
    }
  }

  async function runUndo() {
    if (!result) return;
    setBusy("undo");
    setError(null);
    try {
      const response = await undoBulkAction(result.batchId);
      if (!response.ok) throw new Error(await errorMessage(response));
      const parsed = CatalogBulkActionUndoResultSchema.safeParse(
        await response.json(),
      );
      if (!parsed.success) throw new Error("Undo response was invalid.");
      setUndoResult(parsed.data);
      setStatus(
        parsed.data.failures.length > 0
          ? `Undone ${parsed.data.undone}; ${parsed.data.failures.length} could not be undone.`
          : `Batch undone: ${parsed.data.undone} products restored.`,
      );
      onRefresh();
      try {
        await revalidateCatalogCache(resultSlugs);
      } catch {
        // See commit: undo already succeeded server-side.
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Undo failed.");
    } finally {
      setBusy(null);
    }
  }

  function dismissResult() {
    setResult(null);
    setUndoResult(null);
    setResultSlugs([]);
  }

  const previewItems = useMemo(() => {
    if (!preview) return [];
    return [...preview.items].sort(
      (a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status],
    );
  }, [preview]);

  const commitBlockedReason = !preview
    ? null
    : preview.counts.ready === 0
      ? "Nothing is ready to apply."
      : applyMode === "all-or-nothing" && preview.counts.blocked > 0
        ? "All-or-nothing cannot apply while products are blocked. Fix them or switch to Ready only."
        : null;
  const canCommit = preview !== null && commitBlockedReason === null && !isBusy;

  if (selectedCount === 0 && !result && !error) return null;

  return (
    <section
      aria-label="Bulk actions"
      className="sticky bottom-4 z-30 mt-4 rounded-xl border border-border bg-card shadow-lg"
    >
      <p aria-live="polite" className="sr-only" role="status">
        {status}
      </p>

      {error && (
        <div
          className="flex items-start justify-between gap-3 border-b border-border px-4 py-3 text-sm text-destructive"
          role="alert"
        >
          <p>{error}</p>
          <Button
            aria-label="Dismiss error"
            className="cursor-pointer"
            size="icon-xs"
            type="button"
            variant="ghost"
            onClick={() => setError(null)}
          >
            <X aria-hidden="true" />
          </Button>
        </div>
      )}

      {result && (
        <div className="border-b border-border px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-medium">
              {ACTION_LABELS[result.action]} applied to {result.applied}{" "}
              {result.applied === 1 ? "product" : "products"}
            </p>
            <Badge
              className="border-success/30 bg-success/10 text-success"
              variant="outline"
            >
              Applied {result.applied}
            </Badge>
            <Badge variant={result.blocked > 0 ? "destructive" : "secondary"}>
              Blocked {result.blocked}
            </Badge>
            <Badge variant="secondary">Already {result.already}</Badge>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <Button
                aria-busy={busy === "undo"}
                className="cursor-pointer"
                disabled={
                  isBusy ||
                  (undoResult !== null && undoResult.failures.length === 0)
                }
                size="sm"
                type="button"
                variant="outline"
                onClick={() => void runUndo()}
              >
                {busy === "undo" ? (
                  <LoaderCircle aria-hidden="true" className="animate-spin" />
                ) : (
                  <Undo2 aria-hidden="true" />
                )}
                {undoResult && undoResult.failures.length === 0
                  ? "Batch undone"
                  : undoResult
                    ? "Retry undo"
                    : "Undo batch"}
              </Button>
              <Button
                className="cursor-pointer"
                disabled={isBusy}
                size="sm"
                type="button"
                variant="ghost"
                onClick={dismissResult}
              >
                Dismiss
              </Button>
            </div>
          </div>
          {result.replayed && (
            <p className="mt-1 text-sm text-muted-foreground">
              This batch was already applied earlier; nothing was applied
              twice.
            </p>
          )}
          {result.failures.length > 0 && (
            <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-sm text-destructive">
              {result.failures.slice(0, MAX_RENDERED_ROWS).map((failure) => (
                <li key={failure.productId}>
                  {failure.title} — {failure.reason}
                </li>
              ))}
              {result.failures.length > MAX_RENDERED_ROWS && (
                <li className="text-muted-foreground">
                  …and {result.failures.length - MAX_RENDERED_ROWS} more
                  failures not shown.
                </li>
              )}
            </ul>
          )}
          {undoResult && (
            <div className="mt-2 text-sm">
              <p>
                Undone {undoResult.undone}{" "}
                {undoResult.undone === 1 ? "product" : "products"}.
              </p>
              {undoResult.failures.length > 0 && (
                <ul className="mt-1 max-h-40 space-y-1 overflow-y-auto text-destructive">
                  {undoResult.failures
                    .slice(0, MAX_RENDERED_ROWS)
                    .map((failure) => (
                      <li key={failure.productId}>
                        {failure.title} — {failure.reason}
                      </li>
                    ))}
                  {undoResult.failures.length > MAX_RENDERED_ROWS && (
                    <li className="text-muted-foreground">
                      …and {undoResult.failures.length - MAX_RENDERED_ROWS}{" "}
                      more undo failures not shown.
                    </li>
                  )}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      {preview && (
        <div className="border-b border-border px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-medium">
              Preview — {ACTION_LABELS[preview.action]}
            </p>
            <Badge
              className="border-success/30 bg-success/10 text-success"
              variant="outline"
            >
              Ready {preview.counts.ready}
            </Badge>
            <Badge
              variant={preview.counts.blocked > 0 ? "destructive" : "secondary"}
            >
              Blocked {preview.counts.blocked}
            </Badge>
            <Badge variant="secondary">Already {preview.counts.already}</Badge>
            <Badge variant="outline">Total {preview.counts.total}</Badge>
          </div>
          <div className="mt-2 max-h-64 overflow-auto rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/50 text-left">
                  <th className="px-3 py-2 font-medium" scope="col">
                    Product
                  </th>
                  <th className="px-3 py-2 font-medium" scope="col">
                    Status
                  </th>
                  <th className="px-3 py-2 font-medium" scope="col">
                    Change / reason
                  </th>
                </tr>
              </thead>
              <tbody>
                {previewItems.slice(0, MAX_RENDERED_ROWS).map((item) => (
                  <tr
                    className="border-b border-border last:border-0"
                    key={item.productId}
                  >
                    <td className="px-3 py-2 align-top">
                      <span className="font-medium">{item.title}</span>
                      <span className="block break-all text-muted-foreground">
                        /{item.slug}
                      </span>
                    </td>
                    <td className="px-3 py-2 align-top">
                      <StatusBadge status={item.status} />
                    </td>
                    <td className="px-3 py-2 align-top whitespace-normal">
                      {item.diff.length > 0 && (
                        <ul className="space-y-0.5">
                          {item.diff.map((line, index) => (
                            <li key={`${index}:${line}`}>{line}</li>
                          ))}
                        </ul>
                      )}
                      {item.reason && (
                        <p
                          className={
                            item.status === "blocked"
                              ? "text-destructive"
                              : "text-muted-foreground"
                          }
                        >
                          {item.reason}
                        </p>
                      )}
                      {item.diff.length === 0 && !item.reason && (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {previewItems.length > MAX_RENDERED_ROWS && (
            <p className="mt-1 text-sm text-muted-foreground">
              Showing first {MAX_RENDERED_ROWS} of {previewItems.length}{" "}
              products (blocked first); counts above cover all{" "}
              {preview.counts.total}.
            </p>
          )}
        </div>
      )}

      {selectedCount > 0 && (
        <div className="flex flex-wrap items-end gap-3 px-4 py-3">
          <div className="flex items-center gap-2 pb-1">
            <p aria-live="polite" className="text-sm font-medium" role="status">
              {selectedCount} selected
            </p>
            <Button
              className="cursor-pointer"
              disabled={isBusy}
              size="sm"
              type="button"
              variant="ghost"
              onClick={onClearSelection}
            >
              Clear
            </Button>
          </div>

          <div>
            <span
              className="mb-1 block text-sm font-medium"
              id={`${uid}-action-label`}
            >
              Action
            </span>
            <Select
              disabled={isBusy}
              items={ACTION_OPTIONS}
              value={action}
              onValueChange={(value) => {
                const next = ACTION_OPTIONS.find(
                  (option) => option.value === value,
                );
                if (next) changeAction(next.value);
              }}
            >
              <SelectTrigger
                aria-labelledby={`${uid}-action-label`}
                className="h-9 w-44 cursor-pointer"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="start">
                {ACTION_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {(action === "publish" || action === "unpublish") && (
            <p className="max-w-xs pb-2 text-sm text-muted-foreground">
              {action === "publish"
                ? "Products not ready to publish will be listed as blocked in the preview."
                : "Published products will move back to draft; drafts stay unchanged."}
            </p>
          )}

          {action === "price" && (
            <>
              <div>
                <label
                  className="mb-1 block text-sm font-medium"
                  htmlFor={`${uid}-price`}
                >
                  Price (৳)
                </label>
                <Input
                  autoComplete="off"
                  className="h-9 w-28"
                  disabled={isBusy}
                  id={`${uid}-price`}
                  inputMode="numeric"
                  placeholder="e.g. 340"
                  value={priceBdt}
                  onChange={(event) => {
                    setPriceBdt(event.target.value);
                    invalidatePreview();
                  }}
                />
              </div>
              <div>
                <span
                  className="mb-1 block text-sm font-medium"
                  id={`${uid}-compare-label`}
                >
                  Compare-at price
                </span>
                <Select
                  disabled={isBusy}
                  items={[
                    { value: "keep", label: "Keep current" },
                    { value: "clear", label: "Clear" },
                    { value: "set", label: "Set to…" },
                  ]}
                  value={compareAtMode}
                  onValueChange={(value) => {
                    if (
                      value === "keep" ||
                      value === "clear" ||
                      value === "set"
                    ) {
                      setCompareAtMode(value);
                      invalidatePreview();
                    }
                  }}
                >
                  <SelectTrigger
                    aria-labelledby={`${uid}-compare-label`}
                    className="h-9 w-40 cursor-pointer"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent align="start">
                    <SelectItem value="keep">Keep current</SelectItem>
                    <SelectItem value="clear">Clear</SelectItem>
                    <SelectItem value="set">Set to…</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {compareAtMode === "set" && (
                <div>
                  <label
                    className="mb-1 block text-sm font-medium"
                    htmlFor={`${uid}-compare-price`}
                  >
                    Compare-at (৳)
                  </label>
                  <Input
                    autoComplete="off"
                    className="h-9 w-28"
                    disabled={isBusy}
                    id={`${uid}-compare-price`}
                    inputMode="numeric"
                    placeholder="e.g. 450"
                    value={compareAtPriceBdt}
                    onChange={(event) => {
                      setCompareAtPriceBdt(event.target.value);
                      invalidatePreview();
                    }}
                  />
                </div>
              )}
            </>
          )}

          {action === "stock" && (
            <>
              <div>
                <span
                  className="mb-1 block text-sm font-medium"
                  id={`${uid}-stock-mode-label`}
                >
                  Stock mode
                </span>
                <Select
                  disabled={isBusy}
                  items={[
                    { value: "set", label: "Set stock to" },
                    { value: "delta", label: "Add / remove" },
                  ]}
                  value={stockMode}
                  onValueChange={(value) => {
                    if (value === "set" || value === "delta") {
                      setStockMode(value);
                      invalidatePreview();
                    }
                  }}
                >
                  <SelectTrigger
                    aria-labelledby={`${uid}-stock-mode-label`}
                    className="h-9 w-40 cursor-pointer"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent align="start">
                    <SelectItem value="set">Set stock to</SelectItem>
                    <SelectItem value="delta">Add / remove</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label
                  className="mb-1 block text-sm font-medium"
                  htmlFor={`${uid}-stock-quantity`}
                >
                  {stockMode === "set" ? "Quantity" : "Change (+/−)"}
                </label>
                <Input
                  autoComplete="off"
                  className="h-9 w-28"
                  disabled={isBusy}
                  id={`${uid}-stock-quantity`}
                  inputMode="numeric"
                  placeholder={stockMode === "set" ? "e.g. 100" : "e.g. -5"}
                  value={stockQuantity}
                  onChange={(event) => {
                    setStockQuantity(event.target.value);
                    invalidatePreview();
                  }}
                />
              </div>
              <div className="min-w-48 flex-1">
                <label
                  className="mb-1 block text-sm font-medium"
                  htmlFor={`${uid}-stock-reason`}
                >
                  Reason <span className="text-destructive">*</span>
                </label>
                <Input
                  autoComplete="off"
                  className="h-9"
                  disabled={isBusy}
                  id={`${uid}-stock-reason`}
                  placeholder="e.g. Warehouse recount"
                  value={stockReason}
                  onChange={(event) => {
                    setStockReason(event.target.value);
                    invalidatePreview();
                  }}
                />
              </div>
            </>
          )}

          {action === "category" && (
            <>
              <div>
                <span
                  className="mb-1 block text-sm font-medium"
                  id={`${uid}-category-label`}
                >
                  Destination category
                </span>
                <Select
                  disabled={isBusy}
                  items={leafCategories.map((category) => ({
                    value: category.id,
                    label: category.path,
                  }))}
                  value={categoryId || null}
                  onValueChange={(value) => {
                    if (typeof value === "string") {
                      setCategoryId(value);
                      invalidatePreview();
                    }
                  }}
                >
                  <SelectTrigger
                    aria-labelledby={`${uid}-category-label`}
                    className="h-9 w-64 max-w-full cursor-pointer"
                  >
                    <SelectValue placeholder="Choose category" />
                  </SelectTrigger>
                  <SelectContent align="start">
                    {leafCategories.map((category) => (
                      <SelectItem key={category.id} value={category.id}>
                        {category.path}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <label className="flex cursor-pointer items-center gap-2 pb-2 text-sm">
                <Checkbox
                  checked={clearSizeGuide}
                  className="cursor-pointer"
                  disabled={isBusy}
                  onCheckedChange={(checked) => {
                    setClearSizeGuide(checked === true);
                    invalidatePreview();
                  }}
                />
                Clear size guide if it does not match the new category
              </label>
            </>
          )}

          <div className="ml-auto flex flex-wrap items-end gap-2">
            {preview && (
              <div>
                <span
                  className="mb-1 block text-sm font-medium"
                  id={`${uid}-apply-mode-label`}
                >
                  Apply mode
                </span>
                <Select
                  disabled={isBusy}
                  items={[
                    { value: "ready-only", label: "Ready only" },
                    { value: "all-or-nothing", label: "All or nothing" },
                  ]}
                  value={applyMode}
                  onValueChange={(value) => {
                    if (value === "ready-only" || value === "all-or-nothing") {
                      setApplyMode(value);
                    }
                  }}
                >
                  <SelectTrigger
                    aria-labelledby={`${uid}-apply-mode-label`}
                    className="h-9 w-44 cursor-pointer"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent align="start">
                    <SelectItem value="ready-only">Ready only</SelectItem>
                    <SelectItem value="all-or-nothing">
                      All or nothing
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
            <Button
              aria-busy={busy === "preview"}
              className="h-9 cursor-pointer"
              disabled={isBusy}
              type="button"
              variant="outline"
              onClick={() => void runPreview()}
            >
              {busy === "preview" && (
                <LoaderCircle aria-hidden="true" className="animate-spin" />
              )}
              {busy === "preview" ? "Previewing…" : "Preview"}
            </Button>
            {preview && (
              <Button
                aria-busy={busy === "commit"}
                aria-describedby={
                  commitBlockedReason ? `${uid}-commit-hint` : undefined
                }
                className="h-9 cursor-pointer"
                disabled={!canCommit}
                type="button"
                onClick={() => void runCommit()}
              >
                {busy === "commit" && (
                  <LoaderCircle aria-hidden="true" className="animate-spin" />
                )}
                {busy === "commit"
                  ? "Applying…"
                  : `Apply ${ACTION_LABELS[preview.action].toLowerCase()} (${preview.counts.ready} ready)`}
              </Button>
            )}
          </div>

          {preview && commitBlockedReason && (
            <p
              className="w-full text-sm text-muted-foreground"
              id={`${uid}-commit-hint`}
            >
              {commitBlockedReason}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
