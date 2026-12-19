"use client";

import Image from "next/image";
import { useState } from "react";
import { ImageOff } from "lucide-react";
import type { CatalogPublishedProductListItem } from "@lkfashionmart/contracts";

type CardImage = CatalogPublishedProductListItem["images"][number];
type LoadState = "pending" | "loaded" | "failed";

/**
 * The card's main image and optional hover image.
 *
 * The main image only gives way to the hover image once the hover image has
 * actually loaded, so a slow or failed hover image never blanks the card. If
 * the main image fails, a loaded hover image takes its place; if both fail,
 * a neutral placeholder is shown. Without JavaScript the main image simply
 * stays visible.
 */
export function ProductCardImage({
  primary,
  secondary,
  eager = false,
}: {
  primary: CardImage;
  secondary?: CardImage;
  eager?: boolean;
}) {
  const [primaryState, setPrimaryState] = useState<LoadState>("pending");
  const [secondaryState, setSecondaryState] = useState<LoadState>("pending");

  const secondaryReady = secondary !== undefined && secondaryState === "loaded";
  const primaryFailed = primaryState === "failed";
  // When the main image fails, the hover image (if it loaded) is shown instead.
  const secondaryIsMain = primaryFailed && secondaryReady;
  const canSwap = !primaryFailed && secondaryReady;
  const nothingToShow =
    primaryFailed && (secondary === undefined || secondaryState === "failed");

  return (
    <>
      {!primaryFailed && (
        <Image
          alt={primary.altText}
          className={`h-full w-full object-cover ${canSwap ? "transition-opacity duration-300 motion-reduce:transition-none group-hover/image:opacity-0 group-focus-visible/image:opacity-0" : ""}`}
          data-card-image="primary"
          data-load-state={primaryState}
          height={primary.card.height}
          loading={eager ? "eager" : undefined}
          onError={() => setPrimaryState("failed")}
          onLoad={() => setPrimaryState("loaded")}
          src={primary.card.src}
          unoptimized
          width={primary.card.width}
        />
      )}
      {secondary && secondaryState !== "failed" && (
        <Image
          alt={secondaryIsMain ? secondary.altText : ""}
          aria-hidden={secondaryIsMain ? undefined : true}
          className={`absolute inset-0 h-full w-full object-cover ${
            secondaryIsMain
              ? "opacity-100"
              : canSwap
                ? "opacity-0 transition-opacity duration-300 motion-reduce:transition-none group-hover/image:opacity-100 group-focus-visible/image:opacity-100"
                : "opacity-0"
          }`}
          data-card-image="secondary"
          data-load-state={secondaryState}
          height={secondary.card.height}
          onError={() => setSecondaryState("failed")}
          onLoad={() => setSecondaryState("loaded")}
          src={secondary.card.src}
          unoptimized
          width={secondary.card.width}
        />
      )}
      {nothingToShow && (
        <span
          className="absolute inset-0 grid place-items-center text-muted-foreground"
          data-card-image="placeholder"
        >
          <ImageOff aria-hidden="true" className="size-8" />
        </span>
      )}
    </>
  );
}
