import Image, { getImageProps } from "next/image";
import Link from "next/link";
import type { PublicStorefrontBanners } from "@lkfashionmart/contracts";

export function StorefrontBannerImage({
  banner,
  loading = "eager",
  fetchPriority = "high",
}: {
  banner: PublicStorefrontBanners["banners"][number];
  loading?: "eager" | "lazy";
  fetchPriority?: "high" | "low" | "auto";
}) {
  // Art direction with a responsive srcSet on both crops: the mobile
  // source goes through the image optimiser too, so phones no longer
  // download the full-size banner. No preload link: the LCP image
  // differs by viewport, so eager + fetchPriority is the right hint.
  const mobileProps = banner.mobile
    ? getImageProps({
        alt: banner.altText,
        height: banner.mobile.height,
        sizes: "100vw",
        src: banner.mobile.src,
        width: banner.mobile.width,
      }).props
    : null;
  const image = (
    <picture className="block aspect-[21/9] w-full overflow-hidden bg-muted">
      {banner.mobile && mobileProps && (
        <source
          media="(max-width: 639px)"
          sizes="100vw"
          srcSet={mobileProps.srcSet}
          width={banner.mobile.width}
          height={banner.mobile.height}
        />
      )}
      <Image
        alt={banner.altText}
        className="block h-full w-full object-cover object-center"
        fetchPriority={fetchPriority}
        height={banner.desktop.height}
        loading={loading}
        sizes="100vw"
        src={banner.desktop.src}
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
