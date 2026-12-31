import Link from "next/link";
import {
  STOREFRONT_BANNER_VARIANT_WIDTHS,
  type PublicStorefrontBanners,
} from "@lkfashionmart/contracts";

type BannerAsset = PublicStorefrontBanners["banners"][number]["desktop"];

// Pre-generated responsive renditions served directly as immutable
// objects. The Next image optimiser is deliberately not used here: a
// cold optimiser variant per width/format delayed the hero (LCP) image
// by seconds, while these variants exist before the first visitor.
function bannerSrcSet(asset: BannerAsset): string {
  const base = asset.src.replace(/\.webp$/, "");
  const variants = STOREFRONT_BANNER_VARIANT_WIDTHS.filter(
    (width) => width < asset.width,
  ).map((width) => `${base}/${width}.webp ${width}w`);
  return [...variants, `${asset.src} ${asset.width}w`].join(", ");
}

export function StorefrontBannerImage({
  banner,
  loading = "eager",
  fetchPriority = "high",
}: {
  banner: PublicStorefrontBanners["banners"][number];
  loading?: "eager" | "lazy";
  fetchPriority?: "high" | "low" | "auto";
}) {
  const image = (
    <picture className="block aspect-[21/9] w-full overflow-hidden bg-muted">
      {banner.mobile && (
        <source
          media="(max-width: 639px)"
          sizes="100vw"
          srcSet={bannerSrcSet(banner.mobile)}
          width={banner.mobile.width}
          height={banner.mobile.height}
        />
      )}
      {/* Plain img: direct pre-generated variants, see bannerSrcSet. */}
      <img
        alt={banner.altText}
        className="block h-full w-full object-cover object-center"
        fetchPriority={fetchPriority}
        height={banner.desktop.height}
        loading={loading}
        sizes="100vw"
        src={banner.desktop.src}
        srcSet={bannerSrcSet(banner.desktop)}
        width={banner.desktop.width}
      />
    </picture>
  );

  // A banner without its own link opens the new arrivals, so the hero always
  // leads somewhere; the link is then named for where it goes.
  return (
    <Link
      aria-label={
        banner.href
          ? banner.altText || "View featured promotion"
          : "Shop new arrivals"
      }
      className="block focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      href={banner.href ?? "/shop/new"}
    >
      {image}
    </Link>
  );
}
