import Link from "next/link";
import { ImageOff } from "lucide-react";
import type { CatalogPublishedProductListItem } from "@lkfashionmart/contracts";
import { AspectRatio } from "@/components/ui/aspect-ratio";
import { Skeleton } from "@/components/ui/skeleton";
import { ComboCardSummary } from "@/features/catalog/combo-card-summary";
import { ProductCardImage } from "@/features/catalog/product-card-image";
import { ProductLinkStatus } from "@/features/catalog/navigation-status";
import { ProductPrice } from "@/features/catalog/product-price";

const PRODUCT_CARD_IMAGE_RATIO = "square";

/** Holds a card's place while products load. */
export function ProductCardSkeleton() {
  return (
    <div aria-hidden="true" className="flex h-full flex-col">
      <AspectRatio className="shadow-sm" ratio={PRODUCT_CARD_IMAGE_RATIO}>
        <Skeleton className="size-full rounded-none" />
      </AspectRatio>
      <div className="pt-4">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="mt-1 h-4 w-1/3" />
      </div>
    </div>
  );
}

export function ProductCard({
  product,
  headingLevel = "h2",
  eager = false,
}: {
  product: CatalogPublishedProductListItem;
  headingLevel?: "h2" | "h3";
  /** Load the image immediately when the card can be above the fold. */
  eager?: boolean;
}) {
  const href = `/shop/products/${product.slug}`;
  const primaryImage = product.images[0];
  const hoverImage = product.images[1];
  const Heading = headingLevel;
  const soldOutBar = !product.inStock && (
    <span className="absolute inset-x-0 top-1/2 flex -translate-y-1/2 justify-center bg-background/90 py-2.5 text-sm font-medium text-foreground">
      Sold out
    </span>
  );

  return (
    // One stretched title link covers the whole card (image, title, price,
    // gaps): Clarity dead clicks landed on card areas between the old
    // separate image and title links.
    <article className="group/image group/link relative flex h-full flex-col">
      {primaryImage ? (
        <AspectRatio
          className="overflow-hidden bg-muted/30 shadow-sm"
          ratio={PRODUCT_CARD_IMAGE_RATIO}
        >
          <div
            className={product.inStock ? "size-full" : "size-full opacity-60"}
          >
            <ProductCardImage
              eager={eager}
              primary={primaryImage}
              secondary={hoverImage}
            />
          </div>
          {product.productType === "combo" && (
            <ComboCardSummary summary={product.comboSummary} />
          )}
          {soldOutBar}
        </AspectRatio>
      ) : (
        <AspectRatio
          aria-label={`${product.name}: image unavailable`}
          className="grid place-items-center bg-muted/30 text-muted-foreground shadow-sm"
          ratio={PRODUCT_CARD_IMAGE_RATIO}
          role="img"
        >
          <ImageOff aria-hidden="true" className="size-8" />
          {product.productType === "combo" && (
            <ComboCardSummary summary={product.comboSummary} />
          )}
          {soldOutBar}
        </AspectRatio>
      )}
      <div className="pt-4">
        <Link
          aria-label={`View ${product.name}${product.inStock ? "" : ", sold out"}`}
          className="block rounded-sm after:absolute after:inset-0 after:rounded-sm focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-offset-2 focus-visible:after:ring-offset-background"
          prefetch={false}
          href={href}
        >
          <Heading className="line-clamp-2 text-sm font-medium leading-5 text-foreground group-hover/link:text-primary">
            {product.name}
          </Heading>
          {product.matchedVariantPrice && (
            <p className="mt-1">
              <ProductPrice
                compareAtPrice={product.matchedVariantCompareAtPrice}
                price={product.matchedVariantPrice}
                startingAt={product.priceVaries}
              />
            </p>
          )}
          <ProductLinkStatus />
        </Link>
      </div>
    </article>
  );
}
