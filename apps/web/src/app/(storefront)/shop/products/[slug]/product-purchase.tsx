"use client";

import type { CatalogSizeGuide } from "@lkfashionmart/contracts";
import type { CatalogProductDetail } from "@lkfashionmart/contracts/product-details";
import Image from "next/image";
import { Button, buttonVariants } from "@/components/ui/button";
import { AddToCart } from "@/features/cart/add-to-cart";
import { CURRENCY } from "@lkfashionmart/contracts";
import { ProductPrice } from "@/features/catalog/product-price";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  sendEcommerceEvent,
  variantEcommerceItem,
} from "@/features/analytics/gtm-ecommerce";
import { formatBdtPrice } from "@/lib/currency";
import { whatsappLink } from "@/lib/whatsapp";
import { OutOfStockStatus } from "@/features/catalog/out-of-stock-status";
import { sortSizes } from "@/features/storefront/brand-info";

type ProductVariant = CatalogProductDetail["variants"][number];

export function ProductPurchase({
  productId,
  productName,
  productUrl,
  supportPhone,
  messengerHref,
  variants,
  sizeGuide,
  initialColor,
  initialSize,
}: {
  productId: string;
  productName: string;
  productUrl: string;
  supportPhone: string | null;
  messengerHref: string | null;
  variants: ProductVariant[];
  sizeGuide: CatalogSizeGuide | null;
  initialColor?: string;
  initialSize?: string;
}) {
  const viewedItemKey = useRef<string | null>(null);
  const [selectionRequested, setSelectionRequested] = useState(false);
  const variantOptionsRef = useRef<HTMLDivElement>(null);
  const searchParams = useSearchParams();
  const hasAnyStock = variants.some(({ inStock }) => inStock);
  const inStockVariants = variants.filter(({ inStock }) => inStock);
  const onlyInStockVariant =
    inStockVariants.length === 1 ? inStockVariants[0] : undefined;
  const colors = uniqueOptions(variants.map(({ color }) => color));
  const color =
    findOption(colors, searchParams.get("color") ?? initialColor) ??
    findOption(colors, onlyInStockVariant?.color) ??
    (colors.length === 1 ? colors[0] : undefined) ??
    "";
  const sizeOrder = sizeGuide?.rows.map(({ sizeLabel }) => sizeLabel) ?? [];
  const initialSizeOptions = getSizeOptions(variants, color, sizeOrder);
  const isSizeInStock = (option: string) =>
    variants.some(
      (variant) =>
        (!color || sameOption(variant.color, color)) &&
        sameOption(variant.sizeLabel, option) &&
        variant.inStock,
    );
  const availableSizeOptions = color
    ? initialSizeOptions.filter(isSizeInStock)
    : [];
  const size =
    findOption(initialSizeOptions, searchParams.get("size") ?? initialSize) ??
    (availableSizeOptions.length === 1 ? availableSizeOptions[0] : undefined) ??
    (initialSizeOptions.length === 1 ? initialSizeOptions[0] : undefined) ??
    "";
  const matchingVariants = variants.filter(
    (variant) =>
      (!color || sameOption(variant.color, color)) &&
      (!size || sameOption(variant.sizeLabel, size)),
  );
  const selectedVariant =
    color && size
      ? matchingVariants.find(
          (variant) =>
            sameOption(variant.color, color) &&
            sameOption(variant.sizeLabel, size),
        )
      : undefined;
  const sizeOptions = getSizeOptions(variants, color, sizeOrder);
  const needsColor = colors.length > 1 && !color;
  const needsSize = sizeOptions.length > 1 && !size;
  const selectionPrompt = selectedVariant
    ? null
    : needsColor && needsSize
      ? "Select a color and size to continue."
      : needsColor
        ? "Select a color to continue."
        : needsSize
          ? "Select a size to continue."
          : null;
  const prices = [
    ...new Set(matchingVariants.map(({ price }) => price.amountBdt)),
  ].sort((left, right) => left - right);
  const displayedPrice =
    selectedVariant?.price ??
    (prices.length > 0 ? { amountBdt: prices[0]! } : null);
  const priceVaries = !selectedVariant && prices.length > 1;
  // Crossed regular price only when unambiguous for the displayed price:
  // the selected variant's, or the one regular price every matching variant
  // at that selling price shares (e.g. all sizes ৳250 / regular ৳320).
  const displayedCompareAtPrice = (() => {
    if (!displayedPrice) return null;
    if (selectedVariant) return selectedVariant.compareAtPrice;
    const regularPrices = [
      ...new Set(
        matchingVariants
          .filter(
            (variant) =>
              variant.price.amountBdt === displayedPrice.amountBdt &&
              variant.compareAtPrice !== null &&
              variant.compareAtPrice.amountBdt > displayedPrice.amountBdt,
          )
          .map((variant) => variant.compareAtPrice!.amountBdt),
      ),
    ];
    const everyMatchingVariantHasRegular = matchingVariants
      .filter((variant) => variant.price.amountBdt === displayedPrice.amountBdt)
      .every(
        (variant) =>
          variant.compareAtPrice !== null &&
          variant.compareAtPrice.amountBdt > displayedPrice.amountBdt,
      );
    return everyMatchingVariantHasRegular && regularPrices.length === 1
      ? { amountBdt: regularPrices[0]! }
      : null;
  })();
  // Report a concrete variant by its SKU, the canonical catalog id, so
  // the event matches a Meta/Google catalog item. No variant means no
  // feed row, so item_id is omitted instead of sending the product id.
  const viewedVariant = selectedVariant ?? inStockVariants[0] ?? variants[0];
  const viewItemPriceBdt = viewedVariant?.price.amountBdt ?? null;
  const viewItemVariant = viewedVariant
    ? `${viewedVariant.color} / ${viewedVariant.sizeLabel}`
    : undefined;
  const viewItemId = viewedVariant?.sku;
  const viewItemKey = `${productId}:${viewItemId ?? "no-variant"}`;
  // Sold-out picks ask about availability instead of placing an order.
  const whatsappSoldOut =
    !hasAnyStock || (selectedVariant ? !selectedVariant.inStock : false);
  const whatsappPageUrl = new URL(productUrl);
  if (color) whatsappPageUrl.searchParams.set("color", color);
  if (size) whatsappPageUrl.searchParams.set("size", size);
  const whatsappChoice = [color, size].filter(Boolean).join(", ");
  const whatsappHref = supportPhone
    ? whatsappLink(
        supportPhone,
        whatsappSoldOut
          ? [
              `Hi! Is ${productName}${whatsappChoice ? ` (${whatsappChoice})` : ""} available again?`,
              "",
              whatsappPageUrl.toString(),
            ]
          : [
              "Hi! I'd like to order:",
              "",
              productName,
              color ? `Color: ${color}` : null,
              size ? `Size: ${size}` : null,
              selectedVariant &&
                `Price: ${formatBdtPrice(selectedVariant.price)}`,
              "",
              whatsappPageUrl.toString(),
            ],
      )
    : null;
  function trackMessengerClick() {
    sendEcommerceEvent("generate_lead", {
      method: "messenger",
      currency: CURRENCY,
      value: selectedVariant?.price.amountBdt,
      items: [
        selectedVariant
          ? variantEcommerceItem({
              sku: selectedVariant.sku,
              itemName: productName,
              color: selectedVariant.color,
              sizeLabel: selectedVariant.sizeLabel,
              price: selectedVariant.price.amountBdt,
              quantity: 1,
            })
          : { item_name: productName, quantity: 1 },
      ],
    });
  }
  function trackWhatsappClick() {
    sendEcommerceEvent("generate_lead", {
      method: "whatsapp",
      currency: CURRENCY,
      value: selectedVariant?.price.amountBdt,
      items: [
        selectedVariant
          ? variantEcommerceItem({
              sku: selectedVariant.sku,
              itemName: productName,
              color: selectedVariant.color,
              sizeLabel: selectedVariant.sizeLabel,
              price: selectedVariant.price.amountBdt,
              quantity: 1,
            })
          : { item_name: productName, quantity: 1 },
      ],
    });
  }

  useEffect(() => {
    if (viewedItemKey.current === viewItemKey) return;
    const sent = sendEcommerceEvent("view_item", {
      currency: CURRENCY,
      ...(viewItemPriceBdt !== null ? { value: viewItemPriceBdt } : {}),
      items: [
        {
          ...(viewItemId ? { item_id: viewItemId } : {}),
          item_name: productName,
          ...(viewItemVariant ? { item_variant: viewItemVariant } : {}),
          ...(viewItemPriceBdt !== null ? { price: viewItemPriceBdt } : {}),
          quantity: 1,
        },
      ],
    });
    if (sent) viewedItemKey.current = viewItemKey;
  }, [
    productId,
    productName,
    viewItemId,
    viewItemKey,
    viewItemPriceBdt,
    viewItemVariant,
  ]);

  function selectColor(nextColor: string) {
    const nextSizes = getSizeOptions(variants, nextColor, sizeOrder);
    const nextSize =
      findOption(nextSizes, size) ??
      (nextSizes.length === 1 ? nextSizes[0] : undefined) ??
      "";
    updateVariantUrl(nextColor, nextSize);
  }

  function selectSize(nextSize: string) {
    const matchingColors = uniqueOptions(
      variants
        .filter(
          (variant) =>
            sameOption(variant.sizeLabel, nextSize) && variant.inStock,
        )
        .map(({ color: variantColor }) => variantColor),
    );
    const nextColor =
      findOption(matchingColors, color) ??
      (matchingColors.length === 1 ? matchingColors[0] : undefined) ??
      "";
    updateVariantUrl(nextColor, nextSize);
  }

  function focusVariantOptions() {
    setSelectionRequested(true);
    const options = variantOptionsRef.current;
    options?.scrollIntoView({ behavior: "smooth", block: "center" });
    options
      ?.querySelector<HTMLButtonElement>("button:not(:disabled)")
      ?.focus({ preventScroll: true });
  }

  if (variants.length === 0) return null;

  return (
    <div className="space-y-4">
      {displayedPrice && (
        <div aria-atomic="true" aria-live="polite">
          <ProductPrice
            compareAtPrice={displayedCompareAtPrice}
            price={displayedPrice}
            startingAt={priceVaries}
            size="prominent"
          />
        </div>
      )}

      <div
        className={`space-y-3 rounded-lg ${
          selectionRequested && selectionPrompt
            ? "outline-2 outline-offset-4 outline-destructive"
            : ""
        }`}
        ref={variantOptionsRef}
      >
        {colors.length === 1 ? (
          <p className="text-sm">
            <span className="font-medium">Color:</span> {colors[0]}
          </p>
        ) : (
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Color</legend>
            <div className="flex flex-wrap gap-2">
              {colors.map((option) => {
                const optionInStock = variants.some(
                  (variant) =>
                    sameOption(variant.color, option) && variant.inStock,
                );
                return (
                  <Button
                    aria-pressed={sameOption(color, option)}
                    disabled={!optionInStock}
                    key={option}
                    onClick={() => selectColor(option)}
                    type="button"
                    variant={sameOption(color, option) ? "default" : "outline"}
                  >
                    {option}
                    {!optionInStock && (
                      <span className="ml-1 text-xs">Stock out</span>
                    )}
                  </Button>
                );
              })}
            </div>
          </fieldset>
        )}

        {sizeOptions.length === 1 ? (
          <div className="flex flex-wrap items-center justify-between gap-x-4">
            <p className="text-sm">
              <span className="font-medium">Size:</span>{" "}
              {isSizeInStock(sizeOptions[0]!) ? (
                sizeOptions[0]
              ) : (
                <span className="text-muted-foreground/50 line-through">
                  {sizeOptions[0]}
                </span>
              )}
            </p>
          </div>
        ) : sizeOptions.length > 1 ? (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-x-4">
              <p className="text-sm font-medium" id="size-options-label">
                Size
              </p>
            </div>
            <div
              aria-labelledby="size-options-label"
              className="flex flex-wrap gap-2"
              role="group"
            >
              {sizeOptions.map((option) => {
                const optionInStock = isSizeInStock(option);
                return (
                  <span
                    className={
                      !optionInStock ? "cursor-not-allowed" : undefined
                    }
                    key={option}
                  >
                    <Button
                      aria-pressed={sameOption(size, option)}
                      className={
                        !optionInStock
                          ? "relative border-border/50 text-muted-foreground/50 disabled:opacity-100"
                          : undefined
                      }
                      disabled={!optionInStock}
                      onClick={() => selectSize(option)}
                      type="button"
                      variant={sameOption(size, option) ? "default" : "outline"}
                    >
                      {option}
                      {!optionInStock && (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-muted-foreground/40"
                        />
                      )}
                    </Button>
                  </span>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>

      {hasAnyStock && selectionPrompt && (
        <p
          className={`text-sm ${selectionRequested ? "font-medium text-destructive" : "text-muted-foreground"}`}
          role={selectionRequested ? "alert" : undefined}
        >
          {selectionPrompt}
        </p>
      )}
      {hasAnyStock && selectedVariant && !selectedVariant.inStock && (
        <p>
          <OutOfStockStatus />
        </p>
      )}
      {hasAnyStock ? (
        <AddToCart
          onVariantRequired={focusVariantOptions}
          stickyPrice={
            displayedPrice ? (
              <ProductPrice
                compareAtPrice={displayedCompareAtPrice}
                price={displayedPrice}
                startingAt={priceVaries}
                size="prominent"
              />
            ) : null
          }
          soldOut={Boolean(selectedVariant && !selectedVariant.inStock)}
          variantId={selectedVariant?.inStock ? selectedVariant.id : null}
          maxQuantity={selectedVariant?.availableQuantity}
        />
      ) : (
        <Button className="w-full" disabled size="lg" type="button">
          Sold out
        </Button>
      )}
      {(whatsappHref || messengerHref) && (
        <div
          className={`grid gap-3 ${whatsappHref && messengerHref ? "grid-cols-2" : "grid-cols-1"}`}
        >
          {whatsappHref && (
            <a
              className={buttonVariants({
                size: "lg",
                className:
                  "w-full bg-whatsapp text-white hover:bg-whatsapp hover:brightness-90",
              })}
              href={whatsappHref}
              onClick={trackWhatsappClick}
              rel="noopener noreferrer"
              target="_blank"
            >
              <Image
                alt=""
                aria-hidden="true"
                height={16}
                src="/whatsapp-glyph-white.svg"
                width={16}
              />
              {whatsappSoldOut ? "Ask WhatsApp" : "WhatsApp"}
            </a>
          )}
          {messengerHref && (
            <a
              className={buttonVariants({
                size: "lg",
                className: "w-full rounded-full text-white hover:brightness-90",
              })}
              href={messengerHref}
              onClick={trackMessengerClick}
              style={{
                backgroundColor: "#0084ff",
              }}
              rel="noopener noreferrer"
              target="_blank"
            >
              <svg
                aria-hidden="true"
                className="size-4 shrink-0"
                viewBox="0 0 512 512"
              >
                <path
                  d="M256 0C111.8 0 0 105.7 0 248.3 0 322.9 30.6 387.4 80.4 432c4.2 3.7 6.7 9 6.8 14.6l1.4 45.6c.3 11.3 9.8 20.2 21.1 19.8 2.6-.1 5.2-.7 7.6-1.7l50.8-22.4c4.3-1.9 9.2-2.2 13.7-1 23.4 6.4 48.2 9.9 74.1 9.9 144.2 0 256-105.7 256-248.3S400.2 0 256 0Z"
                  fill="#fff"
                />
                <path
                  d="m102.3 321 75.2-119.3c11.3-17.9 35-23.3 53-12 .9.6 1.8 1.2 2.6 1.8l59.8 44.9c5.5 4.1 13 4.1 18.5-.1l80.8-61.3c10.8-8.2 24.8 4.7 17.7 16.2l-75.3 119.2c-11.3 17.9-35 23.3-53 12-.9-.6-1.8-1.2-2.6-1.8l-59.8-44.9c-5.5-4.1-13-4.1-18.5.1l-80.8 61.3c-10.8 8.2-24.9-4.7-17.6-16Z"
                  fill="#0084ff"
                />
              </svg>
              Messenger
            </a>
          )}
        </div>
      )}
    </div>
  );
}

function getSizeOptions(
  variants: ProductVariant[],
  color: string,
  sizeOrder: string[],
): string[] {
  const options = uniqueOptions(
    variants
      .filter((variant) => !color || sameOption(variant.color, color))
      .map(({ sizeLabel }) => sizeLabel),
  );
  const order = new Map(
    sizeOrder.map((label, index) => [normalizeOption(label), index]),
  );
  return options.sort((left, right) => {
    const leftOrder = order.get(normalizeOption(left));
    const rightOrder = order.get(normalizeOption(right));
    if (leftOrder !== undefined && rightOrder !== undefined) {
      return leftOrder - rightOrder;
    }
    if (leftOrder !== undefined) return -1;
    if (rightOrder !== undefined) return 1;
    return sortSizes([left, right])[0] === left ? -1 : 1;
  });
}

function uniqueOptions(values: string[]): string[] {
  const options = new Map<string, string>();
  for (const value of values) {
    const normalized = normalizeOption(value);
    if (!options.has(normalized)) options.set(normalized, value);
  }
  return [...options.values()];
}

function findOption(options: string[], value?: string): string | undefined {
  if (!value) return undefined;
  return options.find((option) => sameOption(option, value));
}

function sameOption(left: string, right: string): boolean {
  return normalizeOption(left) === normalizeOption(right);
}

function normalizeOption(value: string): string {
  return value.trim().toLocaleLowerCase("en-US");
}

function updateVariantUrl(color: string, size: string) {
  const params = new URLSearchParams(window.location.search);
  if (color) params.set("color", color);
  else params.delete("color");
  if (size) params.set("size", size);
  else params.delete("size");
  const query = params.toString();
  window.history.replaceState(
    null,
    "",
    `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`,
  );
}
