import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { OutOfStockStatus } from "@/features/catalog/out-of-stock-status";
import { ProductDescription } from "@/features/catalog/product-description";
import { getPublishedProduct } from "@/features/catalog/catalog-queries";
import { getStorefrontMetadataDefaults } from "@/features/storefront/storefront-metadata";
import { getPublicStorefrontSettings } from "@/features/storefront/storefront-settings";
import { getPublicDeliveryTariff } from "@/features/delivery/public-delivery";
import type {
  ProductReviews,
  PublicDeliveryTariff,
} from "@lkfashionmart/contracts";
import type { CatalogProductDetail } from "@lkfashionmart/contracts/product-details";
import { productDescriptionText } from "@lkfashionmart/contracts/product-description";
import {
  DELIVERY_ZONE_LABELS,
  deliveryEstimateLabel,
  formatBdt,
  breadcrumbJsonLd,
  merchantReturnPolicyJsonLd,
  offerSellerJsonLd,
  shippingDetailsJsonLd,
  productBrandJsonLd,
  productSeo,
} from "@/features/storefront/brand-info";
import { JsonLd } from "@/features/storefront/structured-data";
import { getStorefrontOrigin } from "@/lib/storefront-origin";
import { PurchaseAssurance } from "@/features/catalog/purchase-assurance";
import { ProductGallery } from "./product-gallery";
import { SizeGuideTable } from "./size-guide-table";
import { ProductPurchase } from "./product-purchase";
import { ComboPurchase } from "./combo-purchase";
import { RelatedProductsSection } from "./related-products-section";
import { getProductReviews } from "@/features/reviews/reviews-queries";
import {
  ProductReviewSummary,
  ProductReviewsSection,
} from "@/features/reviews/product-reviews-section";

type ProductPageSearchParams = {
  color?: string | string[];
  size?: string | string[];
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const [result, defaults] = await Promise.all([
    getPublishedProduct(slug),
    getStorefrontMetadataDefaults(),
  ]);

  if ("kind" in result) {
    return {
      title:
        result.kind === "not-found" ? "Product not found" : "Product details",
      description: defaults.description,
      robots: { index: false, follow: false },
    };
  }

  const product = result.product;
  // Live selling price only (combo price, else lowest variant price);
  // compare-at prices are never used in metadata.
  const variantPrices = product.variants.map(
    (variant) => variant.price.amountBdt,
  );
  const priceBdt =
    product.combo?.price.amountBdt ??
    product.price?.amountBdt ??
    (variantPrices.length > 0 ? Math.min(...variantPrices) : null);
  // Colours/sizes from live variants; combos carry them on components,
  // and a combo size only counts when every component offers it.
  const comboComponents = product.combo?.components ?? [];
  const colors =
    comboComponents.length > 0
      ? comboComponents.flatMap((component) =>
          component.fixedColor
            ? [component.fixedColor]
            : component.variants.map((variant) => variant.color),
        )
      : product.variants.map((variant) => variant.color);
  const comboSizes =
    comboComponents.length > 0
      ? comboComponents
          .map(
            (component) =>
              new Set(component.variants.map((variant) => variant.sizeLabel)),
          )
          .reduce((shared, sizes) =>
            shared.size === 0
              ? sizes
              : new Set([...shared].filter((size) => sizes.has(size))),
          )
      : new Set<string>();
  const sizes =
    comboSizes.size > 0
      ? [...comboSizes]
      : comboComponents.length > 0
        ? comboComponents.flatMap((component) =>
            component.variants.map((variant) => variant.sizeLabel),
          )
        : product.variants.map((variant) => variant.sizeLabel);
  const seo = productSeo({
    name: product.name,
    priceBdt,
    priceVaries: new Set(variantPrices).size > 1 && !product.combo,
    description: plainDescription(product),
    categoryName: product.category?.name,
    audience: product.audience,
    colors,
    sizes,
    fabric: product.fabricComposition,
    fit: product.fit,
    siteName: defaults.settings.siteName,
    brandShortName: defaults.settings.brandShortName,
  });
  const { title, description, keywords } = seo;
  // Every gallery image, not just the lead, so image search and social
  // crawlers can discover the full set from the product page itself.
  const productImages = [
    ...new Map(
      result.product.images.map((image) => [image.detail.src, image]),
    ).values(),
  ];
  const images =
    productImages.length > 0
      ? [
          ...productImages.map((image) => ({
            url: image.detail.src,
            width: image.detail.width,
            height: image.detail.height,
            alt: image.altText,
          })),
          ...(defaults.settings.socialImage ? [defaults.image] : []),
        ]
      : [defaults.image];
  const canonical = `/shop/products/${result.product.slug}`;

  return {
    title: { absolute: title },
    description,
    keywords,
    alternates: { canonical },
    openGraph: {
      title,
      description,
      siteName: defaults.settings.siteName,
      url: canonical,
      // Next's OpenGraph type union has no "product", but the runtime
      // emits the value verbatim. Setting it here overrides the layout's
      // "website" so exactly one og:type tag is rendered; emitting it via
      // `other` produced a duplicate beside the inherited website type.
      type: "product" as "website",
      images,
    },
    other: {
      ...(priceBdt !== null
        ? {
            "product:price:amount": String(priceBdt),
            "product:price:currency": "BDT",
            "product:availability": product.inStock
              ? "in stock"
              : "out of stock",
          }
        : {}),
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: images.map(({ url, width, height, alt }) => ({
        url,
        width,
        height,
        alt,
      })),
    },
  };
}

