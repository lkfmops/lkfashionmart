"use client";

import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CatalogProductDetail } from "@lkfashionmart/contracts/product-details";
import { Expand, ImageOff, ZoomIn } from "lucide-react";
import { AspectRatio } from "@/components/ui/aspect-ratio";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
  type CarouselApi,
} from "@/components/ui/carousel";

type ProductImage = CatalogProductDetail["images"][number];
type ProductVariant = CatalogProductDetail["variants"][number];

export function ProductGallery({
  images,
  productName,
  variants,
}: {
  images: ProductImage[];
  productName: string;
  variants: ProductVariant[];
}) {
  const searchParams = useSearchParams();
  const selectedColor = searchParams.get("color");
  const selectedSize = searchParams.get("size");
  const [api, setApi] = useState<CarouselApi>();
  const [enlarged, setEnlarged] = useState(false);
  // Tap (not swipe) on the mobile image opens the enlarged sheet.
  const pointerStartX = useRef<number | null>(null);
  // Image URLs that failed to load; they show a placeholder instead of a gap.
  const [failedSources, setFailedSources] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const markFailed = (src: string) =>
    setFailedSources((current) =>
      current.has(src) ? current : new Set(current).add(src),
    );
  // Detail derivatives can take seconds on first generation; the small
  // card derivative (already used in grids) paints instantly underneath
  // so the tile never flashes blank or "Image unavailable" while loading.
  const [loadedSources, setLoadedSources] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const markLoaded = (src: string) =>
    setLoadedSources((current) =>
      current.has(src) ? current : new Set(current).add(src),
    );
  const matchingVariantIds = useMemo(
    () =>
      new Set(
        variants
          .filter(
            (variant) =>
              (!selectedColor || sameOption(variant.color, selectedColor)) &&
              (!selectedSize || sameOption(variant.sizeLabel, selectedSize)),
          )
          .map(({ id }) => id),
      ),
    [selectedColor, selectedSize, variants],
  );
  const variantImages = useMemo(
    () =>
      images.filter(
        (image) => image.variantId && matchingVariantIds.has(image.variantId),
      ),
    [images, matchingVariantIds],
  );
  const visibleImages = useMemo(
    () =>
      variantImages.length > 0
        ? [
            ...variantImages,
            ...images.filter((image) => image.variantId === null),
          ]
        : images,
    [images, variantImages],
  );
  const selectionKey = `${selectedColor ?? ""}\u0000${selectedSize ?? ""}`;
  const [manualSelection, setManualSelection] = useState<{
    selectionKey: string;
    imageId: string;
  } | null>(null);
  const defaultImageId =
    !selectedColor && !selectedSize
      ? images[0]?.id
      : (variantImages[0]?.id ??
        images.find((image) => image.variantId === null)?.id ??
        images[0]?.id);
  const selectedImageId =
    manualSelection?.selectionKey === selectionKey
      ? manualSelection.imageId
      : defaultImageId;
  const selectedImage =
    visibleImages.find(({ id }) => id === selectedImageId) ?? visibleImages[0];
  const selectedImageIndex = Math.max(
    visibleImages.findIndex(({ id }) => id === selectedImage?.id),
    0,
  );
  useEffect(() => {
    if (!api) return;

    const updateSelection = () => {
      const image = visibleImages[api.selectedScrollSnap()];
      if (image) {
        setManualSelection({ selectionKey, imageId: image.id });
      }
    };

    api.on("select", updateSelection);
    return () => {
      api.off("select", updateSelection);
    };
  }, [api, selectionKey, visibleImages]);

  useEffect(() => {
    if (!api || !selectedImage) return;
    if (api.selectedScrollSnap() !== selectedImageIndex) {
      api.scrollTo(selectedImageIndex);
    }
  }, [api, selectedImage, selectedImageIndex]);

  if (!selectedImage) return null;

  return (
    <>
      {/* Desktop: Arienti-style two-column gallery grid — every admin
          image visible while scrolling, click to enlarge. Mobile keeps
          the swipe carousel below. Same images/data, layout only. */}
      <section
        aria-label={`${productName} product images`}
        className="hidden min-w-0 grid-cols-2 gap-1.5 lg:grid"
      >
        {visibleImages.map((image, index) => (
          <button
            aria-label={`View image ${index + 1} full screen: ${image.altText}`}
            className={`group relative block aspect-square overflow-hidden bg-white outline-none focus-visible:ring-3 focus-visible:ring-ring/50 ${
              visibleImages.length % 2 === 1 &&
              index === visibleImages.length - 1
                ? "col-span-2 w-1/2 justify-self-center"
                : ""
            }`}
            key={image.id}
            onClick={() => {
              setManualSelection({ selectionKey, imageId: image.id });
              setEnlarged(true);
            }}
            type="button"
          >
            {failedSources.has(image.detail.src) ? (
              <ImageUnavailable altText={image.altText} />
            ) : (
              <>
                <Image
                  alt=""
                  aria-hidden="true"
                  className="object-contain"
                  fill
                  loading={index === 0 ? "eager" : "lazy"}
                  sizes="(min-width: 1024px) 35vw, 100vw"
                  src={image.card.src}
                  unoptimized
                />
                <Image
                  alt={image.altText}
                  className={`object-contain transition duration-300 group-hover:scale-[1.02] ${
                    loadedSources.has(image.detail.src)
                      ? "opacity-100"
                      : "opacity-0"
                  }`}
                  fetchPriority={index === 0 ? "high" : "auto"}
                  fill
                  loading={index === 0 ? "eager" : "lazy"}
                  onError={() => markFailed(image.detail.src)}
                  onLoad={() => markLoaded(image.detail.src)}
                  sizes="(min-width: 1536px) 435px, (min-width: 1280px) 370px, (min-width: 1024px) 29vw, 100vw"
                  src={image.detail.src}
                />
              </>
            )}
            <span className="absolute bottom-3 left-3 grid size-8 place-items-center rounded-full bg-background/85 text-foreground/70 shadow-sm">
              <ZoomIn aria-hidden="true" className="size-4" />
            </span>
          </button>
        ))}
      </section>
      <section className="flex min-w-0 gap-2 lg:hidden">
        {visibleImages.length > 1 && (
          // The strip takes the main image's height and scrolls within it.
          <div className="relative hidden w-14 shrink-0 sm:block">
            <ul
              aria-label="Choose a product image"
              className="no-scrollbar absolute inset-0 flex flex-col gap-2 overflow-y-auto lg:gap-3"
            >
              {visibleImages.map((image, index) => (
                <li className="shrink-0" key={image.id}>
                  <button
                    aria-label={`Show image ${index + 1}: ${image.altText}`}
                    aria-pressed={selectedImage.id === image.id}
                    className={`block aspect-square w-14 overflow-hidden rounded-md border bg-white outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 ${
                      selectedImage.id === image.id
                        ? "border-primary"
                        : "border-border hover:border-foreground/40"
                    }`}
                    onClick={() =>
                      setManualSelection({ selectionKey, imageId: image.id })
                    }
                    type="button"
                  >
                    {failedSources.has(image.card.src) ? (
                      <span className="grid size-full place-items-center text-muted-foreground">
                        <ImageOff aria-hidden="true" className="size-5" />
                      </span>
                    ) : (
                      <Image
                        alt=""
                        className="h-full w-full object-contain"
                        height={image.card.height}
                        loading="lazy"
                        onError={() => markFailed(image.card.src)}
                        src={image.card.src}
                        unoptimized
                        width={image.card.width}
                      />
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <Carousel
          aria-label={`${productName} product images`}
          className="relative min-w-0 flex-1"
          opts={{ align: "start" }}
          setApi={setApi}
        >
          <CarouselContent className="-ml-0">
            {visibleImages.map((image, index) => (
              <CarouselItem
                aria-label={`Image ${index + 1} of ${visibleImages.length}`}
                className="pl-0"
                key={image.id}
              >
                <button
                  aria-label={`View image ${index + 1} full screen: ${image.altText}`}
                  className="block w-full cursor-zoom-in outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                  onClick={(event) => {
                    // A swipe ends in a click in some browsers; only a
                    // near-stationary tap opens the enlarged view.
                    if (
                      pointerStartX.current !== null &&
                      Math.abs(event.clientX - pointerStartX.current) > 10
                    ) {
                      return;
                    }
                    setManualSelection({ selectionKey, imageId: image.id });
                    setEnlarged(true);
                  }}
                  onPointerDown={(event) => {
                    pointerStartX.current = event.clientX;
                  }}
                  type="button"
                >
                  <AspectRatio
                    className="relative overflow-hidden rounded-lg bg-white"
                    ratio="square"
                  >
                    {failedSources.has(image.detail.src) ? (
                      <ImageUnavailable altText={image.altText} />
                    ) : (
                      <>
                        <Image
                          alt=""
                          aria-hidden="true"
                          className="object-contain"
                          fill
                          loading={index === 0 ? "eager" : "lazy"}
                          sizes="100vw"
                          src={image.card.src}
                          unoptimized
                        />
                        <Image
                          alt={image.altText}
                          className={`object-contain transition-opacity duration-300 ${
                            loadedSources.has(image.detail.src)
                              ? "opacity-100"
                              : "opacity-0"
                          }`}
                          fetchPriority={
                            index === selectedImageIndex ? "high" : "auto"
                          }
                          fill
                          loading={
                            index === selectedImageIndex ? "eager" : "lazy"
                          }
                          onError={() => markFailed(image.detail.src)}
                          onLoad={() => markLoaded(image.detail.src)}
                          sizes="(min-width: 640px) calc(100vw - 6.5rem), 100vw"
                          src={image.detail.src}
                        />
                      </>
                    )}
                  </AspectRatio>
                </button>
              </CarouselItem>
            ))}
          </CarouselContent>
          {visibleImages.length > 1 && (
            <>
              <CarouselPrevious
                aria-label="Previous product image"
                className="left-3 border-0 bg-background/85 text-foreground shadow hover:bg-background"
              />
              <CarouselNext
                aria-label="Next product image"
                className="right-3 border-0 bg-background/85 text-foreground shadow hover:bg-background"
              />
            </>
          )}
          <span aria-atomic="true" aria-live="polite" className="sr-only">
            Image {selectedImageIndex + 1} of {visibleImages.length}
          </span>
          <Button
            aria-label={`View image ${selectedImageIndex + 1} full screen`}
            className="absolute top-3 right-3 size-11 border-0 bg-background/85 text-foreground shadow hover:bg-background"
            onClick={() => setEnlarged(true)}
            type="button"
            variant="outline"
          >
            <Expand aria-hidden="true" className="size-5" />
          </Button>
        </Carousel>
        <Sheet onOpenChange={setEnlarged} open={enlarged}>
          <SheetContent
            className="h-dvh max-h-dvh gap-0 p-0 data-[side=bottom]:h-dvh"
            side="bottom"
          >
            <SheetTitle className="sr-only">{productName}</SheetTitle>
            <SheetDescription className="sr-only">
              {selectedImage.altText}. Pinch or use browser zoom to enlarge.
            </SheetDescription>
            <div className="relative min-h-0 flex-1 overflow-auto bg-background">
              {failedSources.has(selectedImage.detail.src) ? (
                <ImageUnavailable altText={selectedImage.altText} />
              ) : (
                <Image
                  alt={selectedImage.altText}
                  className="object-contain"
                  fill
                  onError={() => markFailed(selectedImage.detail.src)}
                  sizes="100vw"
                  src={selectedImage.detail.src}
                  unoptimized
                />
              )}
            </div>
          </SheetContent>
        </Sheet>
      </section>
    </>
  );
}

function ImageUnavailable({ altText }: { altText: string }) {
  return (
    <span
      className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-muted-foreground"
      data-gallery-image="unavailable"
      role="img"
      aria-label={`${altText} (image unavailable)`}
    >
      <ImageOff aria-hidden="true" className="size-10" />
      <span aria-hidden="true" className="text-sm">
        Image unavailable
      </span>
    </span>
  );
}

function sameOption(left: string, right: string): boolean {
  return (
    left.trim().toLocaleLowerCase("en-US") ===
    right.trim().toLocaleLowerCase("en-US")
  );
}
