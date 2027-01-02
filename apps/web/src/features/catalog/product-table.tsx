"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CatalogBulkSelectionResultSchema,
  MAX_BULK_ACTION_PRODUCTS,
  type CatalogBulkSelectionInput,
  type CatalogCategoryOption,
  type CatalogProductListQuery,
  type CatalogProductPage,
} from "@lkfashionmart/contracts";
import Image from "next/image";
import { AspectRatio } from "@/components/ui/aspect-ratio";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenuLinkItem } from "@/components/ui/dropdown-menu";
import {
  AdminDataTable,
  createDataTableColumnHelper,
} from "@/components/admin/admin-data-table";
import { BulkActionsBar } from "@/features/catalog/bulk-actions-bar";
import { ProductPrice } from "@/features/catalog/product-price";
import {
  managedProductMediaPreviewUrl,
  resolveBulkSelection,
} from "@/features/catalog/catalog-client";
import { formatDateTime } from "@/lib/date-time";
import { ImageOff, LoaderCircle, Pencil } from "lucide-react";

type CatalogProductRow = CatalogProductPage["products"][number];

const columnHelper = createDataTableColumnHelper<CatalogProductRow>();

const SELECTION_STORAGE_KEY = "lkfm-bulk-action-selection";

type ProductTableProps = {
  products: CatalogProductPage["products"];
  categoryOptions: CatalogCategoryOption[];
  query: CatalogProductListQuery;
  onRefresh: () => void;
  isRefreshing: boolean;
  page: Pick<
    CatalogProductPage,
    "limit" | "offset" | "hasMore" | "nextOffset"
  > | null;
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

export function ProductTable({
  products,
  categoryOptions,
  query,
  onRefresh,
  isRefreshing,
  page,
}: ProductTableProps) {
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [selectionLoaded, setSelectionLoaded] = useState(false);
  const [resolvingSelection, setResolvingSelection] = useState(false);
  const [selectionNotice, setSelectionNotice] = useState<{
    kind: "info" | "error";
    text: string;
  } | null>(null);

  // Restore after mount (not in the initializer) so server and first client
  // render agree; the selection then survives pagination and remounts.
  useEffect(() => {
    try {
      const saved = window.sessionStorage.getItem(SELECTION_STORAGE_KEY);
      if (saved) {
        const parsed: unknown = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const ids = parsed
            .filter(
              (id): id is string => typeof id === "string" && id.length > 0,
            )
            .slice(0, MAX_BULK_ACTION_PRODUCTS);
          if (ids.length > 0) {
            // Restore the persisted selection from sessionStorage.
            // eslint-disable-next-line react-hooks/set-state-in-effect
            setSelectedIds(new Set(ids));
          }
        }
      }
    } catch {
      // ignore storage failures; selection simply starts empty
    } finally {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setSelectionLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (!selectionLoaded) return;
    try {
      if (selectedIds.size === 0) {
        window.sessionStorage.removeItem(SELECTION_STORAGE_KEY);
      } else {
        window.sessionStorage.setItem(
          SELECTION_STORAGE_KEY,
          JSON.stringify([...selectedIds]),
        );
      }
    } catch {
      // ignore storage failures; selection still works for this mount
    }
  }, [selectedIds, selectionLoaded]);

  const selectedIdList = useMemo(() => [...selectedIds], [selectedIds]);
  function clearSelection() {
    setSelectedIds(new Set());
    setSelectionNotice(null);
  }

  async function selectAllMatching() {
    const input: CatalogBulkSelectionInput = {
      ...(query.search?.trim() ? { search: query.search.trim() } : {}),
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.status ? { status: query.status } : {}),
    };
    setResolvingSelection(true);
    setSelectionNotice(null);
    try {
      const response = await resolveBulkSelection(input);
      if (!response.ok) throw new Error(await errorMessage(response));
      const parsed = CatalogBulkSelectionResultSchema.safeParse(
        await response.json(),
      );
      if (!parsed.success) {
        throw new Error("Selection response was invalid.");
      }
      const { productIds, totalMatching, truncated } = parsed.data;
      if (totalMatching === 0) {
        setSelectionNotice({
          kind: "info",
          text: "No products match the current filter; selection unchanged.",
        });
        return;
      }
      setSelectedIds(new Set(productIds));
      setSelectionNotice({
        kind: "info",
        text: truncated
          ? `Selected the first ${productIds.length} of ${totalMatching} matching products (bulk limit ${MAX_BULK_ACTION_PRODUCTS}). Narrow the filter to reach the rest.`
          : `Selected all ${totalMatching} matching ${
              totalMatching === 1 ? "product" : "products"
            }.`,
      });
    } catch (caught) {
      setSelectionNotice({
        kind: "error",
        text:
          caught instanceof Error
            ? caught.message
            : "Could not resolve the matching products.",
      });
    } finally {
      setResolvingSelection(false);
    }
  }

  const columns = useMemo(
    () =>
      columnHelper.columns([
        columnHelper.accessor("name", {
          header: "Product",
          cell: ({ row }) => (
            <div className="flex min-w-0 items-center gap-3">
              <div className="w-12 shrink-0">
                {row.original.thumbnail ? (
                  <AspectRatio
                    aria-hidden="true"
                    className="overflow-hidden rounded-md border bg-muted"
                    ratio="square"
                  >
                    <Image
                      alt=""
                      className="object-cover"
                      fill
                      src={managedProductMediaPreviewUrl(
                        row.original.id,
                        row.original.thumbnail.mediaId,
                      )}
                      unoptimized
                    />
                  </AspectRatio>
                ) : (
                  <AspectRatio
                    aria-hidden="true"
                    className="grid place-items-center rounded-md border bg-muted text-muted-foreground"
                    ratio="square"
                  >
                    <ImageOff aria-hidden="true" className="size-4" />
                  </AspectRatio>
                )}
              </div>
              <div className="min-w-0 whitespace-normal">
                <p className="font-medium text-foreground">
                  {row.original.name}
                </p>
                {row.original.productType === "combo" && (
                  <Badge className="mt-1" variant="outline">
                    Combo
                  </Badge>
                )}
                <p className="break-all text-sm text-muted-foreground">
                  /{row.original.slug}
                </p>
              </div>
            </div>
          ),
        }),
        columnHelper.display({
          id: "category",
          header: "Category",
          cell: ({ row }) => row.original.category?.name ?? "Uncategorized",
        }),
        columnHelper.display({
          id: "price",
          header: "Price",
          meta: {
            align: "right",
            numeric: true,
          },
          cell: ({ row }) =>
            row.original.price ? (
              <div className="flex justify-end">
                <ProductPrice
                  compareAtPrice={row.original.compareAtPrice}
                  price={row.original.price}
                />
              </div>
            ) : (
              "Price not set"
            ),
        }),
        columnHelper.display({
          id: "status",
          header: "Status",
          cell: ({ row }) => (
            <Badge
              className={
                row.original.isPublished
                  ? "border-success/30 bg-success/10 text-success"
                  : ""
              }
              variant={row.original.isPublished ? "outline" : "secondary"}
            >
              {row.original.isPublished ? "Published" : "Draft"}
            </Badge>
          ),
        }),
        columnHelper.accessor("updatedAt", {
          header: "Updated",
          cell: ({ getValue }) => formatDateTime(getValue()),
        }),
      ]),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Button
          aria-busy={resolvingSelection}
          className="cursor-pointer"
          disabled={resolvingSelection}
          size="sm"
          type="button"
          variant="outline"
          onClick={() => void selectAllMatching()}
        >
          {resolvingSelection && (
            <LoaderCircle aria-hidden="true" className="animate-spin" />
          )}
          {resolvingSelection
            ? "Selecting…"
            : "Select all matching filter"}
        </Button>
        {selectedIds.size > 0 && (
          <>
            <p aria-live="polite" className="text-sm" role="status">
              {selectedIds.size} selected
            </p>
            <Button
              className="cursor-pointer"
              size="sm"
              type="button"
              variant="ghost"
              onClick={clearSelection}
            >
              Clear selection
            </Button>
          </>
        )}
        {selectionNotice && (
          <p
            aria-live="polite"
            className={
              selectionNotice.kind === "error"
                ? "text-sm text-destructive"
                : "text-sm text-muted-foreground"
            }
            role={selectionNotice.kind === "error" ? "alert" : "status"}
          >
            {selectionNotice.text}
          </p>
        )}
      </div>

      <AdminDataTable
        ariaLabel="Products"
        columns={columns}
        data={products}
        rowActions={(product) => (
          <DropdownMenuLinkItem
            closeOnClick
            href={`/admin/catalog/${encodeURIComponent(product.id)}/edit`}
          >
            <Pencil aria-hidden="true" className="size-4" />
            Edit product
          </DropdownMenuLinkItem>
        )}
        pathname="/admin/catalog"
        query={query}
        itemName="products"
        searchPlaceholder="Name, slug, or SKU"
        filters={[
          {
            name: "status",
            label: "Publication status",
            allLabel: "All statuses",
            value: query.status ?? "",
            options: [
              { value: "published", label: "Published" },
              { value: "draft", label: "Draft" },
            ],
          },
          {
            name: "categoryId",
            label: "Category",
            allLabel: "All categories",
            value: query.categoryId ?? "",
            options: categoryOptions
              .filter(({ isLeaf }) => isLeaf)
              .map(({ id, path }) => ({ value: id, label: path }))
              .concat({ value: "uncategorized", label: "Uncategorized" }),
          },
          {
            name: "sort",
            label: "Updated",
            allLabel: "Recently updated",
            value: query.sort ?? "",
            options: [
              { value: "updated-desc", label: "Recently updated" },
              { value: "updated-asc", label: "Oldest updated" },
            ],
          },
        ]}
        onRefresh={onRefresh}
        isRefreshing={isRefreshing}
        page={page}
        selection={{
          selectedIds,
          onSelectionChange: (next) => {
            setSelectionNotice(null);
            if (next.size > MAX_BULK_ACTION_PRODUCTS) {
              setSelectionNotice({
                kind: "error",
                text: `Selection is capped at ${MAX_BULK_ACTION_PRODUCTS} products for one bulk action.`,
              });
              setSelectedIds(
                new Set([...next].slice(0, MAX_BULK_ACTION_PRODUCTS)),
              );
              return;
            }
            setSelectedIds(next);
          },
        }}
      />

      <BulkActionsBar
        categoryOptions={categoryOptions}
        onClearSelection={clearSelection}
        onRefresh={onRefresh}
        selectedIds={selectedIdList}
      />
    </>
  );
}