export default async function ProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<ProductPageSearchParams>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const [result, storefrontSettings, deliveryTariff, productReviews] =
    await Promise.all([
      getPublishedProduct(slug),
      getPublicStorefrontSettings(),
      getPublicDeliveryTariff(),
      getProductReviews(slug),
    ]);

  if ("kind" in result && result.kind === "not-found") notFound();
  if ("kind" in result) {
    return (
      <main className="container mx-auto flex-1 px-5 py-10 text-foreground sm:py-14">
        <div className="max-w-3xl">
          <p
            className="rounded-xl border border-warning/30 bg-warning/10 p-5 text-warning"
            role="alert"
          >
            Product details are temporarily unavailable. Please try again
            shortly.
          </p>
          <Link
            className="mt-6 inline-block text-primary hover:text-primary/80"
            href="/shop"
          >
            Back to products
          </Link>
        </div>
      </main>
    );
  }

  const { product } = result;
  if (product.slug !== slug) {
    // Renamed product: 308 to the current canonical slug.
    const params = new URLSearchParams();
    const color = singleQueryValue(query.color);
    const size = singleQueryValue(query.size);
    if (color) params.set("color", color);
    if (size) params.set("size", size);
    const search = params.toString();
    permanentRedirect(
      `/shop/products/${product.slug}${search ? `?${search}` : ""}`,
    );
  }
  if (product.productType === "combo" && !product.combo) notFound();
  const initialColor = singleQueryValue(query.color);
  const initialSize = singleQueryValue(query.size);
  const origin = getStorefrontOrigin();
  const jsonLd = createProductGroupJsonLd(
    product,
    origin,
    storefrontSettings.siteName,
    deliveryTariff,
    productReviews,
  );
  const variantPrices = product.variants.map((v) => v.price.amountBdt);
  const payablePriceBdt =
    product.combo?.price.amountBdt ??
    product.price?.amountBdt ??
    (variantPrices.length ? Math.min(...variantPrices) : null);
  const payablePriceVaries = !product.combo && new Set(variantPrices).size > 1;
  const productUrl = new URL(
    `/shop/products/${product.slug}`,
    origin,
  ).toString();

  return (
    <main className="min-w-0 flex-1 overflow-x-clip px-5 pt-6 pb-16 text-foreground sm:py-14">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
        }}
      />
      <JsonLd
        data={breadcrumbJsonLd(origin, [
          { name: "Home", path: "/" },
          { name: "Shop", path: "/shop" },
          ...(product.category
            ? [
                {
                  name: product.category.name,
                  path: `/shop/categories/${product.category.slug}`,
                },
              ]
            : []),
          { name: product.name, path: `/shop/products/${product.slug}` },
        ])}
      />
      <article className="container mx-auto space-y-3 sm:space-y-8 lg:space-y-10">
        <nav
          aria-label="Breadcrumb"
          className="hidden text-muted-foreground sm:block sm:text-sm"
        >
          <ol className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <li>
              <Link className="hover:text-foreground" href="/shop">
                Shop
              </Link>
            </li>
            {product.category && (
              <>
                <li aria-hidden="true">/</li>
                <li>
                  <Link
                    className="hover:text-foreground"
                    href={`/shop/categories/${encodeURIComponent(product.category.slug)}`}
                  >
                    {product.category.name}
                  </Link>
                </li>
              </>
            )}
            <li aria-hidden="true" className="hidden sm:list-item">
              /
            </li>
            <li
              aria-current="page"
              className="sr-only text-foreground sm:not-sr-only"
            >
              {product.name}
            </li>
          </ol>
        </nav>

        <div
          className={`grid items-start gap-3 sm:gap-8 lg:gap-10 ${
            // Tablets get photo + purchase side by side; the phone sticky
            // buy bar is gone from 640px, so one column hid the buttons.
            product.images.length > 0 ? "md:grid-cols-2 lg:grid-cols-12" : ""
          }`}
        >
          {product.images.length > 0 && (
            <div className="min-w-0 lg:col-span-7">
              <ProductGallery
                images={product.images}
                productName={product.name}
                variants={product.variants}
              />
            </div>
          )}
          <section
            aria-labelledby="product-title"
            className={`min-w-0 ${
              product.images.length > 0 ? "lg:col-span-5" : ""
            } lg:sticky lg:top-24 lg:max-h-[calc(100dvh-3rem)] lg:self-start lg:overflow-y-auto lg:overscroll-contain lg:pr-1 lg:pb-24 lg:[scrollbar-width:none] lg:[&::-webkit-scrollbar]:hidden`}
          >
            {product.productType === "combo" && product.combo ? (
              // The combo block puts its live price under the title.
              <ComboPurchase
                key={`${product.id}:${product.combo.revision}`}
                heading={
                  <>
                    <h1
                      className="text-2xl font-semibold tracking-tight sm:text-3xl"
                      id="product-title"
                    >
                      {product.name}
                    </h1>
                    <ProductReviewSummary reviews={productReviews} />
                  </>
                }
                initialSize={initialSize}
                productId={product.id}
                productName={product.name}
                productUrl={productUrl}
                supportPhone={storefrontSettings.supportPhone}
                messengerHref={storefrontSettings.socialLinks.facebook}
                combo={product.combo}
                inStock={product.inStock}
                sizeGuide={product.sizeGuide}
              />
            ) : (
              <>
                <div className="space-y-1">
                  <h1
                    className="text-2xl font-semibold tracking-tight sm:text-3xl"
                    id="product-title"
                  >
                    {product.name}
                  </h1>
                  <ProductReviewSummary reviews={productReviews} />
                  {!product.inStock && (
                    <p>
                      <OutOfStockStatus />
                    </p>
                  )}
                  {/* Fits name adult cuts, so kids' sets leave the badge out. */}
                  {product.fit && product.audience !== "kids" && (
                    <Badge className="w-fit" variant="secondary">
                      {product.fit} fit
                    </Badge>
                  )}
                </div>
                <div className="mt-5">
                  <ProductPurchase
                    initialColor={initialColor}
                    initialSize={initialSize}
                    productId={product.id}
                    productName={product.name}
                    productUrl={productUrl}
                    supportPhone={storefrontSettings.supportPhone}
                    messengerHref={storefrontSettings.socialLinks.facebook}
                    sizeGuide={product.sizeGuide}
                    variants={product.variants}
                  />
                </div>
              </>
            )}
            {/* Arienti-style accordions in the buy panel. Every line is
                live admin/server data: description, fabric, care and the
                admin delivery tariff. Nothing is hardcoded here. */}
            {product.productType === "combo" &&
              product.combo &&
              product.combo.components.some(
                (component) => component.productSlug,
              ) && (
                <div className="mt-6 text-sm leading-6 text-muted-foreground">
                  <h2 className="font-semibold text-foreground">
                    Included in this combo
                  </h2>
                  <ul className="mt-1 list-disc space-y-1 pl-5">
                    {[
                      ...new Map(
                        product.combo.components
                          .filter((component) => component.productSlug)
                          .map((component) => [
                            `${component.productSlug}:${component.fixedColor ?? ""}`,
                            component,
                          ]),
                      ).values(),
                    ].map((component) => (
                      <li key={component.id}>
                        <Link
                          className="text-primary hover:text-primary/80"
                          href={`/shop/products/${component.productSlug}`}
                        >
                          {component.productName}
                          {component.fixedColor
                            ? ` (${component.fixedColor})`
                            : ""}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            <div className="mt-8 border-t border-border">
              {product.sizeGuide && (
                <details className="group border-b border-border">
                  <summary className="flex cursor-pointer list-none items-center justify-between py-4 text-sm font-semibold tracking-wide uppercase [&::-webkit-details-marker]:hidden">
                    Size chart
                    <span
                      aria-hidden="true"
                      className="text-muted-foreground transition-transform group-open:rotate-45"
                    >
                      +
                    </span>
                  </summary>
                  <div className="overflow-x-auto pb-5">
                    <SizeGuideTable sizeGuide={product.sizeGuide} />
                  </div>
                </details>
              )}
              {product.descriptionDocument && (
                <details className="group border-b border-border" open>
                  <summary className="flex cursor-pointer list-none items-center justify-between py-4 text-sm font-semibold tracking-wide uppercase [&::-webkit-details-marker]:hidden">
                    Description
                    <span
                      aria-hidden="true"
                      className="text-muted-foreground transition-transform group-open:rotate-45"
                    >
                      +
                    </span>
                  </summary>
                  <div className="pb-5">
                    <ProductDescription
                      document={product.descriptionDocument}
                    />
                  </div>
                </details>
              )}
              {(product.fabricComposition ||
                product.fabricGsm !== null ||
                product.careInstructions) && (
                <details className="group border-b border-border">
                  <summary className="flex cursor-pointer list-none items-center justify-between py-4 text-sm font-semibold tracking-wide uppercase [&::-webkit-details-marker]:hidden">
                    Fabric &amp; care
                    <span
                      aria-hidden="true"
                      className="text-muted-foreground transition-transform group-open:rotate-45"
                    >
                      +
                    </span>
                  </summary>
                  <dl className="space-y-4 pb-5">
                    {product.fabricComposition && (
                      <div className="space-y-1">
                        <dt className="text-sm font-medium">Fabric</dt>
                        <dd className="text-sm leading-6 whitespace-pre-wrap text-muted-foreground">
                          {product.fabricComposition}
                        </dd>
                      </div>
                    )}
                    {product.fabricGsm !== null && (
                      <div className="space-y-1">
                        <dt className="text-sm font-medium">Fabric weight</dt>
                        <dd className="text-sm leading-6 whitespace-pre-wrap text-muted-foreground">
                          {product.fabricGsm} GSM
                        </dd>
                      </div>
                    )}
                    {product.careInstructions && (
                      <div className="space-y-1">
                        <dt className="text-sm font-medium">Care</dt>
                        <dd className="text-sm leading-6 whitespace-pre-wrap text-muted-foreground">
                          {product.careInstructions}
                        </dd>
                      </div>
                    )}
                  </dl>
                </details>
              )}
              <details className="group border-b border-border">
                <summary className="flex cursor-pointer list-none items-center justify-between py-4 text-sm font-semibold tracking-wide uppercase [&::-webkit-details-marker]:hidden">
                  Delivery &amp; cash on delivery
                  <span
                    aria-hidden="true"
                    className="text-muted-foreground transition-transform group-open:rotate-45"
                  >
                    +
                  </span>
                </summary>
                <div className="space-y-3 pb-5 text-sm leading-6 text-muted-foreground">
                  {deliveryTariff.zones.length > 0 ? (
                    <ul className="space-y-1">
                      {deliveryTariff.zones.map((zone) => (
                        <li key={zone.zone}>
                          {DELIVERY_ZONE_LABELS[zone.zone] ?? zone.zone}:{" "}
                          {formatBdt(zone.feeBdt)}
                          {payablePriceBdt !== null
                            ? ` — product + delivery ${payablePriceVaries ? "from " : ""}${formatBdt(payablePriceBdt + zone.feeBdt)}`
                            : ""}
                          {zone.estimate
                            ? ` — estimated ${deliveryEstimateLabel(zone.estimate)}`
                            : ""}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>
                      The delivery charge for your area is shown at checkout
                      before you place your order.
                    </p>
                  )}
                  <p>
                    Cash on delivery across Bangladesh.{" "}
                    <Link
                      className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
                      href="/delivery"
                    >
                      Delivery details
                    </Link>
                  </p>
                </div>
              </details>
            </div>
            <div className="relative z-10 mt-6 bg-background">
              <PurchaseAssurance />
            </div>
          </section>
        </div>

        <ProductReviewsSection
          reviews={productReviews}
          siteName={storefrontSettings.siteName}
        />

        <Suspense fallback={null}>
          <RelatedProductsSection
            product={{
              id: product.id,
              audience: product.audience,
              category: product.category,
              price: product.price,
            }}
          />
        </Suspense>
      </article>
    </main>
  );
}

function createProductGroupJsonLd(
  product: CatalogProductDetail,
  origin: string,
  siteName: string,
  deliveryTariff: PublicDeliveryTariff,
  productReviews: ProductReviews | null,
) {
  const canonicalUrl = new URL(
    `/shop/products/${product.slug}`,
    origin,
  ).toString();
  const globalImages = product.images.filter(({ variantId }) => !variantId);
  const colors = new Set(
    product.variants.map(({ color }) => normalizeVariantValue(color)),
  );
  const sizes = new Set(
    product.variants.map(({ sizeLabel }) => normalizeVariantValue(sizeLabel)),
  );
  const variesBy = [
    ...(colors.size > 1 ? ["https://schema.org/color"] : []),
    ...(sizes.size > 1 ? ["https://schema.org/size"] : []),
  ];

  const productImages = imageJsonLd(product.images, origin);
  // Brand on every product/variant, seller, new condition, COD payment,
  // the complete published return policy and shippingDetails from the
  // active admin tariff. Review markup only from genuine approved
  // verified-purchase reviews that are visible on this page.
  const brand = productBrandJsonLd(siteName);
  const category = product.category?.name;
  const material = product.fabricComposition?.trim() || undefined;
  const shippingDetails = shippingDetailsJsonLd(deliveryTariff);
  const reviewExtras = reviewJsonLd(productReviews);
  const offerExtras = {
    seller: offerSellerJsonLd(origin, siteName),
    itemCondition: "https://schema.org/NewCondition",
    acceptedPaymentMethod: "Cash on delivery",
    hasMerchantReturnPolicy: merchantReturnPolicyJsonLd(origin),
    ...(shippingDetails ? { shippingDetails } : {}),
  };
  if (product.productType === "combo" && product.combo) {
    return {
      "@context": "https://schema.org",
      "@type": "Product",
      name: product.name,
      description: plainDescription(product),
      brand,
      ...(material ? { material } : {}),
      ...(category ? { category } : {}),
      image: productImages,
      url: canonicalUrl,
      productID: product.id,
      ...reviewExtras,
      offers: {
        "@type": "Offer",
        url: canonicalUrl,
        priceCurrency: "BDT",
        price: product.combo.price.amountBdt,
        availability: `https://schema.org/${product.inStock ? "InStock" : "OutOfStock"}`,
        ...offerExtras,
      },
    };
  }
  if (product.variants.length <= 1 || variesBy.length === 0) {
    const variant = product.variants[0];

    return {
      "@context": "https://schema.org",
      "@type": "Product",
      name: product.name,
      description: plainDescription(product),
      brand,
      ...(material ? { material } : {}),
      ...(category ? { category } : {}),
      image: productImages,
      url: canonicalUrl,
      ...reviewExtras,
      ...(variant
        ? {
            sku: variant.sku,
            color: variant.color,
            size: variant.sizeLabel,
            offers: {
              "@type": "Offer",
              url: canonicalUrl,
              priceCurrency: "BDT",
              price: variant.price.amountBdt,
              availability: `https://schema.org/${variant.inStock ? "InStock" : "OutOfStock"}`,
              ...offerExtras,
            },
          }
        : {}),
    };
  }

  return {
    "@context": "https://schema.org",
    "@type": "ProductGroup",
    name: product.name,
    description: plainDescription(product),
    brand,
    ...(material ? { material } : {}),
    ...(category ? { category } : {}),
    image: productImages,
    url: canonicalUrl,
    productGroupID: product.id,
    ...reviewExtras,
    variesBy,
    hasVariant: product.variants.map((variant) => {
      const variantImages = product.images.filter(
        ({ variantId }) => variantId === variant.id,
      );
      const images =
        variantImages.length > 0
          ? variantImages
          : globalImages.length > 0
            ? globalImages
            : product.images;
      const variantUrl = new URL(canonicalUrl);
      variantUrl.searchParams.set("color", variant.color);
      variantUrl.searchParams.set("size", variant.sizeLabel);

      return {
        "@type": "Product",
        name: `${product.name} — ${variant.color} — ${variant.sizeLabel}`,
        description: plainDescription(product),
        brand,
        ...(material ? { material } : {}),
        ...(category ? { category } : {}),
        image: imageJsonLd(images, origin),
        sku: variant.sku,
        color: variant.color,
        size: variant.sizeLabel,
        offers: {
          "@type": "Offer",
          url: variantUrl.toString(),
          priceCurrency: "BDT",
          price: variant.price.amountBdt,
          availability: `https://schema.org/${variant.inStock ? "InStock" : "OutOfStock"}`,
          ...offerExtras,
        },
      };
    }),
  };
}

function reviewJsonLd(productReviews: ProductReviews | null) {
  if (!productReviews || productReviews.summary.reviewCount === 0) return {};
  return {
    aggregateRating: {
      "@type": "AggregateRating",
      ratingValue: productReviews.summary.averageRating,
      reviewCount: productReviews.summary.reviewCount,
      bestRating: 5,
      worstRating: 1,
    },
    review: productReviews.reviews.map((review) => ({
      "@type": "Review",
      author: { "@type": "Person", name: review.authorName },
      datePublished: review.publishedAt,
      reviewBody: review.comment,
      reviewRating: {
        "@type": "Rating",
        ratingValue: review.rating,
        bestRating: 5,
        worstRating: 1,
      },
    })),
  };
}

/**
 * Product images as ImageObjects, so Google Images gets the admin-written
 * alt text as the caption instead of only a hash-named URL. Deduplicated
 * by URL, keeping the first caption.
 */
function imageJsonLd(images: CatalogProductDetail["images"], origin: string) {
  return [
    ...new Map(images.map((image) => [image.detail.src, image])).values(),
  ].map((image) => ({
    "@type": "ImageObject",
    contentUrl: new URL(image.detail.src, origin).toString(),
    caption: image.altText,
    width: image.detail.width,
    height: image.detail.height,
  }));
}

function normalizeVariantValue(value: string): string {
  return value.trim().toLocaleLowerCase("en-US");
}

function singleQueryValue(
  value: string | string[] | undefined,
): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/** Search snippets and structured data take the description as plain text. */
function plainDescription(product: CatalogProductDetail) {
  return product.descriptionDocument
    ? productDescriptionText(product.descriptionDocument)
    : undefined;
}
